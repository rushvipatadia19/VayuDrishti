import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { validateEvidenceBytes } from '@/lib/evidence';
import { takeQuota } from '@/lib/vd';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const maxDuration = 45;

const ResultSchema = z.object({
  visibleIndicators: z.array(z.string().max(200)).max(12),
  proposedCategory: z.enum(['air', 'water', 'waste', 'noise']).nullable(),
  imageQuality: z.object({ ok: z.boolean(), issues: z.array(z.string().max(200)).max(8) }),
  uncertainObservations: z.array(z.string().max(300)).max(10),
  reasons: z.array(z.string().max(300)).max(8),
});

const PROMPT = `You assist residents with a photo of a possible environmental concern.
Return JSON only with keys: visibleIndicators (what is visibly present), proposedCategory (one of air, water, waste, noise or null), imageQuality {ok, issues}, uncertainObservations, reasons.
Rules: describe only what is visible. Never infer PM concentration, chemical identity, compliance status, or who is responsible. If the image is unclear, say so.`;

/**
 * POST /api/ai/image-assist
 * Optional opt-in photo assistance. Requires a configured vision-capable model (VISION_MODEL).
 * A missing model does not block reporting: returns unavailable=true.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Please sign in to use photo assistance.', 401, 'UNAUTHORIZED');
  const allowed = await takeQuota(`vision:${user.id}`, 10, 3600);
  if (!allowed) return fail('Photo assistance limit reached for this hour.', 429, 'RATE_LIMITED');

  const visionModel = process.env.VISION_MODEL;
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!visionModel || !apiKey) {
    return ok({ unavailable: true, reason: 'Photo assistance is not configured on this server (set VISION_MODEL and OPENROUTER_API_KEY).' });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail('Expected multipart/form-data with an image field.', 400, 'VALIDATION');
  }
  const file = form.get('file');
  if (!(file instanceof File)) return fail('Missing image file.', 400, 'VALIDATION');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    return fail('Photo assistance supports JPEG, PNG or WebP images only.', 400, 'VALIDATION');
  }
  const raw = new Uint8Array(await file.arrayBuffer());
  const validation = validateEvidenceBytes(raw, file.type, 5 * 1024 * 1024);
  if (!validation.ok) return fail(`${validation.error} (stage: ${validation.stage})`, 400, 'VALIDATION');

  const base64 = Buffer.from(validation.bytes).toString('base64');
  const dataUrl = `data:${validation.mediaType};base64,${base64}`;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://github.com/rushvipatadia19/VayuDrishti',
        'X-Title': 'VayuDrishti Photo Assistance',
      },
      body: JSON.stringify({
        model: visionModel,
        messages: [
          { role: 'system', content: PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Describe visible environmental indicators in this photo as JSON.' },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
        max_tokens: 600,
        temperature: 0.1,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(35_000),
    });
    if (!res.ok) {
      logger.warn('Vision provider failed', { status: res.status });
      return ok({ unavailable: true, reason: res.status === 429 ? 'Vision provider is rate limited.' : `Vision provider returned ${res.status}.` });
    }
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = json.choices?.[0]?.message?.content ?? '';
    let parsed: unknown;
    try {
      parsed = JSON.parse(content.replace(/```json|```/g, '').trim());
    } catch {
      return ok({ unavailable: true, reason: 'Vision model returned an invalid response.' });
    }
    const validated = ResultSchema.safeParse(parsed);
    if (!validated.success) return ok({ unavailable: true, reason: 'Vision model returned an invalid response.' });
    return ok({ unavailable: false, model: visionModel, ...validated.data });
  } catch (err) {
    logger.warn('Vision provider error', { error: (err as Error).name });
    return ok({ unavailable: true, reason: 'Vision provider is unavailable right now.' });
  }
}
