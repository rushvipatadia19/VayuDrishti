export type Pollutant = 'PM2.5' | 'PM10';
export type IncidentCategory = 'air' | 'waste' | 'noise' | 'water';
export type CaseStatus = 'open' | 'under_review' | 'action_taken' | 'closed';
export type CorrectiveActionStatus = 'pending' | 'in_progress' | 'completed';
export type EventVisibility = 'resident' | 'internal';
export type PriorityTier = 'urgent' | 'needs_review' | 'standard' | 'resolved';

export interface Station {
  id: string;
  name: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
}

export interface StationSummary extends Station {
  latestPm25: number | null;
  latestPm10: number | null;
  pm25MeasuredAt?: string | null;
  pm10MeasuredAt?: string | null;
  aqi: number | null;
  aqiBucket: string | null; // CPCB PM2.5 sub-index bands (not overall multi-pollutant AQI)
  measuredAt: string | null;
  source?: string;
}

export interface CaseMeasurement {
  id?: string;
  incidentId?: string;
  metric: string;
  value: number;
  unit: string;
  observedAt: string | null;
  source: string | null;
  averagingPeriod: string | null;
  context: string | null;
  verificationState: 'unverified' | 'field_verified' | 'station_baseline';
}

export interface Incident {
  id: string;
  title: string;
  description: string;
  category: IncidentCategory;
  pollutant: Pollutant | null;
  reportedValue: number | null;
  stationId: string | null;
  locationName: string;
  lat: number | null;
  lng: number | null;
  imageUrl: string | null;
  status: CaseStatus;
  observationTypes?: string[];
  observedAt?: string | null;
  measurementSource?: string | null;
  averagingPeriod?: string | null;
  reporterId?: string | null;
  assignedOfficerId?: string | null;
  assignedOfficerName?: string | null;
  isUrgent?: boolean;
  urgentReason?: string | null;
  monitoringRequired?: boolean;
  isDemo?: boolean;
  version?: number;
  createdAt: string;
  updatedAt?: string;
}

/**
 * Strictly sanitized projection safe for unauthenticated public community feeds & reference tracking.
 * Never exposes reporterId, assignedOfficerId, precise coordinates, private narratives, original photos, or internal notes.
 */
export interface PublicIncidentSummary {
  id: string;
  title: string;
  category: IncidentCategory;
  status: CaseStatus;
  areaLabel: string; // Coarse city/area only
  pollutant: Pollutant | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface PublicTrackSummary {
  id: string;
  title: string;
  category: IncidentCategory;
  status: CaseStatus;
  areaLabel: string;
  createdAt: string;
  updatedAt: string | null;
  publicUpdates: {
    id: string;
    kind: 'report' | 'status_change' | 'action' | 'analysis';
    summary: string;
    fromStatus: CaseStatus | null;
    toStatus: CaseStatus | null;
    createdAt: string;
  }[];
}

export interface Reading {
  id: string;
  stationId: string;
  pollutant: Pollutant;
  value: number;
  aqi: number | null;
  aqiBucket: string | null;
  measuredAt: string;
}

export type ComparisonStatus =
  | 'exceeded'
  | 'within_limit'
  | 'at_threshold'
  | 'insufficient_comparable_data'
  | 'awaiting_field_verification';

export interface ThresholdCheck {
  limit: number | null;
  unit: string | null;
  averagingPeriod: string | null;
  standard: string;
  observed: number | null;
  exceeded: boolean | null;
  ratio: number | null;
  comparisonStatus: ComparisonStatus;
  comparisonReason: string;
}

export interface StandardRef {
  id?: string;
  name: string;
  clause: string;
  excerpt: string;
  version?: string;
  sourceUrl?: string;
  bindingType?: 'binding' | 'guideline' | 'complaint_workflow';
}

export interface Analysis {
  id: string;
  incidentId: string;
  isAnomaly: boolean;
  zScore: number | null;
  forecast: { t: string; value: number }[];
  forecastKind?: 'historical_replay' | 'unavailable';
  forecastReason?: string | null;
  threshold: ThresholdCheck;
  standardRef: StandardRef;
  currentAqi: number | null;
  aqiBucket: string | null;
  dataQuality: 'valid' | 'stale' | 'implausible' | 'missing' | 'insufficient_data';
  unknowns: string[];
  explanation: string;
  nextStep: string;
  cacheHit: boolean;
  fallback: boolean;
  needsReassessment?: boolean;
  fingerprint?: string | null;
  createdAt: string;
}

export interface CaseEvent {
  id: string;
  incidentId: string;
  kind: 'report' | 'analysis' | 'action' | 'status_change' | 'assignment' | 'task' | 'note';
  text: string;
  imageUrl: string | null;
  fromStatus: CaseStatus | null;
  toStatus: CaseStatus | null;
  visibility?: EventVisibility;
  actorId?: string | null;
  actorRole?: string | null;
  taskId?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface CorrectiveAction {
  id: string;
  incidentId: string;
  title: string;
  assigneeId: string | null;
  assigneeName: string | null;
  dueDate: string | null;
  status: CorrectiveActionStatus;
  createdBy: string | null;
  revision: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CaseEvidence {
  id: string;
  incidentId: string;
  uploaderId: string | null;
  storageKey: string;
  originalName: string;
  mediaType: string;
  sizeBytes: number;
  verificationState: 'unverified' | 'reviewed';
  createdAt: string;
  signedUrl?: string | null;
}

export interface NotificationItem {
  id: string;
  incidentId: string;
  incidentTitle: string;
  kind: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface PriorityAssessment {
  tier: PriorityTier;
  label: string;
  reasons: string[];
  hasOverdueTask: boolean;
  needsVerification: boolean;
}

export interface OfficerQueueCounts {
  all: number;
  active: number;
  newCount?: number;
  needsAction: number;
  unassigned: number;
  overdue: number;
  monitoring: number;
  closed: number;
}

export interface StaffProfile {
  id: string;
  email: string;
  role: 'officer' | 'admin';
  displayName: string;
}

export interface ApiOk<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiErr {
  success: false;
  error: string;
  code?: string;
}

export type SourceType = 'official' | 'scientific' | 'technical' | 'journalism';

export interface ResearchSource {
  id: string; // e.g. "S1", "S2"
  title: string;
  url: string;
  publisher: string;
  domain: string;
  publishedAt: string | null;
  retrievedAt: string;
  relevantExcerpt: string;
  sourceType: SourceType;
  verificationStatus: string;
}

export interface SimilarIncidentCase {
  title: string;
  location: string;
  timePeriod: string;
  pollutant: string;
  conditions: string;
  authorityInvolved: string;
  documentedResponse: string;
  reportedOutcome: string;
  relevance: string;
  limitations: string;
  citationIds: string[];
}

export interface ActionPlanRecommendation {
  priority: 'High' | 'Medium' | 'Low';
  action: string;
  why: string;
  incidentEvidence: string;
  historicalOrGuidanceEvidence: string;
  citationIds: string[];
  suggestedRole: string;
  preconditionsAndLimitations: string;
  verificationStep: string;
}

export interface IncidentResearch {
  id: string;
  incidentId: string;
  summary: string;
  similarIncidents: SimilarIncidentCase[];
  recommendedActions: ActionPlanRecommendation[];
  sources: ResearchSource[];
  limitations: string[];
  fingerprint?: string | null;
  createdAt: string;
}
