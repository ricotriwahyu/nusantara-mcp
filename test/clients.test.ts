import { describe, expect, it } from 'vitest';
import { BmkgClient } from '../src/bmkg.js';
import { haversineKm, parseCoordinates } from '../src/geo.js';
import { HttpClient } from '../src/http.js';
import { WilayahClient, normalizeName } from '../src/wilayah.js';
import { fakeFetch } from './fixtures.js';

const clients = () => {
  const fetch = fakeFetch();
  const http = new HttpClient({ fetch });
  return { fetch, bmkg: new BmkgClient(http), wilayah: new WilayahClient(http) };
};

describe('geo', () => {
  it('parses BMKG coordinates', () => {
    expect(parseCoordinates('-8.33,120.39')).toEqual({ lat: -8.33, lon: 120.39 });
    expect(parseCoordinates('nope')).toBeNull();
  });

  it('computes distances', () => {
    // Jakarta (Monas) to Bandung (Gedung Sate) is roughly 117 km in a straight line.
    expect(haversineKm(-6.1754, 106.8272, -6.9025, 107.6188)).toBeGreaterThan(110);
    expect(haversineKm(-6.1754, 106.8272, -6.9025, 107.6188)).toBeLessThan(125);
  });
});

describe('BmkgClient', () => {
  it('normalises the latest earthquake', async () => {
    const quake = await clients().bmkg.latestEarthquake();
    expect(quake).toMatchObject({
      magnitude: 3.8,
      depthKm: 9,
      lat: -8.33,
      lon: 120.39,
      time: '2026-12-16T00:47:27.000Z',
      localTime: '16 Des 2026 07:47:27 WIB',
      felt: 'III Kab. Manggarai',
      shakemapUrl: 'https://data.bmkg.go.id/DataMKG/TEWS/20261216074727.mmi.jpg',
    });
  });

  it('lists recent and felt earthquakes', async () => {
    const { bmkg } = clients();
    expect((await bmkg.recentEarthquakes()).map((q) => q.magnitude)).toEqual([5.4, 5.1]);
    const felt = await bmkg.feltEarthquakes();
    expect(felt[0].shakemapUrl).toBeUndefined();
  });

  it('flattens the weather forecast', async () => {
    const forecast = await clients().bmkg.weatherForecast('32.76.01.1006');
    expect(forecast.location).toMatchObject({ village: 'Depok', city: 'Kota Depok', timezone: 'Asia/Jakarta' });
    expect(forecast.slots).toHaveLength(4);
    expect(forecast.slots[1]).toMatchObject({ temperatureC: 24, weather: 'Hujan Ringan', rainMm: 1.2 });
  });

  it('validates village codes before calling BMKG', async () => {
    const { bmkg, fetch } = clients();
    await expect(bmkg.weatherForecast('32.76')).rejects.toThrow('not a village code');
    expect(fetch.calls).toHaveLength(0);
  });

  it('explains unknown village codes', async () => {
    await expect(clients().bmkg.weatherForecast('99.99.99.9999')).rejects.toThrow('no forecast');
  });

  it('caches quake data between calls', async () => {
    const { bmkg, fetch } = clients();
    await bmkg.latestEarthquake();
    await bmkg.latestEarthquake();
    expect(fetch.calls).toHaveLength(1);
  });
});

describe('WilayahClient', () => {
  it('normalises region names', () => {
    expect(normalizeName('Kota Depok')).toBe('depok');
    expect(normalizeName('KABUPATEN  Bogor')).toBe('bogor');
    expect(normalizeName('Kota Administrasi Jakarta Selatan')).toBe('jakarta selatan');
  });

  it('lists children by code depth', async () => {
    const { wilayah } = clients();
    expect((await wilayah.children()).map((r) => r.level)).toEqual(['province', 'province']);
    expect((await wilayah.children('32.76'))[0]).toEqual({ code: '32.76.01', name: 'Pancoran Mas', level: 'district' });
    await expect(wilayah.children('32.76.01.1006')).rejects.toThrow('has no children');
  });

  it('ranks exact city matches before partial ones', async () => {
    const regencies = await clients().wilayah.findRegency('Kota Bogor');
    expect(regencies[0].code).toBe('32.71');
    expect(regencies.map((r) => r.code)).toContain('32.01');
  });

  it('resolves a village code from names', async () => {
    const matches = await clients().wilayah.findVillages({ city: 'Depok', district: 'Pancoran Mas', village: 'Depok Jaya' });
    expect(matches[0].village.code).toBe('32.76.01.1007');
    expect(matches[0].province.name).toBe('Jawa Barat');
  });

  it('respects the result limit', async () => {
    const matches = await clients().wilayah.findVillages({ city: 'Depok' }, 2);
    expect(matches).toHaveLength(2);
  });
});
