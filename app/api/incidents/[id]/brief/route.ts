import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { getIncident, listCaseMeasurements, listCaseEvidence } from '@/lib/db';
import { getAssessment, saveAssessment, supportCounts, listInspections, listResolutions, listBulletins } from '@/lib/vd';
import { getStandardsForCategory } from '@/lib/standards';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const maxDuration = 45;

/**
 * POST /api/incidents/[id]/brief
 * Builds a typed evidence bundle, fingerprints sanitized inputs, returns a deterministic
 * factual view (always available) and an optional model-assisted narrative stored in vd_assessments.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (!isOfficerOrAdmin(user.role)) return fail('Officer or admin required.', 403, 'FORBIDDEN');
  const { id } = await params;
  if (user.isDemoSession) return fail('Case briefs require live records.', 403, 'DEMO_UNSUPPORTED');

  const loaded = await getIncident(id).catch(() => null);
  if (!loaded) return fail('Case not found.', 404, 'NOT_FOUND');
  const inc = loaded.incident;
  const [measurements, evidenceRes, inspections, resolutions, support, bulletins] = await Promise.all([
    listCaseMeasurements(id),
    listCaseEvidence(id),
    listInspections(id),
    listResolutions(id),
    supportCounts([id]),
    listBulletins(5),
  ]);

  const standards = getStandardsForCategory(inc.category);
  const tasksOpen = loaded.events.filter((e) => e.kind === 'task').length;
  const bundle = {
    caseId: inc.id,
    title: inc.title.slice(0, 120),
    category: inc.category,
    status: inc.status,
    pollutant: inc.pollutant,
    reportedValue: inc.reportedValue,
    averagingPeriod: inc.averagingPeriod ?? null,
    createdAt: inc.createdAt,
    corroborationCount: support.get(id) ?? 0,
    analysisSummary: loaded.analysis
      ? {
          isAnomaly: loaded.analysis.isAnomaly,
          zScore: loaded.analysis.zScore,
          dataQuality: loaded.analysis.dataQuality,
          comparisonStatus: loaded.analysis.threshold.comparisonStatus,
          limit: loaded.analysis.threshold.limit,
          unit: loaded.analysis.threshold.unit,
        }
      : null,
    measurements: measurements.map((m) => ({ metric: m.metric, value: m.value, unit: m.unit, observedAt: m.observedAt, verificationState: m.verificationState })),
    inspectionsCount: inspections.length,
    evidenceCount: evidenceRes.items.length,
    resolutionHistory: resolutions.map((r) => ({ outcome: r.outcome, submittedAt: r.submittedAt, summary: r.summary.slice(0, 160) })),
    applicableStandards: standards.map((s) => ({ code: s.code, name: s.name, clause: s.clause, limit: s.limit, unit: s.unit, applicability: s.applicabilityNote, sourceUrl: s.sourceUrl })),
    recentBulletins: bulletins.slice(0, 3).map((b) => ({ title: b.title, publishedAt: b.publishedAt, sourceUrl: b.sourceUrl })),
    taskEvents: tasksOpen,
  };

  const fingerprint = createHash('sha256').update(JSON.stringify(bundle)).digest('hex').slice(0, 32);
  const cached = await getAssessment(id, 'brief', fingerprint);
  if (cached) return ok({ ...(cached.result as Record<string, unknown>), fingerprint, cached: true });

  const missing: string[] = [];
  if (measurements.length === 0) missing.push('No verified field measurements recorded.');
  if (!bundle.analysisSummary) missing.push('No screening analysis recorded yet.');
  if (!['closed', 'action_taken'].includes(inc.status)) missing.push('No corrective action recorded yet.');

  const contradictions: string[] = [];
  if (inc.category === 'air' && inc.reportedValue !== null && inc.averagingPeriod && inc.averagingPeriod !== '24h' && loaded.analysis?.threshold.limit) {
    contradictions.push('Reported air value is not a 24-hour average; do not compare it as a statutory 24h breach.');
  }

  const suggestions = [
    inc.status === 'open' ? 'Assign an officer and start triage.' : null,
    measurements.length === 0 ? 'Schedule a field inspection to capture verified measurements.' : null,
    inc.status === 'action_taken' ? 'Confirm corrective tasks are complete before submitting after-photo proof.' : null,
  ].filter(Boolean) as string[];

  const deterministic = {
    bundle,
    fingerprint,
    missingObservations: missing,
    contradictions,
    suggestions,
    sources: [
      { id: inc.id, type: 'case', title: `Case ${inc.id}` },
      ...standards.map((s) => ({ id: s.id, type: 'standard', title: `${s.name} — ${s.clause}`, url: s.sourceUrl })),
    ],
    method: 'deterministic',
  };

  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (!openRouterKey) {
    await saveAssessment({ incidentId: id, kind: 'brief', inputRef: fingerprint, method: 'deterministic', result: { ...deterministic, narrative: null, modelAvailable: false }, sources: deterministic.sources });
    return ok({ ...deterministic, narrative: null, modelAvailable: false, cached: false });
  }

  let narrative: string | null = null;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${openRouterKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': 'https://github.com/rushvipatadia19/VayuDrishti', 'X-Title': 'VayuDrishti Case Brief' },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || 'openrouter/free',
        messages: [
          { role: 'system', content: 'Summarize the officer case brief using ONLY the supplied JSON bundle. Cite exact numbers and record IDs. Do not invent standards, causes or compliance decisions. Note missing data and uncertainties.' },
          { role: 'user', content: JSON.stringify(bundle) },
        ],
        max_tokens: 700,
        temperature: 0.2,
        signal: AbortSignal.timeout(25_000),
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const text = json.choices?.[0]?.message?.content?.trim() || '';
      // Verify numerical claims: any number in the narrative must exist in the sanitized bundle JSON.
      const allowedText = JSON.stringify(bundle);
      const numbers = text.match(/\b\d+(?:\.\d+)?\b/g) || [];
      const unverified = numbers.filter((n) => !allowedText.includes(n));
      if (text && unverified.length === 0) narrative = text;
      else if (text) logger.warn('Case brief narrative suppressed due to unverified numeric claims', { count: unverified.length });
    }
  } catch (err) {
    logger.warn('Case brief provider error', { error: (err as Error).name });
  }

  const result = { ...deterministic, narrative, modelAvailable: true };
  await saveAssessment({ incidentId: id, kind: 'brief', inputRef: fingerprint, method: narrative ? 'provider' : 'deterministic', result, sources: deterministic.sources });
  return ok({ ...result, cached: false });
}
