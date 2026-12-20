import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pm25ToAqi } from '../lib/aqi.js';
import { computePopulationZScore, runAnalysis, thresholdCheck } from '../lib/analysis.js';
import { assessIncidentPriority, compareByPriority } from '../lib/priority.js';
import { isAllowedTransition, summarizeText, toPublicIncidentSummary } from '../lib/db.js';
import { getStandardForPollutant } from '../lib/standards.js';

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// 1. PM2.5 = 60 -> sub-index 100, Satisfactory
check('PM2.5 60 maps to sub-index 100 (Satisfactory)', () => {
  const res = pm25ToAqi(60);
  assert.equal(res.aqi, 100);
  assert.equal(res.aqiBucket, 'Satisfactory');
});

// 2. Zero is valid numeric measurement (distinct from null)
check('Zero is treated as valid numeric value in 24h check', () => {
  const std = getStandardForPollutant('PM2.5');
  const res = thresholdCheck({
    observed: 0,
    averagingPeriod: '24h',
    standard: std,
    category: 'air',
  });
  assert.equal(res.observed, 0);
  assert.equal(res.comparisonStatus, 'within_limit');
  assert.equal(res.exceeded, false);
});

// 3. Empty readings & null reportedValue produce unavailable (no AQI 0, no 0 forecasts)
check('Empty readings produce no AQI 0 and no zero forecasts', () => {
  const std = getStandardForPollutant('PM2.5');
  const res = runAnalysis({
    incident: {
      id: 'test-empty',
      title: 'Dust',
      description: '',
      category: 'air',
      pollutant: 'PM2.5',
      reportedValue: null,
      stationId: null,
      locationName: 'Test Area',
      lat: null,
      lng: null,
      imageUrl: null,
      status: 'open',
      createdAt: '2026-12-20T00:00:00.000Z',
    },
    readings: [],
    standard: std,
  });
  assert.equal(res.currentAqi, null);
  assert.equal(res.aqiBucket, null);
  assert.equal(res.zScore, null);
  assert.deepEqual(res.forecast, []);
  assert.equal(res.forecastKind, 'unavailable');
  assert.equal(res.dataQuality, 'missing');
});

// 4. Nov 2019 historical replay anchors to Nov 2019, NEVER Dec 2026
check('Historical replay anchored to last eligible Nov 2019 observation', () => {
  const std = getStandardForPollutant('PM2.5');
  const readings = [1, 2, 3, 4, 5, 6, 7].map((d) => ({
    id: `r-${d}`,
    stationId: 'stn-01',
    pollutant: 'PM2.5' as const,
    value: 30 + d,
    aqi: null,
    aqiBucket: null,
    measuredAt: `2019-11-0${d}T00:00:00.000Z`,
  }));
  const res = runAnalysis({
    incident: {
      id: 'test-hist',
      title: 'Haze',
      description: '',
      category: 'air',
      pollutant: 'PM2.5',
      reportedValue: null,
      stationId: 'stn-01',
      locationName: 'Mumbai',
      lat: null,
      lng: null,
      imageUrl: null,
      status: 'open',
      createdAt: '2026-12-20T00:00:00.000Z',
    },
    readings,
    standard: std,
  });
  assert.equal(res.forecastKind, 'historical_replay');
  assert.equal(res.forecast.length, 3);
  assert.ok(res.forecast[0].t.startsWith('2019-11-08'), `Expected 2019-11-08, got ${res.forecast[0].t}`);
});

// 5. Population z-score excludes target -> [9,11,9,11,9,11] vs 30 = 20 (NOT 2.43)
check('Population z-score excludes target and returns 20', () => {
  const res = computePopulationZScore(30, [9, 11, 9, 11, 9, 11]);
  assert.equal(res.raw, 20);
  assert.equal(res.display, 20);
});

// 6. Constant baseline returns null (no artificial || 1 denominator)
check('Constant baseline returns null z-score', () => {
  const res = computePopulationZScore(25, [10, 10, 10, 10, 10]);
  assert.equal(res.raw, null);
  assert.equal(res.display, null);
});

// 7. Single spot reading 61 without 24h window MUST NOT establish a 24h breach
check('Single spot PM2.5 61 without 24h window returns insufficient_comparable_data', () => {
  const std = getStandardForPollutant('PM2.5');
  const res = thresholdCheck({
    observed: 61,
    averagingPeriod: null,
    standard: std,
    category: 'air',
  });
  assert.equal(res.comparisonStatus, 'insufficient_comparable_data');
  assert.equal(res.exceeded, null);
});

// 8. Equality at limit (60 vs 60) -> at_threshold, NOT exceeded or "0% above"
check('Equality 60 vs 60 reports at_threshold', () => {
  const std = getStandardForPollutant('PM2.5');
  const res = thresholdCheck({
    observed: 60,
    averagingPeriod: '24h',
    standard: std,
    category: 'air',
  });
  assert.equal(res.comparisonStatus, 'at_threshold');
  assert.equal(res.exceeded, false);
  assert.ok(!res.comparisonReason.includes('0% above'));
});

// 9. Non-air categories never invoke PM analysis
check('Waste, noise, water return awaiting_field_verification and empty forecast', () => {
  const std = getStandardForPollutant('PM2.5');
  for (const cat of ['waste', 'noise', 'water'] as const) {
    const res = runAnalysis({
      incident: {
        id: `test-${cat}`,
        title: `${cat} complaint`,
        description: '',
        category: cat,
        pollutant: null,
        reportedValue: null,
        stationId: null,
        locationName: 'Test',
        lat: null,
        lng: null,
        imageUrl: null,
        status: 'open',
        createdAt: '2026-12-20T00:00:00.000Z',
      },
      readings: [],
      standard: std,
    });
    assert.equal(res.threshold.comparisonStatus, 'awaiting_field_verification');
    assert.equal(res.currentAqi, null);
    assert.deepEqual(res.forecast, []);
  }
});

// 10. Single state machine
check('CaseStatus transitions strictly enforced', () => {
  assert.equal(isAllowedTransition('open', 'under_review'), true);
  assert.equal(isAllowedTransition('open', 'closed'), false);
  assert.equal(isAllowedTransition('under_review', 'action_taken'), true);
  assert.equal(isAllowedTransition('under_review', 'open'), true);
  assert.equal(isAllowedTransition('action_taken', 'closed'), true);
  assert.equal(isAllowedTransition('closed', 'open'), false);
});

// 11. Explainable priority queue ordering
check('Priority orders urgent before needs_review before standard before resolved', () => {
  const base = {
    description: '',
    category: 'air' as const,
    pollutant: 'PM2.5' as const,
    reportedValue: 50,
    stationId: 'stn-01',
    locationName: 'Area',
    lat: null,
    lng: null,
    imageUrl: null,
    createdAt: '2026-12-20T00:00:00.000Z',
  };
  const urgent = { ...base, id: '1', title: 'u', status: 'under_review' as const, isUrgent: true, assignedOfficerId: 'o1' };
  const review = { ...base, id: '2', title: 'r', status: 'open' as const, reportedValue: null, assignedOfficerId: null };
  const stdCase = { ...base, id: '3', title: 's', status: 'under_review' as const, assignedOfficerId: 'o1' };
  const done = { ...base, id: '4', title: 'd', status: 'closed' as const, assignedOfficerId: 'o1' };
  const sorted = [done, stdCase, review, urgent]
    .map((incident) => ({ incident, priority: assessIncidentPriority(incident) }))
    .sort(compareByPriority)
    .map((x) => x.incident.id);
  assert.deepEqual(sorted, ['1', '2', '3', '4']);
});

// 12. summarizeText never breaks decimals
check('summarizeText preserves decimal values', () => {
  const s = summarizeText('Observed 61.5 µg/m³ exceeds the 60 µg/m³ reference limit. Follow up required.', 120);
  assert.ok(s.includes('61.5'), `Decimal broken: ${s}`);
});

// 13. Public projection strips private fields
check('Public summary omits reporterId, coords, description, imageUrl', () => {
  const pub = toPublicIncidentSummary({
    id: 'abc',
    title: 'Smoke near market',
    description: 'Private phone 9876543210',
    category: 'air',
    pollutant: 'PM2.5',
    reportedValue: 80,
    stationId: 'stn-01',
    locationName: '12 Secret Street, Bandra West, Mumbai, Maharashtra',
    lat: 19.055,
    lng: 72.829,
    imageUrl: 'https://example.com/private.jpg',
    status: 'open',
    reporterId: 'user-secret',
    createdAt: '2026-12-20T00:00:00.000Z',
  }) as unknown as Record<string, unknown>;
  assert.equal(pub.reporterId, undefined);
  assert.equal(pub.lat, undefined);
  assert.equal(pub.description, undefined);
  assert.equal(pub.imageUrl, undefined);
  assert.equal(pub.areaLabel, 'Mumbai, Maharashtra');
});

// 14. Confirm EcoSignal demo fixtures absent from app/, components/, lib/
check('No EcoSignal demo fixtures leaked into app/components/lib', () => {
  const forbidden = ['Cedar Harbor', 'INC-2041', '0% above'];
  const scanDirs = ['app', 'components', 'lib'];
  for (const dir of scanDirs) {
    const walk = (d: string) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) {
          if (entry.name.startsWith('_checkpoint')) continue;
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          for (const f of forbidden) {
            assert.ok(!text.includes(f), `Forbidden EcoSignal fixture "${f}" found in ${full}`);
          }
        }
      }
    };
    walk(dir);
  }
});

console.log(`\nALL ${passed} REGRESSION CHECKS PASSED.`);
