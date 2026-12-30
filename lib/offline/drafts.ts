export interface OfflineDraft {
  category: string;
  title: string;
  description: string;
  observedAt: string;
  locationName: string;
  lat: number | null;
  lng: number | null;
  observationTypes: string[];
  savedAt: string;
}

const PREFIX = 'vayu:offline-draft:';

function keyFor(scope: string): string {
  return `${PREFIX}${scope}`;
}

/** Drafts are user-scoped and contain no credentials or private file bytes. */
export function saveDraft(scope: string, draft: OfflineDraft): void {
  try {
    localStorage.setItem(keyFor(scope), JSON.stringify(draft));
  } catch {
    // storage unavailable or quota exceeded
  }
}

export function loadDraft(scope: string): OfflineDraft | null {
  try {
    const raw = localStorage.getItem(keyFor(scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineDraft;
    if (!parsed || typeof parsed.title !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearDraft(scope: string): void {
  try {
    localStorage.removeItem(keyFor(scope));
  } catch {
    // ignore
  }
}
