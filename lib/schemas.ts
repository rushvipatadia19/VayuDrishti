import { z } from 'zod';

export const IncidentCategorySchema = z.enum(['air', 'waste', 'noise', 'water']);
export const CaseStatusSchema = z.enum(['open', 'under_review', 'action_taken', 'closed']);
export const PollutantSchema = z.enum(['PM2.5', 'PM10']);

export const CreateIncidentSchema = z
  .object({
    category: IncidentCategorySchema.default('air'),
    title: z.string().trim().min(3, 'Please provide a brief headline (at least 3 characters).').max(140),
    description: z.string().trim().max(2000).optional(),
    observationTypes: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
    observedAt: z.string().datetime({ offset: true }).nullable().optional(),
    // Pollutant & station are OPTIONAL so citizens never have to guess PM2.5 or stn-01
    pollutant: PollutantSchema.nullable().optional(),
    reportedValue: z.number().finite().min(0).max(5000).nullable().optional(),
    measurementUnit: z.string().trim().max(30).nullable().optional(),
    measurementMetric: z.string().trim().max(60).nullable().optional(),
    measurementSource: z.string().trim().max(80).nullable().optional(),
    averagingPeriod: z.string().trim().max(40).nullable().optional(),
    measurementContext: z.string().trim().max(200).nullable().optional(),
    stationId: z.string().trim().min(1).nullable().optional(),
    locationName: z.string().trim().min(2, 'Please provide a location name.').max(160),
    lat: z.number().finite().min(-90).max(90).nullable().optional(),
    lng: z.number().finite().min(-180).max(180).nullable().optional(),
    imageUrl: z
      .string()
      .url()
      .refine((v) => v.startsWith('https://') || v.startsWith('http://'), {
        message: 'Image URL must use http(s).',
      })
      .nullable()
      .optional(),
    evidenceIds: z.array(z.string().trim().min(1).max(100)).max(6).optional(),
    submissionId: z.string().trim().min(8).max(80).optional(),
  })
  .superRefine((val, ctx) => {
    // Non-air categories must not attach PM2.5 / PM10 pollutant enum values
    if (val.category !== 'air' && val.pollutant) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pollutant'],
        message: 'PM2.5/PM10 pollutant codes apply only to air reports.',
      });
    }
    if (val.category === 'air' && val.reportedValue !== null && val.reportedValue !== undefined && !val.pollutant) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pollutant'],
        message: 'Select whether the measured air value is PM2.5 or PM10.',
      });
    }
  });

export const AnalyzeSchema = z.object({
  incidentId: z.string().trim().min(1),
});

export const ResearchIncidentSchema = z.object({
  forceRefresh: z.boolean().optional().default(false),
});

export const AddEventSchema = z.object({
  kind: z.enum(['action', 'note']).default('action'),
  text: z.string().trim().min(1).max(1000),
  visibility: z.enum(['resident', 'internal']).default('resident'),
  imageUrl: z.string().url().nullable().optional(),
});

export const PatchIncidentSchema = z.object({
  status: CaseStatusSchema.optional(),
  expectedStatus: CaseStatusSchema.optional(),
  expectedVersion: z.number().int().positive(),
  reason: z.string().trim().max(400).optional(),
  assignedOfficerId: z.string().uuid().nullable().optional(),
  isUrgent: z.boolean().optional(),
  urgentReason: z.string().trim().max(240).nullable().optional(),
  monitoringRequired: z.boolean().optional(),
});

export const CreateCorrectiveActionSchema = z.object({
  title: z.string().trim().min(2).max(200),
  assigneeId: z.string().uuid().nullable().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be YYYY-MM-DD.').nullable().optional(),
});

export const UpdateCorrectiveActionSchema = z.object({
  status: z.enum(['pending', 'in_progress', 'completed']).optional(),
  title: z.string().trim().min(2).max(200).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  expectedRevision: z.number().int().positive().optional(),
});

export const ReadingsQuerySchema = z.object({
  pollutant: z.enum(['PM2.5', 'PM10']).default('PM2.5'),
  days: z.coerce.number().int().min(1).max(90).default(30),
});

export const OfficerQueueQuerySchema = z.object({
  tab: z.enum(['all', 'new', 'active', 'needs_action', 'overdue', 'monitoring', 'closed']).default('all'),
  category: z.enum(['all', 'air', 'waste', 'noise', 'water']).default('all'),
  assigned: z.enum(['all', 'me', 'unassigned']).default('all'),
  stationId: z.string().trim().max(120).optional(),
  sort: z.enum(['priority', 'newest']).default('priority'),
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
