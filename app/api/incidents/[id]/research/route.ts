import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, getIncident, getLatestResearch, saveIncidentResearch } from '@/lib/db';
import { logger } from '@/lib/logger';
import { performIncidentResearch } from '@/lib/research';
import { ResearchIncidentSchema } from '@/lib/schemas';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import {
  demoBuildAndSaveSampleResearch,
  demoGetIncident,
  demoGetLatestResearch,
} from '@/lib/demo/store';

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/incidents/[id]/research
 * Retrieves the latest cached research for an incident
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getDemoOrAuthUser(req);
  if (!user) {
    return fail('Unauthorized: Please sign in with an officer account', 401, 'UNAUTHORIZED');
  }
  if (!isOfficerOrAdmin(user.role)) {
    return fail('Forbidden: Case research records are restricted to officers', 403, 'FORBIDDEN');
  }

  const { id } = await context.params;
  if (!id) {
    return fail('Incident ID required', 400, 'VALIDATION');
  }

  if (user.isDemoSession) {
    const demoInc = demoGetIncident(id);
    if (!demoInc) {
      return fail('Incident not found', 404, 'NOT_FOUND');
    }
    const existing = demoGetLatestResearch(id);
    if (!existing) {
      return fail('No research records found for this incident', 404, 'NOT_FOUND');
    }
    return ok(existing);
  }

  try {
    const incidentData = await getIncident(id);
    if (!incidentData) {
      return fail('Incident not found', 404, 'NOT_FOUND');
    }

    const latestResearch = await getLatestResearch(id);
    if (!latestResearch) {
      return fail('No research records found for this incident', 404, 'NOT_FOUND');
    }

    return ok(latestResearch);
  } catch (err) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    logger.error('Failed to load incident research', {
      incidentId: id,
      error: err instanceof Error ? err.message : String(err),
    });
    return fail('Failed to load research records.', 500, 'INTERNAL');
  }
}

/**
 * POST /api/incidents/[id]/research
 * Triggers web research via Tavily and grounded synthesis via OpenRouter
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!id) {
    return fail('Incident ID required', 400, 'VALIDATION');
  }

  // Authorization check: Officer or Admin required
  const user = await getDemoOrAuthUser(req);
  if (!user) {
    return fail('Unauthorized: Please sign in with an officer account', 401, 'UNAUTHORIZED');
  }
  if (!isOfficerOrAdmin(user.role)) {
    return fail('Forbidden: Only pollution control officers can execute case web research', 403, 'FORBIDDEN');
  }

  let body: unknown = {};
  try {
    const text = await req.text();
    if (text) {
      body = JSON.parse(text);
    }
  } catch {
    body = {};
  }

  const parsed = ResearchIncidentSchema.safeParse(body);
  const forceRefresh = parsed.success ? parsed.data.forceRefresh : false;

  if (user.isDemoSession) {
    const demoInc = demoGetIncident(id);
    if (!demoInc) {
      return fail('Incident not found', 404, 'NOT_FOUND');
    }
    const { incident } = demoInc;
    const fingerprint = `demo:${incident.category}:${incident.pollutant ?? 'none'}:${incident.locationName}:${incident.reportedValue ?? 'none'}:${incident.status}`;
    if (!forceRefresh) {
      const existing = demoGetLatestResearch(id);
      if (existing && existing.fingerprint === fingerprint) {
        return ok(existing, 'Retrieved cached sample demo research');
      }
    }
    const saved = demoBuildAndSaveSampleResearch(incident, fingerprint);
    return ok(saved, 'Sample demo research generated (no external API credits used)');
  }

  try {
    const incidentData = await getIncident(id);
    if (!incidentData) {
      return fail('Incident not found', 404, 'NOT_FOUND');
    }

    const { incident, analysis } = incidentData;
    const fingerprint = `v2:${incident.category}:${incident.pollutant ?? 'none'}:${incident.locationName}:${incident.reportedValue ?? 'none'}:${incident.status}`;

    // Reuse cached research only if fingerprint matches current case state
    if (!forceRefresh) {
      const existingResearch = await getLatestResearch(id);
      if (existingResearch && existingResearch.fingerprint === fingerprint) {
        return ok(existingResearch, 'Retrieved cached incident research');
      }
    }

    const researchResult = await performIncidentResearch(incident, analysis);
    const saved = await saveIncidentResearch(id, {
      ...researchResult,
      fingerprint,
    });

    return ok(saved, 'Research completed successfully');
  } catch (err: unknown) {
    if (err instanceof DbError) {
      return fail(err.message, err.status, err.code);
    }
    const error = err as Error;
    if (error?.name === 'UNCONFIGURED_TAVILY' || error?.message?.includes('TAVILY_API_KEY')) {
      return fail(
        'TAVILY_API_KEY is not configured on the server. Please set TAVILY_API_KEY in .env.local to enable live web research.',
        503,
        'PROVIDER_UNCONFIGURED'
      );
    }
    if (error?.name === 'TAVILY_REJECTED') {
      return fail(error.message, 502, 'PROVIDER_ERROR');
    }

    logger.error('Incident web research failed', {
      incidentId: id,
      error: error?.message || String(err),
    });
    return fail('Failed to complete incident web research.', 500, 'RESEARCH_ERROR');
  }
}
