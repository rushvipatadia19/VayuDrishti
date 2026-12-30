import { z } from 'zod';

const ServerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DEMO_MODE: z.string().optional(),
  NEXT_PUBLIC_DEMO_MODE: z.string().optional(),
  NEXT_PUBLIC_ENABLE_DEMO_LOGIN: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional().or(z.literal('')),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_EVIDENCE_BUCKET: z.string().default('case-evidence'),
  NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: z.string().optional(),
  NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().default('openrouter/free'),
  HF_TOKEN: z.string().optional(),
  HF_MODEL: z.string().default('openai/gpt-oss-120b'),
  TAVILY_API_KEY: z.string().optional(),
  GEOAPIFY_API_KEY: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  VISION_MODEL: z.string().optional(),
  MAP_MIN_GROUP_SIZE: z.string().optional(),
  CHAT_MAX_TOKENS: z.string().optional(),
  CHAT_TIMEOUT_MS: z.string().optional(),
  DEMO_RESET_SECRET: z.string().optional(),
  DEMO_SUPABASE_URL: z.string().optional(),
  DEMO_SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = ServerEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid server environment configuration: ${parsed.error.message}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

/**
 * Demo mode is strictly disabled in production — even if Supabase credentials are absent.
 * In development/test, it requires explicit opt-in via DEMO_MODE=true.
 */
export function isDemoMode(): boolean {
  const env = getServerEnv();
  if (env.NODE_ENV === 'production') {
    return false;
  }
  return env.DEMO_MODE === 'true';
}
