// Creates the Supabase client from config.js, or returns null when the app
// has not been connected to a project yet (offline / local-only mode).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js";

let client = null;
export function getClient() {
  if (client) return client;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  if (!window.supabase || !window.supabase.createClient) return null;
  client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}
export const isConfigured = () => !!(SUPABASE_URL && SUPABASE_ANON_KEY);
