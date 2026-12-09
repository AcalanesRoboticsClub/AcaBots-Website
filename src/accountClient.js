const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const localDevelopmentUrl = import.meta.env.DEV && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url ?? "");

export const accountAvailable =
  (Boolean(url?.startsWith("https://")) || localDevelopmentUrl) &&
  Boolean(publishableKey?.startsWith("sb_publishable_"));

let client;

export async function getAccountClient() {
  if (!accountAvailable) return null;
  if (client) return client;

  const { createClient } = await import("@supabase/supabase-js");
  client ??= createClient(url, publishableKey, {
    auth: {
      storageKey: "acabots-auth",
      detectSessionInUrl: false,
    },
  });
  return client;
}
