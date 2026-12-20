import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import { DbError, getReadings, getStation } from '@/lib/db';
import { ReadingsQuerySchema } from '@/lib/schemas';
import { getDemoUserFromRequest } from '@/lib/demo/auth';
import { demoGetMultiDomainReadings, demoGetReadings } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const sp = req.nextUrl.searchParams;
  const metricParam = sp.get('metric');

  // Demo multi-domain readings (PM2.5, PM10, Turbidity, pH, Sound Level)
  if (getDemoUserFromRequest(req) || id.startsWith('demo-stn-')) {
    const days = Math.min(90, Math.max(1, Number(sp.get('days') ?? 30)));
    if (metricParam) {
      return ok(demoGetMultiDomainReadings(id, metricParam, days));
    }
    const pol = sp.get('pollutant') === 'PM10' ? 'PM10' : 'PM2.5';
    return ok(demoGetReadings(id, pol, days));
  }

  const parsed = ReadingsQuerySchema.safeParse({
    pollutant: sp.get('pollutant') ?? 'PM2.5',
    days: sp.get('days') ?? 30,
  });
  if (!parsed.success) {
    return fail('Invalid query parameters.', 400, 'VALIDATION');
  }

  const station = await getStation(id);
  if (!station) {
    return fail('Station not found.', 404, 'NOT_FOUND');
  }

  try {
    const readings = await getReadings(id, parsed.data.pollutant, parsed.data.days);
    return ok(readings);
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to load station readings.', 500, 'INTERNAL');
  }
}
