import type { Pollutant } from '@/lib/types';

export interface RegulatoryStandard {
  pollutant: Pollutant;
  name: string;
  version: string;
  clause: string;
  averagingPeriod: '24h' | 'annual';
  limit: number;
  unit: 'µg/m³';
  sourceUrl: string;
  excerpt: string;
}

/**
 * Single source of truth for CPCB NAAQS 2009 standards (residential, rural and other areas).
 * Source: Central Pollution Control Board notification B-29016/20/90/PCI-L (18 Nov 2009).
 */
export const CPCB_NAAQS_2009_URL =
  'https://cpcb.nic.in/uploads/National_Ambient_Air_Quality_Standards.pdf';

export const CPCB_STANDARDS: Record<Pollutant, RegulatoryStandard> = {
  'PM2.5': {
    pollutant: 'PM2.5',
    name: 'CPCB NAAQS 2009',
    version: 'B-29016/20/90/PCI-L (18 Nov 2009)',
    clause: 'PM2.5, 24-hour average (industrial, residential, rural & other areas)',
    averagingPeriod: '24h',
    limit: 60,
    unit: 'µg/m³',
    sourceUrl: CPCB_NAAQS_2009_URL,
    excerpt:
      'National Ambient Air Quality Standards (2009) prescribe a 24-hour time-weighted average limit of 60 µg/m³ for PM2.5 (annual average: 40 µg/m³) in industrial, residential, rural and other areas.',
  },
  PM10: {
    pollutant: 'PM10',
    name: 'CPCB NAAQS 2009',
    version: 'B-29016/20/90/PCI-L (18 Nov 2009)',
    clause: 'PM10, 24-hour average (industrial, residential, rural & other areas)',
    averagingPeriod: '24h',
    limit: 100,
    unit: 'µg/m³',
    sourceUrl: CPCB_NAAQS_2009_URL,
    excerpt:
      'National Ambient Air Quality Standards (2009) prescribe a 24-hour time-weighted average limit of 100 µg/m³ for PM10 (annual average: 60 µg/m³) in industrial, residential, rural and other areas.',
  },
};

export const ANNUAL_LIMITS: Record<Pollutant, number> = {
  'PM2.5': 40,
  PM10: 60,
};

export function getStandardForPollutant(pollutant: Pollutant): RegulatoryStandard {
  return CPCB_STANDARDS[pollutant];
}
