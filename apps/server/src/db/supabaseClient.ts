import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createAdminClient, createContextClient, resolveEnv } from "@supabase/server/core";
import type { SupabaseClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ENV_PATH = path.resolve(__dirname, "../../.env");

// Load apps/server/.env cleanly regardless of current working directory
dotenv.config({ path: SERVER_ENV_PATH });
dotenv.config();

let cachedAdminClient: SupabaseClient | null = null;
let cachedPublicClient: SupabaseClient | null = null;
let loggedConfigWarning = false;

function hasValidSecretKey(): boolean {
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!key || key.includes("<YOUR_") || key.length < 16) return false;
  return true;
}

export function isSupabaseReady(): boolean {
  const url = (process.env.SUPABASE_URL || "").trim();
  if (!url || !url.startsWith("http")) return false;
  if (!hasValidSecretKey()) {
    if (!loggedConfigWarning) {
      loggedConfigWarning = true;
      console.warn(
        "[Supabase] SUPABASE_SECRET_KEY is not configured yet in apps/server/.env — running with in-memory fallback until secret key is set.",
      );
    }
    return false;
  }
  return true;
}

export function getSupabaseEnvStatus() {
  const { data: env } = resolveEnv();
  return {
    urlConfigured: Boolean(process.env.SUPABASE_URL?.trim()),
    publishableConfigured: Boolean(process.env.SUPABASE_PUBLISHABLE_KEY?.trim()),
    secretConfigured: hasValidSecretKey(),
    jwksConfigured: Boolean(process.env.SUPABASE_JWKS_URL?.trim()),
    ready: isSupabaseReady() && Boolean(env),
  };
}

/**
 * Reusable server-side Supabase admin client (bypasses RLS via SUPABASE_SECRET_KEY).
 * Never expose this client or key to apps/client.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseReady()) return null;
  if (cachedAdminClient) return cachedAdminClient;

  // Support legacy SUPABASE_SERVICE_ROLE_KEY seamlessly if provided instead of SUPABASE_SECRET_KEY
  if (!process.env.SUPABASE_SECRET_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_SECRET_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  }

  try {
    cachedAdminClient = createAdminClient();
    return cachedAdminClient;
  } catch (err) {
    console.warn("[Supabase] Failed to initialize @supabase/server admin client:", (err as Error).message);
    return null;
  }
}

/**
 * Reusable RLS-scoped Supabase client using SUPABASE_PUBLISHABLE_KEY.
 */
export function getSupabasePublicClient(userToken?: string): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || "").trim();
  const pubKey = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url || !pubKey) return null;
  if (userToken) {
    try {
      return createContextClient({ auth: { token: userToken } });
    } catch {
      return null;
    }
  }
  if (cachedPublicClient) return cachedPublicClient;
  try {
    cachedPublicClient = createContextClient();
    return cachedPublicClient;
  } catch {
    return null;
  }
}
