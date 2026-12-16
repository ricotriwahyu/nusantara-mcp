import { HttpClient } from './http.js';

const BASE = 'https://wilayah.id/api';
const DAY = 24 * 60 * 60_000;

export type RegionLevel = 'province' | 'regency' | 'district' | 'village';

export interface Region {
  code: string;
  name: string;
  level: RegionLevel;
}

export interface RegionMatch {
  village: Region;
  district: Region;
  regency: Region;
  province: Region;
}

const LEVEL_BY_SEGMENTS: Record<number, RegionLevel> = {
  0: 'province',
  1: 'regency',
  2: 'district',
  3: 'village',
};

/** Normalises names so "Kota Depok", "DEPOK" and "depok " compare equal. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(kabupaten|kab\.?|kota adm\.?|kota administrasi|kota|kecamatan|kec\.?|kelurahan|kel\.?|desa)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matches(candidate: string, query: string): boolean {
  const c = normalizeName(candidate);
  const q = normalizeName(query);
  return c === q || c.includes(q);
}

/**
 * Orders matches: the literal name first ("Kota Bogor" before "Kabupaten Bogor"),
 * then names equal after normalisation, then partial matches.
 */
function rank<T extends Region>(items: T[], query: string): T[] {
  const literal = query.trim().toLowerCase();
  const q = normalizeName(query);
  const score = (r: T) => {
    if (r.name.toLowerCase() === literal) return 0;
    if (normalizeName(r.name) === q) return 1;
    return matches(r.name, query) ? 2 : -1;
  };
  return items
    .map((r) => ({ r, s: score(r) }))
    .filter(({ s }) => s >= 0)
    .sort((a, b) => a.s - b.s)
    .map(({ r }) => r);
}

/**
 * Indonesian administrative regions (Kemendagri codes) via wilayah.id.
 * The same codes are used by BMKG, so a village code found here can be passed
 * straight to the weather forecast.
 */
export class WilayahClient {
  constructor(private readonly http: HttpClient) {}

  /** Lists the children of a region code, or all provinces when code is empty. */
  async children(code?: string): Promise<Region[]> {
    const trimmed = code?.trim() ?? '';
    const segments = trimmed ? trimmed.split('.').length : 0;
    const path = ['provinces.json', `regencies/${trimmed}.json`, `districts/${trimmed}.json`, `villages/${trimmed}.json`][
      segments
    ];
    if (!path) throw new Error(`"${trimmed}" is a village code and has no children`);

    const body = await this.http.getJson<{ data: Array<{ code: string; name: string }> }>(`${BASE}/${path}`, DAY);
    const level = LEVEL_BY_SEGMENTS[segments];
    return body.data.map((r) => ({ code: r.code, name: r.name, level }));
  }

  async provinces(): Promise<Region[]> {
    return this.children();
  }

  /** Every regency/city in Indonesia (one cached request per province). */
  async allRegencies(): Promise<Array<Region & { province: Region }>> {
    const provinces = await this.provinces();
    const lists = await Promise.all(
      provinces.map(async (province) => (await this.children(province.code)).map((r) => ({ ...r, province }))),
    );
    return lists.flat();
  }

  /** Finds regencies/cities by name, e.g. "Depok" or "Kabupaten Bogor". */
  async findRegency(name: string): Promise<Array<Region & { province: Region }>> {
    return rank(await this.allRegencies(), name);
  }

  /**
   * Resolves a place to village codes: city/regency name, then optional district
   * and village names. Returns every match so the caller can disambiguate.
   */
  async findVillages(query: { city: string; district?: string; village?: string }, limit = 20): Promise<RegionMatch[]> {
    const regencies = await this.findRegency(query.city);
    const results: RegionMatch[] = [];

    for (const regency of regencies.slice(0, 3)) {
      let districts = await this.children(regency.code);
      if (query.district) districts = rank(districts, query.district);

      for (const district of districts) {
        let villages = await this.children(district.code);
        if (query.village) villages = rank(villages, query.village);
        for (const village of villages) {
          results.push({ village, district, regency, province: regency.province });
          if (results.length >= limit) return results;
        }
      }
    }
    return results;
  }
}
