# nusantara-mcp 🇮🇩

[![CI](https://github.com/ricotriwahyu/nusantara-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/ricotriwahyu/nusantara-mcp/actions/workflows/ci.yml)
![MCP](https://img.shields.io/badge/MCP-server-6E56CF)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

An [MCP](https://modelcontextprotocol.io) server that gives AI assistants such as Claude,
Cursor and VS Code live **Indonesian public data**:

- 🌋 **Earthquakes** from BMKG: the latest quake, recent M5+ quakes, felt quakes with MMI
  intensity, and distance from your location.
- 🌦️ **Weather forecasts** from BMKG: 3 days in 3-hour steps for villages (kelurahan/desa)
  across Indonesia.
- 🗺️ **Region codes** (kode wilayah Kemendagri): resolve "Beji, Depok" to the village code
  the forecast needs, or browse provinces → regencies → districts → villages.

![Two tool calls with live BMKG data: the latest earthquake with distance from Depok, and a 3-hourly weather forecast for a village in Depok](docs/demo.png)

<sub>Real output from the server, captured on 16 Dec 2026.</sub>

Example conversation:

> **You:** Is it going to rain in Beji, Depok tonight? And were there any earthquakes near me this week?
>
> **Claude:** *calls `find_region_code` → `weather_forecast` → `earthquake_felt`*: Beji has
> light rain from 19:00 (24 °C, humidity 92%)… The closest felt quake was M4.1, 98 km
> southwest of Sukabumi…

## Tools

| Tool | What it does |
|---|---|
| `earthquake_latest` | Latest significant quake: time, magnitude, depth, location, tsunami potential, shakemap. Optional distance from `near_lat`/`near_lon`. |
| `earthquake_recent` | The 15 latest M5.0+ quakes. Filter by `min_magnitude` or by `radius_km` around a point. |
| `earthquake_felt` | The 15 latest quakes people felt, with MMI intensity per area. Same filters. |
| `weather_forecast` | BMKG 3-day forecast for a village code: temperature, conditions (ID + EN), humidity, wind, rainfall. Grouped by day with a daily summary. |
| `find_region_code` | City/regency + optional district + village name → village codes (fuzzy: "Depok", "Kota Depok" and "DEPOK" all match). |
| `list_regions` | Browse the administrative hierarchy by code (`32` → regencies of Jawa Barat). |

All tools are read-only (`readOnlyHint`), and every answer cites its source.

## Install

Requires Node.js 20+.

### Claude Code

```bash
claude mcp add nusantara -- npx -y github:ricotriwahyu/nusantara-mcp
```

### Claude Desktop

Add this to `claude_desktop_config.json` (Settings → Developer → Edit Config):

```json
{
  "mcpServers": {
    "nusantara": {
      "command": "npx",
      "args": ["-y", "github:ricotriwahyu/nusantara-mcp"]
    }
  }
}
```

### Cursor / VS Code / other clients

Use the same command, `npx -y github:ricotriwahyu/nusantara-mcp`, as a stdio server.

### From source

```bash
git clone https://github.com/ricotriwahyu/nusantara-mcp.git
cd nusantara-mcp
npm install        # also builds dist/
node dist/index.js # or point your client at this file
```

Try it in the MCP Inspector with `npm run inspect`.

### Configuration

| Variable | Default | Meaning |
|---|---|---|
| `NUSANTARA_MCP_TIMEOUT_MS` | `10000` | Timeout per upstream request |

## Design notes

- **Caching that respects the sources.** Quake feeds are cached for 1 minute, forecasts for
  30 minutes (BMKG updates them a few times a day), and region lists for 24 hours.
  Concurrent identical requests are merged into one.
- **Failures are answers, not crashes.** Timeouts, HTTP errors and bad input come back as
  readable tool errors. For example, a non-village code returns
  "use find_region_code first", so the model can recover by itself.
- **Model-friendly output.** Compact text with units, local time plus UTC, and a per-day
  summary before the details, instead of dumping raw JSON.
- **Tested without the network.** 28 Vitest tests run against recorded fixtures. They cover
  the HTTP client (cache, timeout, de-duplication, error mapping), the data parsing, name
  matching and every tool end to end through an in-memory MCP client.

```
src/
├── index.ts     # stdio entry point
├── server.ts    # tool definitions (zod schemas, annotations)
├── bmkg.ts      # earthquake + weather client and normalisation
├── wilayah.ts   # region codes, fuzzy name matching
├── http.ts      # fetch with timeout, TTL cache, in-flight de-dup
├── format.ts    # text output for the model
└── geo.ts       # haversine distance, coordinate parsing
```

## Data sources and attribution

- **BMKG**, Badan Meteorologi, Klimatologi, dan Geofisika: earthquake data from
  [data.bmkg.go.id](https://data.bmkg.go.id) and weather forecasts from
  `api.bmkg.go.id/publik/prakiraan-cuaca`. BMKG requires that it be credited as the
  source, and this server adds that credit to every response.
- **[wilayah.id](https://wilayah.id)**: Kemendagri administrative region codes.

This project is not affiliated with BMKG or Kemendagri. For emergencies and official
tsunami warnings, always follow BMKG's official channels.

## Roadmap

- Early-warning weather alerts (peringatan dini cuaca)
- Air quality and tide data
- National holidays and collective leave (libur nasional, cuti bersama)

## License

MIT © Rico Tri Wahyu

