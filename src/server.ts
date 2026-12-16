import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BmkgClient, type Earthquake } from './bmkg.js';
import { BMKG_ATTRIBUTION, WILAYAH_ATTRIBUTION, formatEarthquake, formatForecast, formatRegionMatches } from './format.js';
import { haversineKm } from './geo.js';
import { HttpClient, type HttpClientOptions } from './http.js';
import { WilayahClient } from './wilayah.js';

export const VERSION = '1.0.0';

type ToolResult = { content: Array<{ type: 'text'; text: string }>; isError?: boolean };

const text = (body: string, attribution: string): ToolResult => ({
  content: [{ type: 'text', text: `${body}\n\n${attribution}` }],
});

/** Turns any thrown error into a readable tool error instead of a protocol failure. */
async function safely(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    return { content: [{ type: 'text', text: `Error: ${(error as Error).message}` }], isError: true };
  }
}

const nearSchema = {
  near_lat: z.number().min(-90).max(90).optional().describe('Your latitude, to show distance and filter by radius'),
  near_lon: z.number().min(-180).max(180).optional().describe('Your longitude'),
  radius_km: z.number().positive().optional().describe('Only include quakes within this distance (needs near_lat/near_lon)'),
};

function filterQuakes(
  quakes: Earthquake[],
  args: { min_magnitude?: number; near_lat?: number; near_lon?: number; radius_km?: number },
): Array<{ quake: Earthquake; distance?: number }> {
  const hasPoint = args.near_lat !== undefined && args.near_lon !== undefined;
  return quakes
    .map((quake) => ({
      quake,
      distance: hasPoint ? haversineKm(args.near_lat!, args.near_lon!, quake.lat, quake.lon) : undefined,
    }))
    .filter(({ quake }) => args.min_magnitude === undefined || quake.magnitude >= args.min_magnitude)
    .filter(({ distance }) => args.radius_km === undefined || distance === undefined || distance <= args.radius_km);
}

export function createServer(options: HttpClientOptions = {}): McpServer {
  const http = new HttpClient(options);
  const bmkg = new BmkgClient(http);
  const wilayah = new WilayahClient(http);

  const server = new McpServer({ name: 'nusantara-mcp', version: VERSION });
  const readOnly = { readOnlyHint: true, openWorldHint: true } as const;

  server.registerTool(
    'earthquake_latest',
    {
      title: 'Latest earthquake in Indonesia',
      description:
        'Gets the most recent significant earthquake recorded by BMKG (gempa terbaru): time, magnitude, depth, ' +
        'location, tsunami potential, felt intensity and shakemap.',
      inputSchema: { near_lat: nearSchema.near_lat, near_lon: nearSchema.near_lon },
      annotations: readOnly,
    },
    (args) =>
      safely(async () => {
        const quake = await bmkg.latestEarthquake();
        const distance =
          args.near_lat !== undefined && args.near_lon !== undefined
            ? haversineKm(args.near_lat, args.near_lon, quake.lat, quake.lon)
            : undefined;
        return text(formatEarthquake(quake, distance), BMKG_ATTRIBUTION);
      }),
  );

  server.registerTool(
    'earthquake_recent',
    {
      title: 'Recent M5+ earthquakes in Indonesia',
      description:
        'Lists the 15 most recent earthquakes of magnitude 5.0+ recorded by BMKG (gempa terkini). ' +
        'Optionally filter by minimum magnitude or by distance from a point.',
      inputSchema: { min_magnitude: z.number().min(0).max(10).optional(), ...nearSchema },
      annotations: readOnly,
    },
    (args) =>
      safely(async () => {
        const rows = filterQuakes(await bmkg.recentEarthquakes(), args);
        const body = rows.length
          ? rows.map(({ quake, distance }) => formatEarthquake(quake, distance)).join('\n\n')
          : 'No earthquakes match the filter.';
        return text(body, BMKG_ATTRIBUTION);
      }),
  );

  server.registerTool(
    'earthquake_felt',
    {
      title: 'Recently felt earthquakes in Indonesia',
      description:
        'Lists the 15 most recent earthquakes that people felt, with MMI intensity per area (gempa dirasakan). ' +
        'Includes smaller quakes than earthquake_recent.',
      inputSchema: { min_magnitude: z.number().min(0).max(10).optional(), ...nearSchema },
      annotations: readOnly,
    },
    (args) =>
      safely(async () => {
        const rows = filterQuakes(await bmkg.feltEarthquakes(), args);
        const body = rows.length
          ? rows.map(({ quake, distance }) => formatEarthquake(quake, distance)).join('\n\n')
          : 'No earthquakes match the filter.';
        return text(body, BMKG_ATTRIBUTION);
      }),
  );

  server.registerTool(
    'weather_forecast',
    {
      title: 'Weather forecast for an Indonesian village',
      description:
        'Gets the BMKG 3-day weather forecast (prakiraan cuaca) in 3-hour steps for a village/kelurahan. ' +
        'Needs a village code like 32.76.01.1006; use find_region_code to look it up by name.',
      inputSchema: {
        village_code: z.string().describe('Kemendagri village code (adm4), e.g. 32.76.01.1006'),
        days: z.number().int().min(1).max(3).default(3).describe('How many days to include (1-3)'),
      },
      annotations: readOnly,
    },
    (args) =>
      safely(async () => {
        const forecast = await bmkg.weatherForecast(args.village_code.trim());
        return text(formatForecast(forecast, args.days ?? 3), BMKG_ATTRIBUTION);
      }),
  );

  server.registerTool(
    'find_region_code',
    {
      title: 'Find Indonesian village codes by name',
      description:
        'Looks up Kemendagri village codes (kode wilayah) by city/regency name plus optional district (kecamatan) ' +
        'and village (kelurahan/desa) names. Use the result with weather_forecast.',
      inputSchema: {
        city: z.string().min(2).describe('City or regency, e.g. "Depok", "Kabupaten Bogor", "Jakarta Selatan"'),
        district: z.string().optional().describe('Kecamatan, e.g. "Pancoran Mas"'),
        village: z.string().optional().describe('Kelurahan or desa, e.g. "Depok Jaya"'),
        limit: z.number().int().min(1).max(50).default(15),
      },
      annotations: readOnly,
    },
    (args) =>
      safely(async () => {
        const matches = await wilayah.findVillages(
          { city: args.city, district: args.district, village: args.village },
          args.limit ?? 15,
        );
        if (!matches.length) {
          return text(
            `No villages found for city "${args.city}"` +
              (args.district ? `, district "${args.district}"` : '') +
              (args.village ? `, village "${args.village}"` : '') +
              '. Check the spelling or use list_regions to browse.',
            WILAYAH_ATTRIBUTION,
          );
        }
        return text(formatRegionMatches(matches), WILAYAH_ATTRIBUTION);
      }),
  );

  server.registerTool(
    'list_regions',
    {
      title: 'Browse Indonesian administrative regions',
      description:
        'Lists provinces (no code), or the regencies, districts or villages inside a region code. ' +
        'Example: "32" lists regencies of Jawa Barat, "32.76" lists districts of Kota Depok.',
      inputSchema: { code: z.string().optional().describe('Parent region code; empty for provinces') },
      annotations: readOnly,
    },
    (args) =>
      safely(async () => {
        const regions = await wilayah.children(args.code);
        const body = regions.map((r) => `${r.code}  ${r.name}`).join('\n') || 'No regions found.';
        return text(`${regions.length} ${regions[0]?.level ?? 'region'}(s)\n${body}`, WILAYAH_ATTRIBUTION);
      }),
  );

  return server;
}
