import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { createServer } from '../src/server.js';
import { fakeFetch } from './fixtures.js';

let client: Client;

beforeEach(async () => {
  const server = createServer({ fetch: fakeFetch() });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as Array<{ type: string; text: string }>;
  return { text: first.text, isError: result.isError ?? false };
}

describe('MCP server', () => {
  it('exposes six read-only tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'earthquake_felt',
      'earthquake_latest',
      'earthquake_recent',
      'find_region_code',
      'list_regions',
      'weather_forecast',
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
  });

  it('earthquake_latest includes distance and BMKG attribution', async () => {
    const { text } = await call('earthquake_latest', { near_lat: -8.6, near_lon: 120.46 });
    expect(text).toContain('M3.8, depth 9 km');
    expect(text).toMatch(/Distance from you: \d+ km/);
    expect(text).toContain('Source: BMKG');
  });

  it('earthquake_recent filters by magnitude and radius', async () => {
    const strong = await call('earthquake_recent', { min_magnitude: 5.3 });
    expect(strong.text).toContain('M5.4');
    expect(strong.text).not.toContain('M5.1');

    // From Depok, only the Sukabumi quake is within 300 km.
    const nearby = await call('earthquake_recent', { near_lat: -6.4, near_lon: 106.82, radius_km: 300 });
    expect(nearby.text).toContain('SUKABUMI');
    expect(nearby.text).not.toContain('MELONGUANE');
  });

  it('weather_forecast groups slots by day', async () => {
    const { text } = await call('weather_forecast', { village_code: '32.76.01.1006', days: 1 });
    expect(text).toContain('Weather forecast for Depok, Pancoran Mas, Kota Depok, Jawa Barat');
    expect(text).toContain('2026-12-16: 24–26 °C, Berawan, Hujan Ringan, rain 1.2 mm');
    expect(text).not.toContain('2026-12-17');
  });

  it('returns tool errors instead of throwing', async () => {
    const result = await call('weather_forecast', { village_code: 'Depok' });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('find_region_code');
  });

  it('find_region_code resolves names to codes', async () => {
    const { text } = await call('find_region_code', { city: 'Depok', district: 'Pancoran Mas' });
    expect(text).toContain('32.76.01.1006  Depok, Kec. Pancoran Mas, Kota Depok, Jawa Barat');
    expect(text).toContain('Source: wilayah.id');
  });

  it('find_region_code explains when nothing matches', async () => {
    const { text } = await call('find_region_code', { city: 'Atlantis' });
    expect(text).toContain('No villages found');
  });

  it('list_regions browses the hierarchy', async () => {
    const provinces = await call('list_regions');
    expect(provinces.text).toContain('2 province(s)');
    const regencies = await call('list_regions', { code: '32' });
    expect(regencies.text).toContain('32.76  Kota Depok');
  });
});
