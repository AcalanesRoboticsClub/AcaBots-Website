const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const accountAvailable =
  Boolean(url?.startsWith("https://")) &&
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
