import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { createInspection, listInspections, addInspectionMeasurement } from '@/lib/vd';
import { getIncident } from '@/lib/db';

export const dynamic = 'force-dynamic';

const InspectionSchema = z.object({
  observedAt: z.string().datetime({ offset: true }),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  accuracyM: z.number().min(0).max(100000).nullable().optional(),
  checklist: z.record(z.string(), z.union([z.boolean(), z.string().max(300)])).default({}),
  notes: z.string().trim().max(2000).nullable().optional(),
  followUpAt: z.string().datetime({ offset: true }).nullable().optional(),
  measurement: z
    .object({
      metric: z.string().trim().min(1).max(60),
      value: z.number().finite(),
      unit: z.string().trim().min(1).max(30),
      calibration: z.string().trim().max(160).nullable().optional(),
      samplingWindow: z.string().trim().max(80).nullable().optional(),
    })
    .nullable()
    .optional(),
});

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (!isOfficerOrAdmin(user.role)) return fail('Officer or admin required.', 403, 'FORBIDDEN');
  const { id } = await params;
  if (user.isDemoSession) return ok({ inspections: [], schemaReady: false });
  const inspections = await listInspections(id);
  return ok({ inspections, schemaReady: true });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (!isOfficerOrAdmin(user.role)) return fail('Officer or admin required.', 403, 'FORBIDDEN');
  if (user.isDemoSession) return fail('Field inspections require a verified live officer account.', 403, 'DEMO_UNSUPPORTED');

  const { id } = await params;
  const existing = await getIncident(id).catch(() => null);
  if (!existing) return fail('Case not found.', 404, 'NOT_FOUND');

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }
  const parsed = InspectionSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid inspection.', 400, 'VALIDATION');
  const d = parsed.data;

  const res = await createInspection({
    incidentId: id,
    officerId: user.id,
    observedAt: d.observedAt,
    lat: d.lat ?? null,
    lng: d.lng ?? null,
    accuracyM: d.accuracyM ?? null,
    checklist: d.checklist,
    notes: d.notes ?? null,
    followUpAt: d.followUpAt ?? null,
  });
  if (res.error) return fail(res.error, res.code === 'SCHEMA_MISSING' ? 503 : 500, res.code);
  const inspectionId = String((res.inspection as { id?: string })?.id || '');

  let measurementError: string | null = null;
  if (d.measurement && inspectionId) {
    const m = d.measurement;
    const mres = await addInspectionMeasurement({
      incidentId: id,
      inspectionId,
      metric: m.metric,
      value: m.value,
      unit: m.unit,
      observedAt: d.observedAt,
      source: [m.calibration ? `instrument: ${m.calibration}` : null, m.samplingWindow ? `window: ${m.samplingWindow}` : null].filter(Boolean).join('; ') || 'field inspection',
      averagingPeriod: m.samplingWindow ?? null,
      verificationState: 'field_verified',
    });
    if (mres.error) measurementError = mres.error;
  }

  return ok({ inspection: res.inspection, measurementError }, 'Inspection saved', 201);
}
