export type HotspotId = 'air' | 'water' | 'noise' | 'waste';

export type StoryTabId = 'report' | 'review' | 'action';

export interface EnvironmentHotspot {
  id: HotspotId;
  label: string;
  status: 'Active' | 'Planned' | 'Reporting available';
  summary: string;
  whatToNotice: string;
  helpfulEvidence: string;
  platformSupport: string;
  ctaLabel?: string;
  ctaTarget?: string;
  /** Approximate anchor inside the daylight landscape viewport (%) */
  xPct: number;
  yPct: number;
}

export interface StoryBeat {
  index: number;
  tab: StoryTabId;
  tabNumber: '01' | '02' | '03';
  stageName: string;
  subLabel: string;
  copy: string;
  detail: string;
  /** Whether a chart/reference card snippet is shown */
  visualKind: 'pin' | 'context' | 'analysis' | 'verify' | 'inspect' | 'resolve';
}
