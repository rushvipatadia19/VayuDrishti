export type AqiBucket =
  | 'Good'
  | 'Satisfactory'
  | 'Moderate'
  | 'Poor'
  | 'Very Poor'
  | 'Severe'
  | 'Unknown';

export const AQI_BANDS: { max: number; label: Exclude<AqiBucket, 'Unknown'>; token: string }[] = [
  { max: 50, label: 'Good', token: 'aqi-good' },
  { max: 100, label: 'Satisfactory', token: 'aqi-satisfactory' },
  { max: 200, label: 'Moderate', token: 'aqi-moderate' },
  { max: 300, label: 'Poor', token: 'aqi-poor' },
  { max: 400, label: 'Very Poor', token: 'aqi-very-poor' },
  { max: 500, label: 'Severe', token: 'aqi-severe' },
];

export function getBand(aqi: number | null | undefined): { label: AqiBucket; token: string } {
  if (aqi === null || aqi === undefined || Number.isNaN(aqi) || aqi < 0) {
    return { label: 'Unknown', token: 'aqi-unknown' };
  }
  return AQI_BANDS.find((b) => aqi <= b.max) ?? AQI_BANDS[5];
}

function linearSubIndex(
  value: number,
  breakpoints: [number, number, number, number][]
): number {
  const clamped = Math.max(0, value);
  for (const [cLow, cHigh, iLow, iHigh] of breakpoints) {
    if (clamped <= cHigh) {
      return Math.min(500, Math.round(iLow + ((clamped - cLow) / (cHigh - cLow)) * (iHigh - iLow)));
    }
  }
  return 500;
}

// CPCB Indian National Air Quality Index (IND-AQI) breakpoints for PM2.5 (µg/m³, 24-hr)
const PM25_BREAKPOINTS: [number, number, number, number][] = [
  [0, 30, 0, 50],
  [30, 60, 50, 100],
  [60, 90, 100, 200],
  [90, 120, 200, 300],
  [120, 250, 300, 400],
  [250, 380, 400, 500],
];

// CPCB Indian National Air Quality Index (IND-AQI) breakpoints for PM10 (µg/m³, 24-hr)
const PM10_BREAKPOINTS: [number, number, number, number][] = [
  [0, 50, 0, 50],
  [50, 100, 50, 100],
  [100, 250, 100, 200],
  [250, 350, 200, 300],
  [350, 430, 300, 400],
  [430, 510, 400, 500],
];

export function pm25ToAqi(pm25: number): { aqi: number; aqiBucket: AqiBucket } {
  if (Number.isNaN(pm25) || pm25 < 0) {
    return { aqi: 0, aqiBucket: 'Unknown' };
  }
  const aqi = linearSubIndex(pm25, PM25_BREAKPOINTS);
  return { aqi, aqiBucket: getBand(aqi).label };
}

export function pm10ToAqi(pm10: number): { aqi: number; aqiBucket: AqiBucket } {
  if (Number.isNaN(pm10) || pm10 < 0) {
    return { aqi: 0, aqiBucket: 'Unknown' };
  }
  const aqi = linearSubIndex(pm10, PM10_BREAKPOINTS);
  return { aqi, aqiBucket: getBand(aqi).label };
}

/**
 * Combined PM-based AQI (max of PM2.5 and PM10 sub-indices).
 * Note: Official CPCB AQI requires at least 3 pollutants including PM.
 */
export function combinedPmAqi(
  pm25: number | null | undefined,
  pm10: number | null | undefined
): { aqi: number | null; aqiBucket: AqiBucket } {
  const candidates: number[] = [];
  if (pm25 !== null && pm25 !== undefined && !Number.isNaN(pm25) && pm25 >= 0) {
    candidates.push(pm25ToAqi(pm25).aqi);
  }
  if (pm10 !== null && pm10 !== undefined && !Number.isNaN(pm10) && pm10 >= 0) {
    candidates.push(pm10ToAqi(pm10).aqi);
  }
  if (candidates.length === 0) {
    return { aqi: null, aqiBucket: 'Unknown' };
  }
  const maxAqi = Math.max(...candidates);
  return { aqi: maxAqi, aqiBucket: getBand(maxAqi).label };
}
