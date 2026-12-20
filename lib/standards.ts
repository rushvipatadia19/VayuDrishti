import type { IncidentCategory, Pollutant } from '@/lib/types';

export interface RegulatoryStandard {
  id: string;
  code: string;
  category: IncidentCategory;
  pollutant?: Pollutant;
  name: string;
  authority: string;
  jurisdiction: string;
  version: string;
  clause: string;
  averagingPeriod: string | null;
  limit: number | null;
  unit: string | null;
  thresholdText: string;
  bindingType: 'binding' | 'guideline' | 'complaint_workflow';
  sourceUrl: string;
  lastVerified: string;
  excerpt: string;
  applicabilityNote: string;
}

/**
 * Single versioned registry of verified primary regulatory documents in India.
 * Contains only verified Indian standards; demo thresholds from external prototypes are excluded.
 */
export const CPCB_NAAQS_2009_URL =
  'https://cpcb.nic.in/uploads/National_Ambient_Air_Quality_Standards.pdf';

export const STANDARDS_REGISTRY: RegulatoryStandard[] = [
  {
    id: 'cpcb-naaqs-pm25-24h',
    code: 'NAAQS-PM2.5-24H',
    category: 'air',
    pollutant: 'PM2.5',
    name: 'CPCB NAAQS 2009',
    authority: 'Central Pollution Control Board (India)',
    jurisdiction: 'India (Industrial, Residential, Rural & Other Areas)',
    version: 'B-29016/20/90/PCI-L (18 Nov 2009)',
    clause: 'PM2.5, 24-hour time-weighted average',
    averagingPeriod: '24h',
    limit: 60,
    unit: 'µg/m³',
    thresholdText: '60 µg/m³ (24-hour average); 40 µg/m³ (annual)',
    bindingType: 'binding',
    sourceUrl: CPCB_NAAQS_2009_URL,
    lastVerified: '2026-12-21',
    excerpt:
      'National Ambient Air Quality Standards (2009) prescribe a 24-hour time-weighted average limit of 60 µg/m³ for PM2.5 (annual average: 40 µg/m³). A single instantaneous reading cannot by itself establish a 24-hour breach.',
    applicabilityNote:
      'Applies only when comparing a compatible 24-hour averaged PM2.5 measurement in µg/m³. Spot checks require follow-up monitoring.',
  },
  {
    id: 'cpcb-naaqs-pm10-24h',
    code: 'NAAQS-PM10-24H',
    category: 'air',
    pollutant: 'PM10',
    name: 'CPCB NAAQS 2009',
    authority: 'Central Pollution Control Board (India)',
    jurisdiction: 'India (Industrial, Residential, Rural & Other Areas)',
    version: 'B-29016/20/90/PCI-L (18 Nov 2009)',
    clause: 'PM10, 24-hour time-weighted average',
    averagingPeriod: '24h',
    limit: 100,
    unit: 'µg/m³',
    thresholdText: '100 µg/m³ (24-hour average); 60 µg/m³ (annual)',
    bindingType: 'binding',
    sourceUrl: CPCB_NAAQS_2009_URL,
    lastVerified: '2026-12-21',
    excerpt:
      'National Ambient Air Quality Standards (2009) prescribe a 24-hour time-weighted average limit of 100 µg/m³ for PM10 (annual average: 60 µg/m³).',
    applicabilityNote:
      'Applies only to compatible 24-hour averaged PM10 measurements in µg/m³.',
  },
  {
    id: 'swm-rules-2016',
    code: 'SWM-2016',
    category: 'waste',
    name: 'Solid Waste Management Rules, 2016',
    authority: 'MoEFCC, Government of India',
    jurisdiction: 'India (Municipal Solid Waste & Open Burning)',
    version: 'G.S.R. 1357(E) (8 Apr 2016)',
    clause: 'Prohibition of open dumping & open burning of solid waste',
    averagingPeriod: null,
    limit: null,
    unit: null,
    thresholdText: 'Complaint-based field inspection (no numeric sensor limit)',
    bindingType: 'binding',
    sourceUrl: 'https://cpcb.nic.in/uploads/MSW/SWM_2016.pdf',
    lastVerified: '2026-12-21',
    excerpt:
      'Municipal solid waste rules prohibit littering, dumping in open spaces/water bodies, and open burning of waste. Verification requires on-ground inspection and photographic evidence.',
    applicabilityNote:
      'Field-verification reference only. No automated numeric threshold or soil-sensing claim is applied.',
  },
  {
    id: 'noise-rules-2000',
    code: 'NOISE-2000',
    category: 'noise',
    name: 'Noise Pollution (Regulation & Control) Rules, 2000',
    authority: 'MoEFCC / CPCB (India)',
    jurisdiction: 'India (Zone-dependent: Industrial / Commercial / Residential / Silence)',
    version: 'S.O. 123(E) (14 Feb 2000, as amended)',
    clause: 'Ambient noise standards by zone & day/night period',
    averagingPeriod: null,
    limit: null,
    unit: 'dB(A) Leq',
    thresholdText: 'Zone- and time-dependent (requires calibrated Leq & land-use confirmation)',
    bindingType: 'binding',
    sourceUrl: 'https://cpcb.nic.in/noise-pollution-rules/',
    lastVerified: '2026-12-21',
    excerpt:
      'Ambient noise limits vary by zone classification (Industrial, Commercial, Residential, Silence) and period (Day 6 am–10 pm; Night 10 pm–6 am). Uncalibrated phone apps cannot establish a regulatory breach.',
    applicabilityNote:
      'Automated dB(A) screening is disabled until zone classification and calibrated Leq measurement source are verified.',
  },
  {
    id: 'cpcb-water-designated-use',
    code: 'WATER-CPCB-DBU',
    category: 'water',
    name: 'CPCB Designated Best Use Water Quality Criteria',
    authority: 'Central Pollution Control Board (India)',
    jurisdiction: 'India (Surface Water Classes A–E)',
    version: 'CPCB Surface Water Classification',
    clause: 'Criteria depend on designated water use, sample method & parameter',
    averagingPeriod: null,
    limit: null,
    unit: null,
    thresholdText: 'Use- and parameter-specific (lab/field sampling required)',
    bindingType: 'guideline',
    sourceUrl: 'https://cpcb.nic.in/water-quality-criteria/',
    lastVerified: '2026-12-21',
    excerpt:
      'Surface water criteria differ across designated uses (drinking, bathing, propagation of wildlife, irrigation). Turbidity, pH, DO, or odour require context-specific sampling before comparison.',
    applicabilityNote:
      'Do not compare unverified observations or drinking-water targets against unrelated surface water discharge complaints.',
  },
];

export const CPCB_STANDARDS: Record<Pollutant, RegulatoryStandard> = {
  'PM2.5': STANDARDS_REGISTRY[0],
  PM10: STANDARDS_REGISTRY[1],
};

export const ANNUAL_LIMITS: Record<Pollutant, number> = {
  'PM2.5': 40,
  PM10: 60,
};

export function getStandardForPollutant(pollutant: Pollutant): RegulatoryStandard {
  return CPCB_STANDARDS[pollutant];
}

export function getStandardsForCategory(category: IncidentCategory): RegulatoryStandard[] {
  return STANDARDS_REGISTRY.filter((s) => s.category === category);
}
