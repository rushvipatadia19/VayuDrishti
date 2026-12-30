import { NextRequest } from 'next/server';
import { z } from 'zod';
import { ok, fail } from '@/lib/response';
import { getAuthenticatedUser } from '@/lib/auth';
import { listDepartments, upsertDepartment } from '@/lib/vd';

export const dynamic = 'force-dynamic';

const DepartmentSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  jurisdiction: z.string().trim().min(2).max(160),
  categories: z.array(z.enum(['air', 'water', 'waste', 'noise'])).min(1).max(4),
  areaCodes: z.array(z.string().trim().min(1).max(20)).max(40).default([]),
  responseMinutes: z.number().int().min(1).max(43200).nullable().optional(),
  enabled: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (user.role === 'admin') return ok(await listDepartments(true));
  if (user.role === 'resident' || user.role === 'officer') return ok(await listDepartments(false));
  return fail('Forbidden', 403, 'FORBIDDEN');
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (user.role !== 'admin') return fail('Admin role required.', 403, 'FORBIDDEN');
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }
  const parsed = DepartmentSchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid department.', 400, 'VALIDATION');
  const res = await upsertDepartment(parsed.data, parsed.data.id);
  if (res.error) return fail(res.error, res.code === 'CONFLICT' ? 409 : res.code === 'SCHEMA_MISSING' ? 503 : 500, res.code);
  return ok(res.department, parsed.data.id ? 'Department updated' : 'Department created', parsed.data.id ? 200 : 201);
}
