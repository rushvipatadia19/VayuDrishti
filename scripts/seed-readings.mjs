/**
 * Idempotent historical station & PM2.5/PM10 CSV readings importer for VayuDrishti.
 *
 * Imports:
 *   1. All stations from the static catalogue (`data/seed.json` → `stations`).
 *   2. Historical PM2.5 / PM10 readings from a CSV file you supply.
 *      NEVER invents or interpolates missing values.
 *
 * Required environment variables:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *
 * Usage:
 *   node --env-file=.env.local scripts/seed-readings.mjs path/to/readings.csv
 *   node --env-file=.env.local scripts/seed-readings.mjs --stations-only
 *
 * Expected CSV columns (header row required, UTF-8):
 *   Required:
 *     - station_id   (must match an id in data/seed.json, e.g. stn-01)
 *     - pollutant    (PM2.5 or PM10)
 *     - value        (numeric concentration in µg/m³, >= 0; empty rows skipped)
 *     - measured_at  (ISO-8601 timestamp or YYYY-MM-DD date string)
 *   Optional:
 *     - aqi          (integer AQI value, if precomputed in your source data)
 *     - aqi_bucket   (e.g. Good, Satisfactory, Moderate, Poor, Very Poor, Severe)
 *
 * Idempotency:
 *   Reading IDs are derived deterministically via SHA-256 from
 *   `${station_id}|${pollutant}|${isoMeasuredAt}`, so re-running the same CSV
 *   updates/keeps existing rows without duplicating them.
 *
 * Note: All imported readings are historical dataset records — never live feeds.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const args = process.argv.slice(2);
const stationsOnly = args.includes('--stations-only');
const csvArg = args.find((a) => !a.startsWith('--'));

if (!stationsOnly && !csvArg) {
  console.error('Usage: node --env-file=.env.local scripts/seed-readings.mjs <path/to/readings.csv> | --stations-only');
  process.exit(1);
}

function deterministicUuid(seedText) {
  const hex = crypto.createHash('sha256').update(seedText).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

function parseCsvLine(line) {
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  const seedPath = path.resolve(process.cwd(), 'data', 'seed.json');
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  const stations = Array.isArray(seed.stations) ? seed.stations : [];

  if (stations.length === 0) {
    console.error('No stations found in data/seed.json.');
    process.exit(1);
  }

  const stationRows = stations.map((s) => ({
    id: String(s.id),
    name: String(s.name),
    city: String(s.city),
    state: String(s.state),
    lat: Number(s.lat),
    lng: Number(s.lng),
  }));

  const { error: stnErr } = await supabase
    .from('stations')
    .upsert(stationRows, { onConflict: 'id' });

  if (stnErr) {
    console.error(`Failed upserting stations [${stnErr.code}]:`, stnErr.message);
    process.exit(1);
  }
  console.log(`Stations upserted: ${stationRows.length}`);

  if (stationsOnly) {
    console.log('Done (--stations-only). Historical readings unchanged.');
    return;
  }

  const validStationIds = new Set(stationRows.map((s) => s.id));
  const resolvedCsv = path.resolve(process.cwd(), csvArg);
  if (!fs.existsSync(resolvedCsv)) {
    console.error(`CSV file not found: ${resolvedCsv}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(resolvedCsv, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    console.error('CSV must contain a header row and at least one data row.');
    process.exit(1);
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idx = {
    station_id: headers.indexOf('station_id'),
    pollutant: headers.indexOf('pollutant'),
    value: headers.indexOf('value'),
    measured_at: headers.indexOf('measured_at'),
    aqi: headers.indexOf('aqi'),
    aqi_bucket: headers.indexOf('aqi_bucket'),
  };

  for (const reqCol of ['station_id', 'pollutant', 'value', 'measured_at']) {
    if (idx[reqCol] === -1) {
      console.error(`Missing required CSV column: ${reqCol}`);
      process.exit(1);
    }
  }

  const batch = [];
  let skipped = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const stationId = cols[idx.station_id] ?? '';
    const pollutant = cols[idx.pollutant] ?? '';
    const valStr = cols[idx.value] ?? '';
    const tsStr = cols[idx.measured_at] ?? '';

    if (!validStationIds.has(stationId) || (pollutant !== 'PM2.5' && pollutant !== 'PM10') || valStr === '' || tsStr === '') {
      skipped++;
      continue;
    }

    const value = Number(valStr);
    const tsMs = Date.parse(tsStr);
    if (!Number.isFinite(value) || value < 0 || Number.isNaN(tsMs)) {
      skipped++;
      continue;
    }

    const measuredAt = new Date(tsMs).toISOString();
    const aqiRaw = idx.aqi >= 0 ? cols[idx.aqi] : '';
    const aqiNum = aqiRaw !== '' && Number.isFinite(Number(aqiRaw)) ? Math.round(Number(aqiRaw)) : null;
    const aqiBucket = idx.aqi_bucket >= 0 && cols[idx.aqi_bucket] ? cols[idx.aqi_bucket] : null;

    batch.push({
      id: deterministicUuid(`${stationId}|${pollutant}|${measuredAt}`),
      station_id: stationId,
      pollutant,
      value,
      aqi: aqiNum,
      aqi_bucket: aqiBucket,
      measured_at: measuredAt,
    });
  }

  const CHUNK = 250;
  let imported = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const slice = batch.slice(i, i + CHUNK);
    const { error } = await supabase.from('readings').upsert(slice, { onConflict: 'id' });
    if (error) {
      console.error(`Failed upserting readings batch ${i}-${i + slice.length} [${error.code}]:`, error.message);
      process.exit(1);
    }
    imported += slice.length;
  }

  console.log(`Historical readings imported/updated: ${imported} (skipped invalid/empty rows: ${skipped})`);
}

main().catch((err) => {
  console.error('Import failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
