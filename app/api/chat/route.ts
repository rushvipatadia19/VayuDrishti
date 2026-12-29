import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { getIncident } from '@/lib/db';
import { demoGetIncident } from '@/lib/demo/store';
import { logger } from '@/lib/logger';

export const maxDuration = 60;

// In-memory per-instance rate limiter (not distributed across serverless instances)
const CHAT_RATE_LIMIT = 20;
const CHAT_RATE_WINDOW_MS = 60_000;
const MAX_RATE_ENTRIES = 1000;
const chatRateMap = new Map<string, number[]>();

function isRateLimited(key: string): boolean {
  const now = Date.now();
  if (chatRateMap.size >= MAX_RATE_ENTRIES) {
    for (const [k, timestamps] of chatRateMap) {
      if (timestamps.every((t) => now - t >= CHAT_RATE_WINDOW_MS)) {
        chatRateMap.delete(k);
      }
    }
    if (chatRateMap.size >= MAX_RATE_ENTRIES) {
      const oldest = chatRateMap.keys().next().value;
      if (oldest) chatRateMap.delete(oldest);
    }
  }
  const recent = (chatRateMap.get(key) ?? []).filter((t) => now - t < CHAT_RATE_WINDOW_MS);
  if (recent.length >= CHAT_RATE_LIMIT) {
    chatRateMap.set(key, recent);
    return true;
  }
  recent.push(now);
  chatRateMap.set(key, recent);
  return false;
}

const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(2000),
});

const ChatRequestSchema = z.object({
  messages: z.array(ChatMessageSchema).min(1).max(10),
  caseContext: z
    .object({
      incidentId: z.string().optional(),
      title: z.string().optional(),
      pollutant: z.string().optional(),
      reportedValue: z.number().nullable().optional(),
      stationName: z.string().optional(),
      status: z.string().optional(),
      isAnomaly: z.boolean().optional(),
      standardName: z.string().optional(),
      standardLimit: z.number().optional(),
      exceeded: z.boolean().optional(),
      explanation: z.string().optional(),
    })
    .optional(),
});

const SYSTEM_PROMPT = `You are Vayu Assistant (वायुदृष्टि सहायक), an environmental intelligence and compliance guidance assistant for India.
You provide neutral, factual, plain-language explanations about air quality, CPCB NAAQS standards, PM2.5 and PM10 health impacts, and the incident compliance workflow.

CRITICAL RULES:
1. Always clarify that screening analysis is AI-assisted decision support, NOT a formal legal or regulatory determination.
2. The current monitoring data in VayuDrishti is historical ambient air quality data (2015–2020), not live real-time sensor streams.
3. CPCB 24-hour standards: PM2.5 limit is 60 µg/m³; PM10 limit is 100 µg/m³.
4. Do not accuse any entity or named factory of violations unless proven in official court or regulatory orders.
5. If context data is missing or unavailable, state that honestly without inventing numbers or forecasts.
6. Keep answers concise, factual, and helpful.`;

export async function POST(req: NextRequest) {
  const user = await getDemoOrAuthUser(req);
  if (!user) {
    return fail('Please sign in to use Vayu Assistant.', 401, 'UNAUTHORIZED');
  }
  const rateKey = `user:${user.id}`;
  if (isRateLimited(rateKey)) {
    return fail('Too many chat requests. Please wait a minute before trying again.', 429, 'RATE_LIMITED');
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON', 400, 'VALIDATION');
  }

  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return fail('Validation error in chat request', 400, 'VALIDATION');
  }

  const { messages, caseContext } = parsed.data;
  const userMsg = messages[messages.length - 1].content;

  // Load case context server-side after checking access (never paste arbitrary client prompt text)
  let verifiedContext: typeof caseContext | undefined;
  let contextSnippet = '';
  if (caseContext?.incidentId) {
    const targetId = caseContext.incidentId;
    const isStaff = isOfficerOrAdmin(user.role);
    const loaded = user.isDemoSession
      ? demoGetIncident(targetId)
      : await getIncident(targetId).catch(() => null);
    if (loaded && (isStaff || loaded.incident.reporterId === user.id)) {
      verifiedContext = {
        incidentId: loaded.incident.id,
        title: loaded.incident.title,
        pollutant: loaded.incident.pollutant ?? undefined,
        reportedValue: loaded.incident.reportedValue,
        status: loaded.incident.status,
        isAnomaly: loaded.analysis?.isAnomaly,
        standardLimit: loaded.analysis?.threshold?.limit ?? undefined,
        exceeded: loaded.analysis?.threshold?.exceeded ?? undefined,
      };
      contextSnippet = `\n[Verified Case Context]: Case ID: ${loaded.incident.id}, Title: ${loaded.incident.title.slice(0, 120)}, Pollutant: ${loaded.incident.pollutant || 'N/A'}, Reported Value: ${loaded.incident.reportedValue ?? 'N/A'} µg/m³, Status: ${loaded.incident.status}, Limit: ${loaded.analysis?.threshold?.limit ?? 'N/A'} µg/m³, Exceeded: ${loaded.analysis?.threshold?.exceeded === undefined ? 'Unknown' : loaded.analysis.threshold.exceeded ? 'Yes' : 'No'}.`;
    }
  }

  // 1. Primary: OpenRouter API
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const openRouterModel = process.env.OPENROUTER_MODEL || 'openrouter/free';

  if (openRouterKey) {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://github.com/rushvipatadia19/VayuDrishti',
          'X-Title': 'VayuDrishti Environmental Assistant',
        },
        body: JSON.stringify({
          model: openRouterModel,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT + contextSnippet },
            ...messages.map((m) => ({ role: m.role, content: m.content })),
          ],
          max_tokens: 600,
          temperature: 0.3,
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (response.ok) {
        const json = await response.json();
        let reply = json.choices?.[0]?.message?.content;
        if (reply) {
          // Some reasoning models wrap thought traces; clean if necessary
          if (reply.includes('</think>')) {
            reply = reply.split('</think>')[1].trim();
          }
          return ok({ message: reply, fallback: false });
        }
        logger.warn('Chat provider returned empty content', { provider: 'openrouter', status: response.status });
      } else {
        const errText = (await response.text().catch(() => '')).slice(0, 240);
        logger.warn('Chat provider request failed', { provider: 'openrouter', status: response.status, body: errText });
      }
    } catch (err) {
      logger.warn('Chat provider request error', {
        provider: 'openrouter',
        error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
      });
    }
  }

  // 2. HF fallback (tried when OpenRouter is unconfigured or fails)
  const hfToken = process.env.HF_TOKEN;
  const hfModel = process.env.HF_MODEL || 'openai/gpt-oss-120b';

  if (hfToken) {
    try {
      const response = await fetch('https://router.huggingface.co/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: hfModel,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT + contextSnippet },
            ...messages.map((m) => ({ role: m.role, content: m.content })),
          ],
          max_tokens: 350,
          temperature: 0.3,
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (response.ok) {
        const json = await response.json();
        const reply = json.choices?.[0]?.message?.content;
        if (reply) {
          return ok({ message: reply, fallback: false });
        }
        logger.warn('Chat provider returned empty content', { provider: 'huggingface', status: response.status });
      } else {
        const errText = (await response.text().catch(() => '')).slice(0, 240);
        logger.warn('Chat provider request failed', { provider: 'huggingface', status: response.status, body: errText });
      }
    } catch (err) {
      logger.warn('Chat provider request error', {
        provider: 'huggingface',
        error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
      });
    }
  }

  // 3. Graceful rule-based environmental knowledge engine
  const fallbackReply = generateRuleBasedResponse(userMsg, verifiedContext);
  return ok({ message: fallbackReply, fallback: true });
}

function generateRuleBasedResponse(
  query: string,
  context?: {
    incidentId?: string;
    title?: string;
    pollutant?: string;
    reportedValue?: number | null;
    stationName?: string;
    status?: string;
    isAnomaly?: boolean;
    standardLimit?: number;
    exceeded?: boolean;
    explanation?: string;
  }
): string {
  const q = query.toLowerCase();

  if (q.includes('pm2.5') || q.includes('fine particulate')) {
    return 'PM2.5 refers to fine inhalable particles with diameters generally 2.5 micrometres and smaller. Under India’s National Ambient Air Quality Standards (CPCB NAAQS), the 24-hour average limit is 60 µg/m³, and the annual limit is 40 µg/m³. Because of their microscopic size, PM2.5 particles can penetrate deep into lungs and enter the bloodstream.';
  }

  if (q.includes('pm10') || q.includes('coarse particulate') || q.includes('dust')) {
    return 'PM10 refers to respirable particulate matter with diameters 10 micrometres and smaller, primarily originating from mechanical dust, construction activity, road wear, and biomass burning. CPCB NAAQS sets the 24-hour standard at 100 µg/m³ and the annual standard at 60 µg/m³.';
  }

  if (q.includes('standard') || q.includes('naaqs') || q.includes('cpcb') || q.includes('limit')) {
    return 'CPCB NAAQS (National Ambient Air Quality Standards) prescribes statutory ambient thresholds: PM2.5 (24-hour avg: 60 µg/m³), PM10 (24-hour avg: 100 µg/m³). Note that instantaneous peak readings differ from regulatory 24-hour rolling averages; sustained exceedance of these limits triggers Graded Response Action Plan (GRAP) actions.';
  }

  if (q.includes('flagged') || q.includes('why') || q.includes('anomaly')) {
    if (context && context.reportedValue !== undefined && context.reportedValue !== null) {
      const limit =
        context.standardLimit ??
        (context.pollutant === 'PM2.5' ? 60 : context.pollutant === 'PM10' ? 100 : null);
      const thresholdLabel =
        limit !== null ? `the applicable threshold (${limit} µg/m³)` : 'an applicable threshold';
      const exceededText =
        context.exceeded === true
          ? `exceeds ${thresholdLabel}`
          : context.exceeded === false
            ? `is within ${thresholdLabel}`
            : limit !== null
              ? `has an unavailable threshold comparison against ${thresholdLabel}`
              : 'has no applicable statutory threshold comparison available';
      const anomalyText =
        context.isAnomaly === true
          ? 'and represents a statistically significant z-score departure from the 30-day baseline.'
          : context.isAnomaly === false
            ? 'and does not show a statistically significant z-score anomaly.'
            : 'and anomaly status is currently unavailable.';
      return `For this case, the reported ${context.pollutant || 'pollutant'} level of ${context.reportedValue} µg/m³ ${exceededText} ${anomalyText}`;
    }
    return 'Incidents are flagged when reported values exceed CPCB NAAQS statutory limits or when a localized measurement diverges significantly (z-score > 2.0) from the station’s recent 30-day historical distribution.';
  }

  if (q.includes('workflow') || q.includes('what should happen') || q.includes('next step') || q.includes('process')) {
    return 'The VayuDrishti incident workflow follows four stages:\n1. Report: Resident or sensor logs location and photographic evidence.\n2. Review: Pollution Control Officer validates coordinates and runs statutory anomaly analysis.\n3. Action: Officer issues inspection orders or abatement notices.\n4. Close: Verifiable air quality recovery is documented in the case timeline.';
  }

  if (context && context.incidentId) {
    const exceedanceSummary =
      context.exceeded === true
        ? 'This exceeds the CPCB NAAQS 24-hour limit.'
        : context.exceeded === false
          ? 'This reading remains within the CPCB NAAQS 24-hour limit.'
          : 'Threshold exceedance status is currently unavailable.';
    return `Regarding Case ${context.incidentId} (${context.title || 'Incident'}): The reported value is ${context.reportedValue ?? 'N/A'} µg/m³ of ${context.pollutant || 'particulates'}. ${exceedanceSummary} Status is currently '${context.status || 'open'}'. Please refer to the statutory panel for detailed threshold comparisons.`;
  }

  return 'I am Vayu Assistant. You can ask me about CPCB air quality standards, PM2.5/PM10 health thresholds, how statutory anomaly detection works, or the step-by-step incident response workflow.';
}
