/**
 * Product rules for duplicate/recurrence matching, privacy and quotas.
 * Versioned here with provenance; mutable department/officer policy lives in the database.
 */
export const MATCH_POLICY = {
  version: '2026-12-30',
  radiusM: 500,
  duplicateHours: 72,
  recurrenceDays: 90,
  minOverlap: 0.34,
} as const;

export const PUBLIC_MAP = {
  minGroupSize: Number(process.env.NEXT_PUBLIC_MAP_MIN_GROUP_SIZE || 3),
  cellDegrees: 0.05,
} as const;

export const EVIDENCE_POLICY = {
  maxBytes: 10 * 1024 * 1024,
  directUploadThresholdBytes: 4 * 1024 * 1024,
  officerIdMaxBytes: 5 * 1024 * 1024,
  maxImageDimension: 12_000,
  signedUrlTtlSeconds: 300,
  uploadIntentTtlMinutes: 15,
} as const;

export const CHAT_POLICY = {
  realUserPerMinute: 20,
  demoPerMinute: 8,
  defaultMaxTokens: Number(process.env.CHAT_MAX_TOKENS || 1500),
  timeoutMs: Number(process.env.CHAT_TIMEOUT_MS || 25_000),
  threadTtlHours: 24,
  maxHistoryMessages: 12,
} as const;

export const OFFICER_POLICY = {
  idCardRetentionDays: 180,
  idCardMaxBytes: 5 * 1024 * 1024,
} as const;

// Normalized observation tag vocabulary used for matching across languages/scripts.
export const OBSERVATION_TAGS: Record<string, string[]> = {
  air: ['smoke', 'dust', 'odour', 'visibility', 'exhaust', 'burning'],
  waste: ['dumping', 'debris', 'burning', 'smouldering', 'leachate', 'sewage'],
  noise: ['construction', 'machinery', 'traffic', 'loudspeaker', 'night'],
  water: ['discharge', 'foam', 'oil_sheen', 'odour', 'fish_kill', 'sewage'],
};

export function normalizeTags(category: string, observationTypes: string[] | undefined, text: string | undefined): string[] {
  const vocab = OBSERVATION_TAGS[category] || [];
  const hay = `${(observationTypes || []).join(' ')} ${text || ''}`.toLowerCase();
  const tags = new Set<string>();
  for (const v of vocab) {
    const words = v.split('_');
    if (words.every((w) => hay.includes(w))) tags.add(v);
  }
  if (tags.size === 0 && observationTypes && observationTypes.length > 0) {
    for (const o of observationTypes) tags.add(o.toLowerCase().trim());
  }
  return [...tags];
}
