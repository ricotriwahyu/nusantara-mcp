import { parseCoordinates } from './geo.js';
import { HttpClient, HttpError } from './http.js';

const TEWS = 'https://data.bmkg.go.id/DataMKG/TEWS';
const WEATHER = 'https://api.bmkg.go.id/publik/prakiraan-cuaca';

/** Raw quake record as published by BMKG (all values are strings). */
interface RawQuake {
  Tanggal: string;
  Jam: string;
  DateTime: string;
  Coordinates: string;
  Lintang: string;
  Bujur: string;
  Magnitude: string;
  Kedalaman: string;
  Wilayah: string;
  Potensi?: string;
  Dirasakan?: string;
  Shakemap?: string;
}

export interface Earthquake {
  time: string; // ISO 8601, UTC
  localTime: string; // as written by BMKG, e.g. "16 Des 2026 07:47:27 WIB"
  magnitude: number;
  depthKm: number;
  lat: number;
  lon: number;
  latitudeText: string;
  longitudeText: string;
  region: string;
  potential?: string;
  felt?: string;
  shakemapUrl?: string;
}

interface RawForecastSlot {
  local_datetime: string;
  t: number;
  hu: number;
  tcc: number;
  tp: number;
  weather_desc: string;
  weather_desc_en: string;
  wd: string;
  ws: number;
  vs_text: string | null;
}

interface RawWeather {
  lokasi: {
    adm4: string;
    provinsi: string;
    kotkab: string;
    kecamatan: string;
    desa: string;
    lat: number;
    lon: number;
    timezone: string;
  };
  data: Array<{ cuaca: RawForecastSlot[][] }>;
}

export interface ForecastSlot {
  localTime: string;
  temperatureC: number;
  humidity: number;
  cloudCover: number;
  rainMm: number;
  weather: string;
  weatherEn: string;
  windDirection: string;
  windSpeedKmh: number;
  visibility: string | null;
}

export interface WeatherForecast {
  location: {
    code: string;
    village: string;
    district: string;
    city: string;
    province: string;
    lat: number;
    lon: number;
    timezone: string;
  };
  slots: ForecastSlot[];
}

const ADM4 = /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/;

export function toEarthquake(raw: RawQuake): Earthquake {
  const coords = parseCoordinates(raw.Coordinates) ?? { lat: Number.NaN, lon: Number.NaN };
  return {
    time: new Date(raw.DateTime).toISOString(),
    localTime: `${raw.Tanggal} ${raw.Jam}`,
    magnitude: Number.parseFloat(raw.Magnitude),
    depthKm: Number.parseFloat(raw.Kedalaman),
    lat: coords.lat,
    lon: coords.lon,
    latitudeText: raw.Lintang,
    longitudeText: raw.Bujur,
    region: raw.Wilayah,
    potential: raw.Potensi || undefined,
    felt: raw.Dirasakan || undefined,
    shakemapUrl: raw.Shakemap ? `${TEWS}/${raw.Shakemap}` : undefined,
  };
}

export class BmkgClient {
  constructor(private readonly http: HttpClient) {}

  /** The most recent significant earthquake (BMKG updates this within minutes). */
  async latestEarthquake(): Promise<Earthquake> {
    const body = await this.http.getJson<{ Infogempa: { gempa: RawQuake } }>(`${TEWS}/autogempa.json`, 60_000);
    return toEarthquake(body.Infogempa.gempa);
  }

  /** The 15 most recent earthquakes of magnitude 5.0 or more. */
  async recentEarthquakes(): Promise<Earthquake[]> {
    const body = await this.http.getJson<{ Infogempa: { gempa: RawQuake[] } }>(`${TEWS}/gempaterkini.json`, 60_000);
    return body.Infogempa.gempa.map(toEarthquake);
  }

  /** The 15 most recent earthquakes that were felt by people, with MMI intensity. */
  async feltEarthquakes(): Promise<Earthquake[]> {
    const body = await this.http.getJson<{ Infogempa: { gempa: RawQuake[] } }>(`${TEWS}/gempadirasakan.json`, 60_000);
    return body.Infogempa.gempa.map(toEarthquake);
  }

  /** 3-day forecast in 3-hour slots for a village/kelurahan (Kemendagri adm4 code). */
  async weatherForecast(adm4: string): Promise<WeatherForecast> {
    if (!ADM4.test(adm4)) {
      throw new Error(`"${adm4}" is not a village code. Expected the format 32.76.01.1006 (use find_region_code first).`);
    }
    let body: RawWeather;
    try {
      body = await this.http.getJson<RawWeather>(`${WEATHER}?adm4=${adm4}`, 30 * 60_000);
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) {
        throw new Error(`BMKG has no forecast for village code ${adm4}`);
      }
      throw error;
    }

    const loc = body.lokasi;
    const slots = (body.data[0]?.cuaca ?? []).flat().map<ForecastSlot>((s) => ({
      localTime: s.local_datetime,
      temperatureC: s.t,
      humidity: s.hu,
      cloudCover: s.tcc,
      rainMm: s.tp,
      weather: s.weather_desc,
      weatherEn: s.weather_desc_en,
      windDirection: s.wd,
      windSpeedKmh: s.ws,
      visibility: s.vs_text,
    }));

    return {
      location: {
        code: loc.adm4,
        village: loc.desa,
        district: loc.kecamatan,
        city: loc.kotkab,
        province: loc.provinsi,
        lat: loc.lat,
        lon: loc.lon,
        timezone: loc.timezone,
      },
      slots,
    };
  }
}
