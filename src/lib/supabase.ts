import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { demoInvokeManageUsers, demoSupabaseClient } from './demoClient';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseAnonKey.includes('your-supabase-anon-key')
);

const realClient = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export const supabase = (realClient ?? demoSupabaseClient) as unknown as SupabaseClient;

export interface ApiErrorShape {
  code: string;
  message: string;
}

/**
 * Call the privileged `manage-users` Edge Function (or local preview handler when unconfigured).
 */
export async function invokeManageUsers<T>(
  body: Record<string, unknown>
): Promise<{ data: T | null; error: ApiErrorShape | null }> {
  if (!isSupabaseConfigured || !realClient) {
    return demoInvokeManageUsers<T>(body);
  }

  const { data, error } = await realClient.functions.invoke('manage-users', {
    body,
  });

  if (error) {
    let message = error.message || 'Request failed';
    let code = 'FUNCTION_ERROR';
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const parsed = (await ctx.json()) as { error?: ApiErrorShape };
        if (parsed?.error?.message) {
          message = parsed.error.message;
          code = parsed.error.code || code;
        }
      } catch {
        // Ignore parse failure and fall back to error.message
      }
    }
    return { data: null, error: { code, message } };
  }

  if (data && typeof data === 'object' && 'error' in data) {
    const err = (data as { error: ApiErrorShape }).error;
    return { data: null, error: err };
  }

  return { data: data as T, error: null };
}

export function isNetworkError(err: unknown): boolean {
  if (!navigator.onLine) return true;
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err ?? '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('err_internet_disconnected')
  );
}
