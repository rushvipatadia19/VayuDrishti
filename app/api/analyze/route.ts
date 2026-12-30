import { createHash } from 'crypto';
import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, createAnalysis, getIncident, getReadings, getStation, listCaseMeasurements } from '@/lib/db';
import { runAnalysis } from '@/lib/analysis';
import { explain, ExplainFacts } from '@/lib/ai';
import { AnalyzeSchema } from '@/lib/schemas';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { getStandardForPollutant, getStandardsForCategory } from '@/lib/standards';
import { demoGetIncident, demoGetReadings, demoSaveAnalysis } from '@/lib/demo/store';
import type { Analysis } from '@/lib/types';

export async function POST(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) {
    return fail('Unauthorized: Please sign in with an officer account', 401, 'UNAUTHORIZED');
  }
  if (!isOfficerOrAdmin(user.role)) {
    return fail('Forbidden: Only pollution control officers can execute screening analysis', 403, 'FORBIDDEN');
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid input', 400, 'VALIDATION');
  }

  const parsed = AnalyzeSchema.safeParse(body);
  if (!parsed.success) {
    return fail('Invalid input', 400, 'VALIDATION');
  }

  try {
    const incidentData = user.isDemoSession
      ? demoGetIncident(parsed.data.incidentId)
      : await getIncident(parsed.data.incidentId);

    if (!incidentData) {
      return fail('Not found', 404, 'NOT_FOUND');
    }

    const { incident: rawIncident } = incidentData;
    const isAir = rawIncident.category === 'air';

    // Incorporate the latest resident/officer site measurement if newer or incident value is empty
    const measurements = user.isDemoSession
      ? (incidentData as { measurements?: { metric: string; value: number; observedAt?: string }[] }).measurements ?? []
      : await listCaseMeasurements(rawIncident.id);
    const latestAirMeas = isAir
      ? measurements.find((m) => (m.metric === 'PM2.5' || m.metric === 'PM10') && Number.isFinite(m.value))
      : undefined;
    const incident = latestAirMeas && (rawIncident.reportedValue == null || (latestAirMeas.observedAt && (!rawIncident.observedAt || latestAirMeas.observedAt >= rawIncident.observedAt)))
      ? {
          ...rawIncident,
          pollutant: latestAirMeas.metric as 'PM2.5' | 'PM10',
          reportedValue: latestAirMeas.value,
          observedAt: latestAirMeas.observedAt || rawIncident.observedAt,
        }
      : rawIncident;

    const readings =
      isAir && incident.stationId && incident.pollutant
        ? user.isDemoSession
          ? demoGetReadings(incident.stationId, incident.pollutant, 30)
          : await getReadings(incident.stationId, incident.pollutant, 30)
        : [];
    const station = !user.isDemoSession && incident.stationId ? await getStation(incident.stationId) : null;

    const standardObj =
      isAir && incident.pollutant
        ? getStandardForPollutant(incident.pollutant)
        : getStandardsForCategory(incident.category)[0];

    const mathResult = runAnalysis({
      incident,
      readings,
      standard: {
        id: standardObj.id,
        name: standardObj.name,
        clause: standardObj.clause,
        limit: standardObj.limit,
        unit: standardObj.unit,
        averagingPeriod: standardObj.averagingPeriod,
        excerpt: standardObj.excerpt,
        sourceUrl: standardObj.sourceUrl,
      },
    });

    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          v: '2.1',
          incidentId: incident.id,
          category: incident.category,
          pollutant: incident.pollutant,
          reportedValue: incident.reportedValue,
          averagingPeriod: incident.averagingPeriod,
          readingsCount: readings.length,
          lastReadingAt: readings.at(-1)?.measuredAt ?? null,
          standardId: standardObj.id,
          standardVersion: standardObj.version,
        })
      )
      .digest('hex')
      .slice(0, 24);

    let explanation = '';
    let nextStep = '';
    let cacheHit = false;
    let fallback = true;
    let extraUnknowns: string[] = [];

    if (!isAir || !incident.pollutant || mathResult.threshold.comparisonStatus === 'awaiting_field_verification') {
      explanation = `This ${incident.category} complaint is logged for field verification. Automated particulate (PM2.5/PM10) screening does not apply to ${incident.category} cases. Reference document: ${standardObj.name} (${standardObj.version}).`;
      nextStep = 'Assign a field officer to verify on-site conditions and document photographic or sampling evidence.';
    } else if (mathResult.threshold.comparisonStatus === 'insufficient_comparable_data' && mathResult.threshold.observed === null) {
      explanation = `No numeric reading or compatible baseline station data is attached to this air complaint. Screening cannot establish a concentration or threshold comparison until verified data is collected.`;
      nextStep = 'Conduct a field check or attach a comparable 24-hour averaged monitoring reading.';
    } else if (user.isDemoSession) {
      // Demo mode uses strictly deterministic explanations — zero paid external API calls
      explanation = `${mathResult.threshold.comparisonReason} Demonstration screening uses deterministic code rules without invoking external paid LLM services.`;
      nextStep = mathResult.isAnomaly
        ? 'Inspect the corridor source and verify portable monitor calibration before issuing any formal notice.'
        : 'Continue routine follow-up checks and confirm averaging-window comparability.';
    } else {
      const explainFacts: ExplainFacts = {
        pollutant: incident.pollutant,
        stationName: station?.name || incident.locationName,
        observed: mathResult.threshold.observed ?? 0,
        averagingPeriod: mathResult.threshold.averagingPeriod ?? 'not specified',
        limit: mathResult.threshold.limit ?? 0,
        standardName: standardObj.name,
        clause: standardObj.clause,
        standardExcerpt: standardObj.excerpt,
        exceeded: Boolean(mathResult.threshold.exceeded),
        ratio: mathResult.threshold.ratio ?? 0,
        zScore: mathResult.zScore ?? 0,
        dataQuality: mathResult.dataQuality === 'insufficient_data' ? 'missing' : mathResult.dataQuality,
        isAnomaly: mathResult.isAnomaly,
      };
      const aiRes = await explain(`analysis:v2:${fingerprint}`, explainFacts);
      explanation = `${mathResult.threshold.comparisonReason} ${aiRes.result.explanation}`.trim();
      nextStep = aiRes.result.nextStep;
      cacheHit = aiRes.cacheHit;
      fallback = aiRes.fallback;
      extraUnknowns = aiRes.result.unknowns;
    }

    const analysisInput: Omit<Analysis, 'id' | 'createdAt'> = {
      incidentId: incident.id,
      isAnomaly: mathResult.isAnomaly,
      zScore: mathResult.zScore,
      forecast: mathResult.forecast,
      forecastKind: mathResult.forecastKind,
      forecastReason: mathResult.forecastReason,
      threshold: mathResult.threshold,
      standardRef: {
        id: standardObj.id,
        name: standardObj.name,
        clause: standardObj.clause,
        excerpt: standardObj.excerpt,
        version: standardObj.version,
        sourceUrl: standardObj.sourceUrl,
        bindingType: standardObj.bindingType,
      },
      currentAqi: mathResult.currentAqi,
      aqiBucket: mathResult.aqiBucket,
      dataQuality: mathResult.dataQuality,
      unknowns: [...mathResult.unknowns, ...extraUnknowns],
      explanation,
      nextStep,
      cacheHit,
      fallback,
      fingerprint,
    };

    if (user.isDemoSession) {
      const savedDemo = demoSaveAnalysis({
        ...analysisInput,
        id: `demo-an-${Date.now()}`,
        createdAt: new Date().toISOString(),
      });
      return ok(savedDemo);
    }

    const savedAnalysis = await createAnalysis(incident.id, analysisInput, {
      id: user.id,
      role: user.role,
    });
    return ok(savedAnalysis);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    return fail('Analysis execution failed.', 500, 'INTERNAL');
  }
}
