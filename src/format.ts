import type { Earthquake, ForecastSlot, WeatherForecast } from './bmkg.js';
import type { RegionMatch } from './wilayah.js';

export const BMKG_ATTRIBUTION = 'Source: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika), https://data.bmkg.go.id';
export const WILAYAH_ATTRIBUTION = 'Source: wilayah.id (Kemendagri administrative codes)';

export function formatEarthquake(q: Earthquake, distanceKm?: number): string {
  const lines = [
    `M${q.magnitude.toFixed(1)}, depth ${q.depthKm} km: ${q.region}`,
    `  Time: ${q.localTime} (${q.time})`,
    `  Epicentre: ${q.latitudeText}, ${q.longitudeText}`,
  ];
  if (distanceKm !== undefined) lines.push(`  Distance from you: ${Math.round(distanceKm)} km`);
  if (q.potential) lines.push(`  Tsunami potential: ${q.potential}`);
  if (q.felt) lines.push(`  Felt (MMI): ${q.felt}`);
  if (q.shakemapUrl) lines.push(`  Shakemap: ${q.shakemapUrl}`);
  return lines.join('\n');
}

function summariseDay(slots: ForecastSlot[]): string {
  const temps = slots.map((s) => s.temperatureC);
  const rain = slots.reduce((sum, s) => sum + (s.rainMm || 0), 0);
  const conditions = [...new Set(slots.map((s) => s.weather))].join(', ');
  return `${Math.min(...temps)}–${Math.max(...temps)} °C, ${conditions}${rain > 0 ? `, rain ${rain.toFixed(1)} mm` : ''}`;
}

export function formatForecast(f: WeatherForecast, days: number): string {
  const { location: l } = f;
  const header = `Weather forecast for ${l.village}, ${l.district}, ${l.city}, ${l.province} (${l.code}), times in ${l.timezone}`;

  const byDay = new Map<string, ForecastSlot[]>();
  for (const slot of f.slots) {
    const day = slot.localTime.slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day)!.push(slot);
  }

  const sections: string[] = [header];
  for (const [day, slots] of [...byDay.entries()].slice(0, days)) {
    sections.push(`\n${day}: ${summariseDay(slots)}`);
    for (const s of slots) {
      sections.push(
        `  ${s.localTime.slice(11, 16)}  ${String(s.temperatureC).padStart(2)} °C  ${s.weather} (${s.weatherEn}), ` +
          `humidity ${s.humidity}%, wind ${s.windDirection} ${s.windSpeedKmh} km/h` +
          (s.rainMm ? `, rain ${s.rainMm} mm` : ''),
      );
    }
  }
  return sections.join('\n');
}

export function formatRegionMatches(matches: RegionMatch[]): string {
  return matches
    .map(
      (m) =>
        `${m.village.code}  ${m.village.name}, Kec. ${m.district.name}, ${m.regency.name}, ${m.province.name}`,
    )
    .join('\n');
}
