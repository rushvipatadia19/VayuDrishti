import type {
  ComparisonStatus,
  Incident,
  Pollutant,
  Reading,
  ThresholdCheck,
} from '@/lib/types';
import { pm10ToAqi, pm25ToAqi } from '@/lib/aqi';

const MIN_BASELINE_SAMPLES = 5;
const ANOMALY_Z_THRESHOLD = 2.5;
const STALE_HOURS = 48;

/**
 * Population z-score comparing `target` strictly against PRIOR baseline values.
 * Returns null if baseline has fewer than 1 value or zero variance (no artificial `|| 1` denominator).
 * Caller must compare the UNROUNDED result against ANOMALY_Z_THRESHOLD before rounding for display.
 */
export function computePopulationZScore(
  target: number,
  priorBaseline: number[]
): { raw: number | null; display: number | null; reason?: string } {
  const valid = priorBaseline.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) {
    return { raw: null, display: null, reason: 'No prior baseline readings available.' };
  }
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const variance = valid.reduce((acc, x) => acc + (x - mean) ** 2, 0) / valid.length;
  if (variance === 0) {
    return {
      raw: null,
      display: null,
      reason: 'Constant baseline window (zero variance); z-score is undefined.',
    };
  }
  const sd = Math.sqrt(variance);
  const raw = (target - mean) / sd;
  return { raw, display: +raw.toFixed(2) };
}

/**
 * Linear regression historical replay helper.
 * Returns empty array for empty or insufficient windows — never fabricates zeros!
 */
export function linearReplay(readings: number[], steps = 3): number[] {
  const window = readings.slice(-14).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const n = window.length;
  if (n < 3) return [];

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += window[i];
    sumXY += i * window[i];
    sumXX += i * i;
  }

  const denominator = n * sumXX - sumX * sumX;
  const slope = denominator === 0 ? 0 : (n * sumXY - sumX * sumY) / denominator;
  const intercept = (sumY - slope * sumX) / n;

  const result: number[] = [];
  for (let step = 1; step <= steps; step++) {
    const predicted = Math.max(0, +(slope * (n - 1 + step) + intercept).toFixed(1));
    result.push(predicted);
  }
  return result;
}

/**
 * Sort and deduplicate comparable station readings chronologically (oldest -> newest).
 */
export function normalizeReadings(readings: Reading[]): Reading[] {
  const byTime = new Map<string, Reading>();
  for (const r of readings) {
    if (typeof r.value !== 'number' || !Number.isFinite(r.value) || !r.measuredAt) continue;
    const ms = Date.parse(r.measuredAt);
    if (!Number.isFinite(ms)) continue;
    byTime.set(new Date(ms).toISOString(), r);
  }
  return Array.from(byTime.entries())
    .sort((a, b) => Date.parse(a[0]) - Date.parse(b[0]))
    .map(([, r]) => r);
}

/**
 * Strictly guarded threshold check.
 * Handles equality explicitly ("at_threshold"), refuses single spot readings against 24h limits,
 * and refuses non-air categories without validated standards.
 */
export function thresholdCheck(params: {
  observed: number | null;
  averagingPeriod: string | null;
  standard: {
    name: string;
    limit: number | null;
    unit: string | null;
    averagingPeriod: string | null;
  };
  category: Incident['category'];
  isStationDailyWindow?: boolean;
}): ThresholdCheck {
  const { observed, averagingPeriod, standard, category, isStationDailyWindow } = params;

  if (category !== 'air' || standard.limit === null || !standard.unit) {
    return {
      limit: null,
      unit: null,
      averagingPeriod: null,
      standard: standard.name,
      observed: null,
      exceeded: null,
      ratio: null,
      comparisonStatus: 'awaiting_field_verification',
      comparisonReason:
        'No validated automated threshold applies to this category. A field verification is required.',
    };
  }

  if (observed === null || !Number.isFinite(observed)) {
    return {
      limit: standard.limit,
      unit: standard.unit,
      averagingPeriod: standard.averagingPeriod,
      standard: standard.name,
      observed: null,
      exceeded: null,
      ratio: null,
      comparisonStatus: 'insufficient_comparable_data',
      comparisonReason: 'No numeric observation or baseline reading available for comparison.',
    };
  }

  // A single spot reading without a matching averaging period cannot establish a 24-hour breach
  const compatibleWindow =
    Boolean(isStationDailyWindow) ||
    (averagingPeriod !== null &&
      standard.averagingPeriod !== null &&
      averagingPeriod.toLowerCase() === standard.averagingPeriod.toLowerCase());

  if (!compatibleWindow) {
    return {
      limit: standard.limit,
      unit: standard.unit,
      averagingPeriod: standard.averagingPeriod,
      standard: standard.name,
      observed,
      exceeded: null,
      ratio: +(observed / standard.limit).toFixed(2),
      comparisonStatus: 'insufficient_comparable_data',
      comparisonReason: `Single observation (${observed} ${standard.unit}) lacks a matching ${standard.averagingPeriod ?? '24h'} averaging window; cannot establish a regulatory breach.`,
    };
  }

  const ratio = +(observed / standard.limit).toFixed(2);
  let comparisonStatus: ComparisonStatus;
  let comparisonReason: string;
  let exceeded: boolean;

  if (observed > standard.limit) {
    comparisonStatus = 'exceeded';
    exceeded = true;
    comparisonReason = `Observed ${observed} ${standard.unit} is above the ${standard.limit} ${standard.unit} (${standard.averagingPeriod}) screening limit (${ratio}×). Supports human review, not an official ruling.`;
  } else if (observed === standard.limit) {
    comparisonStatus = 'at_threshold';
    exceeded = false;
    comparisonReason = `Observed ${observed} ${standard.unit} equals the ${standard.limit} ${standard.unit} (${standard.averagingPeriod}) screening limit (at threshold).`;
  } else {
    comparisonStatus = 'within_limit';
    exceeded = false;
    comparisonReason = `Observed ${observed} ${standard.unit} is below the ${standard.limit} ${standard.unit} (${standard.averagingPeriod}) screening limit (${ratio}×).`;
  }

  return {
    limit: standard.limit,
    unit: standard.unit,
    averagingPeriod: standard.averagingPeriod,
    standard: standard.name,
    observed,
    exceeded,
    ratio,
    comparisonStatus,
    comparisonReason,
  };
}

export function assessDataQuality(
  readings: Reading[],
  reportedValue: number | null,
  category: Incident['category']
): 'valid' | 'stale' | 'implausible' | 'missing' | 'insufficient_data' {
  if (category !== 'air') {
    return reportedValue === null ? 'missing' : 'insufficient_data';
  }
  if (reportedValue === null && readings.length === 0) return 'missing';

  const effective = reportedValue ?? readings.at(-1)?.value ?? null;
  if (effective !== null && (!Number.isFinite(effective) || effective < 0 || effective > 1500)) {
    return 'implausible';
  }

  const latest = readings.at(-1);
  if (latest) {
    const ageHours = (Date.now() - Date.parse(latest.measuredAt)) / 3_600_000;
    if (ageHours > STALE_HOURS) return 'stale';
  }
  if (readings.length < MIN_BASELINE_SAMPLES && reportedValue === null) {
    return 'insufficient_data';
  }
  return 'valid';
}

/**
 * Compute deterministic, explainable analysis without ever inventing zeros, future dates from old data,
 * or PM compliance results for non-air categories.
 */
export function runAnalysis(params: {
  incident: Incident;
  readings: Reading[];
  standard: {
    id?: string;
    name: string;
    clause: string;
    limit: number | null;
    unit: string | null;
    averagingPeriod: string | null;
    excerpt: string;
    sourceUrl?: string;
  };
}): {
  isAnomaly: boolean;
  zScore: number | null;
  forecast: { t: string; value: number }[];
  forecastKind: 'historical_replay' | 'unavailable';
  forecastReason: string | null;
  threshold: ThresholdCheck;
  dataQuality: 'valid' | 'stale' | 'implausible' | 'missing' | 'insufficient_data';
  unknowns: string[];
  currentAqi: number | null;
  aqiBucket: string | null;
} {
  const { incident, standard } = params;
  const unknowns: string[] = [];

  // Guard non-air categories strictly
  if (incident.category !== 'air') {
    const threshold = thresholdCheck({
      observed: null,
      averagingPeriod: null,
      standard,
      category: incident.category,
    });
    return {
      isAnomaly: false,
      zScore: null,
      forecast: [],
      forecastKind: 'unavailable',
      forecastReason: `PM trend forecasting does not apply to ${incident.category} complaints.`,
      threshold,
      dataQuality: 'missing',
      unknowns: [
        'Complaint requires physical field verification.',
        'No validated automated sensor feed is attached for this category.',
      ],
      currentAqi: null,
      aqiBucket: null,
    };
  }

  const ordered = normalizeReadings(params.readings);
  const hasReportedValue = incident.reportedValue !== null && incident.reportedValue !== undefined && Number.isFinite(incident.reportedValue);
  const latestReading = ordered.at(-1) ?? null;

  // Empty data: return unavailable — NEVER fabricate AQI 0 or zero forecasts!
  if (!hasReportedValue && ordered.length === 0) {
    const threshold = thresholdCheck({
      observed: null,
      averagingPeriod: null,
      standard,
      category: 'air',
    });
    return {
      isAnomaly: false,
      zScore: null,
      forecast: [],
      forecastKind: 'unavailable',
      forecastReason: 'No station readings or numeric observations available.',
      threshold,
      dataQuality: 'missing',
      unknowns: [
        'No monitoring station reading or citizen measurement is attached.',
        'Field verification is required before any quantitative assessment.',
      ],
      currentAqi: null,
      aqiBucket: null,
    };
  }

  const observed = hasReportedValue ? (incident.reportedValue as number) : (latestReading?.value ?? null);
  const isStationDailyWindow = !hasReportedValue && Boolean(latestReading);
  const averagingPeriod = hasReportedValue ? (incident.averagingPeriod ?? null) : (latestReading ? '24h' : null);

  // Exclude test point & future values from baseline when computing z-score
  let priorBaseline: number[] = [];
  if (hasReportedValue) {
    // Compare citizen observation strictly against historical readings prior to observedAt (if supplied)
    const obsMs = incident.observedAt ? Date.parse(incident.observedAt) : Infinity;
    priorBaseline = ordered
      .filter((r) => Date.parse(r.measuredAt) < obsMs)
      .map((r) => r.value);
  } else if (ordered.length > 1) {
    priorBaseline = ordered.slice(0, -1).map((r) => r.value);
  }

  let zRaw: number | null = null;
  let zDisplay: number | null = null;
  if (observed !== null && priorBaseline.length >= MIN_BASELINE_SAMPLES) {
    const zRes = computePopulationZScore(observed, priorBaseline);
    zRaw = zRes.raw;
    zDisplay = zRes.display;
    if (zRes.reason) unknowns.push(zRes.reason);
  } else if (observed !== null) {
    unknowns.push(`Fewer than ${MIN_BASELINE_SAMPLES} prior readings available for statistical anomaly screening.`);
  }

  const isAnomaly = zRaw !== null && zRaw > ANOMALY_Z_THRESHOLD;

  // Historical replay anchored strictly to the LAST eligible observation timestamp (never Date.now()!)
  let forecastWithDates: { t: string; value: number }[] = [];
  let forecastKind: 'historical_replay' | 'unavailable' = 'unavailable';
  let forecastReason: string | null = null;

  if (ordered.length >= MIN_BASELINE_SAMPLES && latestReading) {
    // Detect median sampling interval in hours (must be regular ~18h–36h daily cadence for daily replay)
    const diffs: number[] = [];
    for (let i = 1; i < ordered.length; i++) {
      const h = (Date.parse(ordered[i].measuredAt) - Date.parse(ordered[i - 1].measuredAt)) / 3_600_000;
      if (h > 0) diffs.push(h);
    }
    diffs.sort((a, b) => a - b);
    const medianHours = diffs.length > 0 ? diffs[Math.floor(diffs.length / 2)] : 0;

    if (medianHours >= 18 && medianHours <= 36) {
      const replayVals = linearReplay(ordered.map((r) => r.value), 3);
      const anchorMs = Date.parse(latestReading.measuredAt);
      const stepMs = Math.round(medianHours) * 3_600_000;
      forecastWithDates = replayVals.map((val, idx) => ({
        t: new Date(anchorMs + (idx + 1) * stepMs).toISOString(),
        value: val,
      }));
      forecastKind = 'historical_replay';
      forecastReason = `Historical linear replay anchored to ${latestReading.measuredAt.slice(0, 10)} (not a live forecast).`;
    } else {
      forecastReason = 'Station sampling interval is irregular; projection is unavailable.';
    }
  } else {
    forecastReason = `At least ${MIN_BASELINE_SAMPLES} comparable readings are required for historical replay.`;
  }

  const threshold = thresholdCheck({
    observed,
    averagingPeriod,
    standard,
    category: 'air',
    isStationDailyWindow,
  });

  const dq = assessDataQuality(ordered, incident.reportedValue, 'air');
  unknowns.unshift('Automated assessments support human review and do not establish causal source or legal liability.');
  if (dq === 'stale') {
    unknowns.push('Underlying station readings are historical (>48h old); do not represent live conditions.');
  }
  if (isAnomaly) {
    unknowns.push('Station sensor calibration and localized emission source require field verification.');
  }

  const pollutant: Pollutant = incident.pollutant ?? 'PM2.5';
  const aqiResult =
    observed !== null
      ? pollutant === 'PM10'
        ? pm10ToAqi(observed)
        : pm25ToAqi(observed)
      : { aqi: null, aqiBucket: null };

  return {
    isAnomaly,
    zScore: zDisplay,
    forecast: forecastWithDates,
    forecastKind,
    forecastReason,
    threshold,
    dataQuality: dq,
    unknowns,
    currentAqi: aqiResult.aqi,
    aqiBucket: aqiResult.aqiBucket,
  };
}
