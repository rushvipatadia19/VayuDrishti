import test from 'node:test';
import assert from 'node:assert/strict';
import { runAnalysis, assessDataQuality } from '../analysis';
import type { Incident, Reading } from '../types';

const BASE_STANDARD = {
  id: 'naaqs-pm25',
  name: 'NAAQS 2009',
  clause: 'PM2.5 24-hour',
  limit: 60,
  unit: 'µg/m³',
  averagingPeriod: '24h',
  excerpt: '24-hour average limit for PM2.5 is 60 µg/m³.',
};

function makeIncident(overrides: Partial<Incident> = {}): Incident {
  return {
    id: 'inc-test-1',
    title: 'Test Air Incident',
    description: 'Test description',
    category: 'air',
    pollutant: 'PM2.5',
    reportedValue: null,
    averagingPeriod: '24h',
    stationId: 'stn-1',
    locationName: 'Test Station',
    lat: 28.6,
    lng: 77.2,
    imageUrl: null,
    status: 'open',
    createdAt: '2026-12-20T00:00:00.000Z',
    ...overrides,
  };
}

function makeReadings(values: number[]): Reading[] {
  const now = Date.now();
  return values.map((value, idx) => ({
    id: `r-${idx}`,
    stationId: 'stn-1',
    pollutant: 'PM2.5',
    value,
    aqi: null,
    aqiBucket: null,
    measuredAt: new Date(now - (values.length - idx) * 3_600_000).toISOString(),
  }));
}

test('1. Valid reading of 0 is treated as a genuine measurement, not missing data', () => {
  const readings = makeReadings([10, 12, 11, 9, 10, 0]);
  const res = runAnalysis({
    incident: makeIncident({ reportedValue: null }),
    readings,
    standard: BASE_STANDARD,
  });
  assert.notEqual(res.dataQuality, 'missing');
  assert.equal(res.threshold.observed, 0);
  assert.equal(res.threshold.exceeded, false);
});

test('2. Positive valid incident-reported measurement is analyzed correctly', () => {
  const readings = makeReadings([20, 22, 21, 19, 20]);
  const res = runAnalysis({
    incident: makeIncident({ reportedValue: 120, averagingPeriod: '24h' }),
    readings,
    standard: BASE_STANDARD,
  });
  assert.equal(res.threshold.observed, 120);
  assert.equal(res.threshold.exceeded, true);
  assert.equal(res.dataQuality, 'valid');
});

test('3. Valid historical reading is used when reportedValue is null', () => {
  const readings = makeReadings([30, 32, 31, 29, 85]);
  const res = runAnalysis({
    incident: makeIncident({ reportedValue: null }),
    readings,
    standard: BASE_STANDARD,
  });
  assert.equal(res.threshold.observed, 85);
  assert.equal(res.threshold.exceeded, true);
});

test('4 & 5. No reportedValue and no readings returns missing/unavailable, not zero or false safe conclusion', () => {
  const res = runAnalysis({
    incident: makeIncident({ reportedValue: null }),
    readings: [],
    standard: BASE_STANDARD,
  });
  assert.equal(res.dataQuality, 'missing');
  assert.equal(res.threshold.observed, null);
  assert.equal(res.threshold.exceeded, null);
  assert.equal(res.currentAqi, null);
  assert.equal(res.forecastKind, 'unavailable');
});

test('6. Non-finite values (NaN, Infinity) are not treated as valid measurements', () => {
  const resNaN = runAnalysis({
    incident: makeIncident({ reportedValue: Number.NaN }),
    readings: [],
    standard: BASE_STANDARD,
  });
  assert.equal(resNaN.dataQuality, 'missing');
  assert.equal(resNaN.threshold.observed, null);

  const resInf = runAnalysis({
    incident: makeIncident({ reportedValue: Number.POSITIVE_INFINITY }),
    readings: [],
    standard: BASE_STANDARD,
  });
  assert.equal(resInf.dataQuality, 'missing');
  assert.equal(resInf.threshold.observed, null);

  assert.equal(assessDataQuality([], Number.NaN, 'air'), 'implausible');
  assert.equal(assessDataQuality([], Number.POSITIVE_INFINITY, 'air'), 'implausible');
});

test('7. Existing valid-data analysis results remain unchanged', () => {
  const readings = makeReadings([40, 42, 41, 39, 40, 41]);
  const res = runAnalysis({
    incident: makeIncident({ reportedValue: null }),
    readings,
    standard: BASE_STANDARD,
  });
  assert.equal(res.dataQuality, 'valid');
  assert.equal(res.threshold.observed, 41);
  assert.equal(res.threshold.exceeded, false);
  assert.ok(res.zScore !== null);
});

test('8. Forecast: no historical readings returns empty unavailable forecast', () => {
  const res = runAnalysis({
    incident: makeIncident({ reportedValue: 50 }),
    readings: [],
    standard: BASE_STANDARD,
  });
  assert.deepEqual(res.forecast, []);
  assert.equal(res.forecastKind, 'unavailable');
});

test('9. Forecast: only one historical reading returns empty unavailable forecast', () => {
  const res = runAnalysis({
    incident: makeIncident({ reportedValue: null }),
    readings: makeReadings([45]),
    standard: BASE_STANDARD,
  });
  assert.deepEqual(res.forecast, []);
  assert.equal(res.forecastKind, 'unavailable');
});

test('10. Forecast: insufficient historical readings (< MIN_BASELINE_SAMPLES) returns unavailable', () => {
  const res = runAnalysis({
    incident: makeIncident({ reportedValue: null }),
    readings: makeReadings([40, 42, 44]),
    standard: BASE_STANDARD,
  });
  assert.deepEqual(res.forecast, []);
  assert.equal(res.forecastKind, 'unavailable');
});

test('11. Forecast: sufficient daily readings produces historical_replay', () => {
  const now = Date.now();
  const dailyReadings: Reading[] = [30, 32, 34, 36, 38, 40].map((value, idx) => ({
    id: `d-${idx}`,
    stationId: 'stn-1',
    pollutant: 'PM2.5',
    value,
    aqi: null,
    aqiBucket: null,
    measuredAt: new Date(now - (6 - idx) * 24 * 3_600_000).toISOString(),
  }));
  const res = runAnalysis({
    incident: makeIncident({ reportedValue: null }),
    readings: dailyReadings,
    standard: BASE_STANDARD,
  });
  assert.equal(res.forecastKind, 'historical_replay');
  assert.equal(res.forecast.length, 3);
});
