const sessionKey = "acabots-google-signup";
const signupQuery = "acabots_google";

function randomValue() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function beginClubSignup({ clientId, redirectUri }) {
  const state = randomValue();
  const verifier = randomValue();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

  window.sessionStorage.setItem(sessionKey, JSON.stringify({ state, verifier, started: Date.now() }));
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

export function readClubSignup() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(signupQuery)) return null;
  window.history.replaceState(null, "", url.pathname);

  try {
    const attempt = JSON.parse(window.sessionStorage.getItem(sessionKey));
    window.sessionStorage.removeItem(sessionKey);
    const code = url.searchParams.get("code");
    if (code && attempt?.state && attempt.state === url.searchParams.get("state") &&
      Date.now() - attempt.started < 10 * 60 * 1000) {
      return { code, verifier: attempt.verifier };
    }
  } catch {
    // The user can start again if this browser did not preserve the signup attempt.
  }
  return { error: "Google couldn’t verify your email. Start club signup again." };
}
