import type { FetchLike } from '../src/http.js';

/** Trimmed copies of real BMKG / wilayah.id responses (December 2026). */
export const autogempa = {
  Infogempa: {
    gempa: {
      Tanggal: '16 Des 2026',
      Jam: '07:47:27 WIB',
      DateTime: '2026-12-16T00:47:27+00:00',
      Coordinates: '-8.33,120.39',
      Lintang: '8.33 LS',
      Bujur: '120.39 BT',
      Magnitude: '3.8',
      Kedalaman: '9 km',
      Wilayah: 'Pusat gempa berada di laut 33 km utara Ruteng Manggarai NTT',
      Potensi: 'Gempa ini dirasakan untuk diteruskan pada masyarakat',
      Dirasakan: 'III Kab. Manggarai',
      Shakemap: '20261216074727.mmi.jpg',
    },
  },
};

export const gempaterkini = {
  Infogempa: {
    gempa: [
      {
        Tanggal: '12 Des 2026',
        Jam: '18:20:37 WIB',
        DateTime: '2026-12-12T11:20:37+00:00',
        Coordinates: '3.00,126.81',
        Lintang: '3.00 LU',
        Bujur: '126.81 BT',
        Magnitude: '5.4',
        Kedalaman: '10 km',
        Wilayah: '111 km Tenggara MELONGUANE-SULUT',
        Potensi: 'Tidak berpotensi tsunami',
      },
      {
        Tanggal: '10 Des 2026',
        Jam: '02:11:05 WIB',
        DateTime: '2026-12-09T19:11:05+00:00',
        Coordinates: '-7.95,106.30',
        Lintang: '7.95 LS',
        Bujur: '106.30 BT',
        Magnitude: '5.1',
        Kedalaman: '35 km',
        Wilayah: '98 km BaratDaya KAB-SUKABUMI-JABAR',
        Potensi: 'Tidak berpotensi tsunami',
      },
    ],
  },
};

export const gempadirasakan = {
  Infogempa: {
    gempa: [
      {
        ...autogempa.Infogempa.gempa,
        Shakemap: undefined,
      },
    ],
  },
};

const slot = (local: string, t: number, desc: string, en: string, tp = 0) => ({
  datetime: '',
  t,
  tcc: 90,
  tp,
  weather: 3,
  weather_desc: desc,
  weather_desc_en: en,
  wd_deg: 239,
  wd: 'SW',
  wd_to: 'NE',
  ws: 4.2,
  hu: 88,
  vs: null,
  vs_text: '< 10 km',
  time_index: '',
  analysis_date: '',
  image: '',
  utc_datetime: '',
  local_datetime: local,
});

const depok = {
  adm1: '32',
  adm2: '32.76',
  adm3: '32.76.01',
  adm4: '32.76.01.1006',
  provinsi: 'Jawa Barat',
  kotkab: 'Kota Depok',
  kecamatan: 'Pancoran Mas',
  desa: 'Depok',
  lon: 106.8234659981,
  lat: -6.3989522082,
  timezone: 'Asia/Jakarta',
};

export const cuaca = {
  lokasi: depok,
  data: [
    {
      lokasi: depok,
      cuaca: [
        [slot('2026-12-16 19:00:00', 26, 'Berawan', 'Mostly Cloudy'), slot('2026-12-16 22:00:00', 24, 'Hujan Ringan', 'Light Rain', 1.2)],
        [slot('2026-12-17 01:00:00', 23, 'Berawan', 'Mostly Cloudy'), slot('2026-12-17 13:00:00', 31, 'Cerah Berawan', 'Partly Cloudy')],
      ],
    },
  ],
};

export const provinces = { data: [{ code: '31', name: 'DKI Jakarta' }, { code: '32', name: 'Jawa Barat' }] };
export const regencies: Record<string, unknown> = {
  '31': { data: [{ code: '31.74', name: 'Kota Administrasi Jakarta Selatan' }] },
  '32': {
    data: [
      { code: '32.01', name: 'Kabupaten Bogor' },
      { code: '32.71', name: 'Kota Bogor' },
      { code: '32.76', name: 'Kota Depok' },
    ],
  },
};
export const districts: Record<string, unknown> = {
  '32.76': {
    data: [
      { code: '32.76.01', name: 'Pancoran Mas' },
      { code: '32.76.06', name: 'Beji' },
    ],
  },
  '32.01': { data: [{ code: '32.01.01', name: 'Cibinong' }] },
  '32.71': { data: [{ code: '32.71.01', name: 'Bogor Selatan' }] },
};
export const villages: Record<string, unknown> = {
  '32.76.01': {
    data: [
      { code: '32.76.01.1006', name: 'Depok' },
      { code: '32.76.01.1007', name: 'Depok Jaya' },
    ],
  },
  '32.76.06': { data: [{ code: '32.76.06.1001', name: 'Beji' }] },
  '32.01.01': { data: [{ code: '32.01.01.1001', name: 'Pakansari' }] },
  '32.71.01': { data: [{ code: '32.71.01.1001', name: 'Batutulis' }] },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A fake fetch that serves the fixtures above and records every URL it was asked for. */
export function fakeFetch(): FetchLike & { calls: string[] } {
  const calls: string[] = [];
  const fn = (async (input: string) => {
    calls.push(input);
    const url = new URL(input);
    const path = url.pathname;
    if (path.endsWith('/autogempa.json')) return json(autogempa);
    if (path.endsWith('/gempaterkini.json')) return json(gempaterkini);
    if (path.endsWith('/gempadirasakan.json')) return json(gempadirasakan);
    if (path === '/publik/prakiraan-cuaca') {
      return url.searchParams.get('adm4') === '32.76.01.1006' ? json(cuaca) : json({ message: 'not found' }, 404);
    }
    if (path === '/api/provinces.json') return json(provinces);
    const m = path.match(/^\/api\/(regencies|districts|villages)\/(.+)\.json$/);
    if (m) {
      const table = { regencies, districts, villages }[m[1] as 'regencies' | 'districts' | 'villages'];
      return table[m[2]] ? json(table[m[2]]) : json({ message: 'not found' }, 404);
    }
    return json({ message: 'unknown' }, 404);
  }) as FetchLike & { calls: string[] };
  fn.calls = calls;
  return fn;
}
