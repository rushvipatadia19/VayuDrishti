import { NextRequest } from 'next/server';
import { ok, fail } from '@/lib/response';
import {
  DbError,
  createCorrectiveAction,
  listCorrectiveActions,
  updateCorrectiveAction,
} from '@/lib/db';
import { CreateCorrectiveActionSchema, UpdateCorrectiveActionSchema } from '@/lib/schemas';
import { getDemoOrAuthUser, isOfficerOrAdmin } from '@/lib/auth';
import { demoCreateTask, demoGetIncident, demoUpdateTask } from '@/lib/demo/store';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (!isOfficerOrAdmin(user.role)) return fail('Forbidden', 403, 'FORBIDDEN');

  const { id } = await params;
  if (user.isDemoSession) {
    const res = demoGetIncident(id);
    if (!res) return fail('Not found', 404, 'NOT_FOUND');
    return ok({ tasks: res.tasks, schemaReady: true });
  }

  try {
    const data = await listCorrectiveActions(id);
    return ok(data);
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to load corrective tasks.', 500, 'INTERNAL');
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (!isOfficerOrAdmin(user.role)) return fail('Forbidden', 403, 'FORBIDDEN');

  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }

  const parsed = CreateCorrectiveActionSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || 'Invalid input', 400, 'VALIDATION');
  }

  if (user.isDemoSession) {
    const res = demoCreateTask(id, parsed.data, user.id);
    if ('error' in res) return fail(res.error, res.status, 'CONFLICT');
    return ok(res, 'Created', 201);
  }

  try {
    const created = await createCorrectiveAction(id, parsed.data, {
      id: user.id,
      role: user.role,
    });
    return ok(created, 'Created', 201);
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to create task.', 500, 'INTERNAL');
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getDemoOrAuthUser(req);
  if (!user) return fail('Unauthorized', 401, 'UNAUTHORIZED');
  if (!isOfficerOrAdmin(user.role)) return fail('Forbidden', 403, 'FORBIDDEN');

  const { id: incidentId } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }

  const taskId =
    typeof (body as { taskId?: unknown })?.taskId === 'string'
      ? (body as { taskId: string }).taskId
      : '';
  if (!taskId) return fail('taskId is required.', 400, 'VALIDATION');

  const parsed = UpdateCorrectiveActionSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || 'Invalid input', 400, 'VALIDATION');
  }

  if (user.isDemoSession) {
    const parent = demoGetIncident(incidentId);
    if (!parent || !parent.tasks.some((t) => t.id === taskId)) {
      return fail('Task not found for this case.', 404, 'NOT_FOUND');
    }
    const res = demoUpdateTask(taskId, parsed.data, user.id);
    if ('error' in res) return fail(res.error, res.status, 'CONFLICT');
    return ok(res);
  }

  try {
    const parent = await listCorrectiveActions(incidentId);
    if (!parent.tasks.some((t) => t.id === taskId)) {
      return fail('Task not found for this case.', 404, 'NOT_FOUND');
    }
    const updated = await updateCorrectiveAction(taskId, parsed.data, {
      id: user.id,
      role: user.role,
    });
    return ok(updated);
  } catch (err) {
    if (err instanceof DbError) return fail(err.message, err.status, err.code);
    return fail('Failed to update task.', 500, 'INTERNAL');
  }
}
