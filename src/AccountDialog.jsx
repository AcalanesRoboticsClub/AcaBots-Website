import { useEffect, useRef, useState } from "react";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { getAccountClient } from "./accountClient.js";

function signInMessage(error) {
  if (error.code === "email_not_confirmed") {
    return "Confirm your email address before logging in.";
  }
  if (error.status === 429) return "Too many attempts. Wait a moment and try again.";
  if (error.code === "invalid_credentials") {
    return "That email and password did not match. Try again.";
  }
  return "We couldn’t log you in right now. Try again.";
}

export function AccountDialog({ onClose, onAccountChange }) {
  const dialog = useRef(null);
  const [client, setClient] = useState(null);
  const [token, setToken] = useState(undefined);
  const [verified, setVerified] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
  }, []);

  useEffect(() => {
    let disposed = false;
    let subscription;

    async function connect() {
      try {
        const accountClient = await getAccountClient();
        if (disposed) return;
        if (!accountClient) throw new Error("Missing account configuration");
        setClient(accountClient);
        subscription = accountClient.auth.onAuthStateChange((_event, session) => {
          setToken(session?.access_token ?? null);
        }).data.subscription;
      } catch {
        if (!disposed) {
          setToken(null);
          setError("Login is temporarily unavailable. Try again later.");
        }
      }
    }

    void connect();
    return () => {
      disposed = true;
      subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (token === undefined) return;
    if (!token) {
      onAccountChange(false);
      return;
    }

    let disposed = false;

    async function verify() {
      let email = null;
      try {
        const { data, error: verificationError } = await client.auth.getUser(token);
        if (!verificationError && !data.user?.is_anonymous) {
          email = data.user?.email ?? null;
        }
      } catch {
        // The form remains available if the saved session cannot be verified.
      }
      if (!disposed) {
        setVerified({ token, email });
        onAccountChange(Boolean(email));
        if (!email) setError("We couldn’t verify your session. Log in again.");
      }
    }

    void verify();
    return () => {
      disposed = true;
    };
  }, [client, token, onAccountChange]);

  const loading = token === undefined || (Boolean(token) && verified?.token !== token);
  const email = token && verified?.token === token ? verified.email : null;

  async function signIn(event) {
    event.preventDefault();
    if (pending || loading || !client) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const credentials = {
      email: values.get("email").trim(),
      password: values.get("password"),
    };
    form.elements.password.value = "";
    setError("");
    setPending(true);
    try {
      const { error: authError } = await client.auth.signInWithPassword(credentials);
      if (authError) setError(signInMessage(authError));
    } catch {
      setError("We couldn’t log you in right now. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function signOut() {
    if (pending || !client) return;
    setError("");
    setPending(true);
    try {
      const { error: authError } = await client.auth.signOut({ scope: "local" });
      if (authError) setError("We couldn’t log you out. Try again.");
    } catch {
      setError("We couldn’t log you out. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog className="account-dialog" ref={dialog} onClose={onClose} aria-labelledby="account-heading">
      <button
        className="account-close"
        type="button"
        aria-label="Close account"
        onClick={() => dialog.current.close()}
      >
        <XIcon size={24} aria-hidden="true" />
      </button>
      <h2 id="account-heading">{email ? "Your account" : "Log in to AcaBots"}</h2>
      {loading ? <p role="status">Checking your session…</p> : null}
      {!loading && email ? (
        <div className="account-form">
          <p>Signed in as <strong className="account-email">{email}</strong></p>
          <button className="button button-blue" type="button" onClick={signOut} disabled={pending}>
            {pending ? "Logging out…" : "Log out"}
          </button>
        </div>
      ) : null}
      {!loading && !email && client ? (
        <form className="account-form" onSubmit={signIn}>
          <label>
            Email
            <input type="email" name="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input type="password" name="password" autoComplete="current-password" required />
          </label>
          <button className="button button-blue" type="submit" disabled={pending}>
            {pending ? "Logging in…" : "Log in"}
          </button>
        </form>
      ) : null}
      {error ? <p className="account-error" role="alert">{error}</p> : null}
    </dialog>
  );
}
