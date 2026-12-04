import { useEffect, useRef, useState } from "react";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { getAccountClient } from "./accountClient.js";
import { beginClubSignup } from "./clubSignup.js";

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

export function AccountDialog({ onClose, onAccountChange, signup }) {
  const dialog = useRef(null);
  const [client, setClient] = useState(null);
  const [token, setToken] = useState(undefined);
  const [verified, setVerified] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(signup?.error ?? "");
  const [registering, setRegistering] = useState(Boolean(signup?.code));
  const [notice, setNotice] = useState("");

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

  async function submitAccount(event) {
    event.preventDefault();
    if (pending || loading || !client) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const credentials = {
      email: values.get("email")?.trim(),
      password: values.get("password"),
    };
    form.elements.password.value = "";
    setError("");
    setNotice("");
    setPending(true);
    try {
      if (registering) {
        const { data, error: signupError } = await client.functions.invoke("acabots-meetings?action=signup", {
          body: {
            password: credentials.password,
            clubCode: values.get("code").trim(),
            googleCode: signup.code,
            verifier: signup.verifier,
          },
        });
        if (signupError) {
          const body = await signupError.context?.json();
          throw new Error(body?.message ?? "Couldn’t create your club account.");
        }
        setNotice(data.message);
        setRegistering(false);
        return;
      }
      const { error: authError } = await client.auth.signInWithPassword(credentials);
      if (authError) setError(signInMessage(authError));
    } catch (requestError) {
      setError(registering ? requestError.message : "We couldn’t log you in right now. Try again.");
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

  async function toggleRegistering() {
    setError("");
    setNotice("");
    if (registering) {
      setRegistering(false);
      return;
    }
    setPending(true);
    try {
      const { data, error: statusError } = await client.functions.invoke("acabots-meetings?action=signup", {
        method: "GET",
      });
      if (statusError) throw statusError;
      if (data.ready) await beginClubSignup(data);
      else setNotice("Club signup is waiting for Google setup.");
    } catch {
      setError("Club signup is temporarily unavailable. Try again later.");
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
      <h2 id="account-heading">{email ? "Your account" : registering ? "Create a club account" : "Log in to AcaBots"}</h2>
      {loading ? <p role="status">Checking your session…</p> : null}
      {!loading && email ? (
        <div className="account-form">
          <p>Signed in as <strong className="account-email">{email}</strong></p>
          <a className="button button-blue" href="#meetings" onClick={() => dialog.current.close()}>
            Club meetings
          </a>
          <button className="button button-blue" type="button" onClick={signOut} disabled={pending}>
            {pending ? "Logging out…" : "Log out"}
          </button>
        </div>
      ) : null}
      {!loading && !email && client ? (
        <form className="account-form" onSubmit={submitAccount}>
          {registering ? <p>Finish creating your account with the verified Google email and the club code.</p> : (
            <label>
              Email
              <input type="email" name="email" autoComplete="username" required />
            </label>
          )}
          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete={registering ? "new-password" : "current-password"}
              minLength={registering ? 8 : undefined}
              maxLength={registering ? 72 : undefined}
              required
            />
          </label>
          {registering && (
            <label>
              Club code
              <input name="code" autoComplete="off" inputMode="numeric" maxLength={12} required />
            </label>
          )}
          <button className="button button-blue" type="submit" disabled={pending}>
            {registering ? (pending ? "Creating account…" : "Create account") : (pending ? "Logging in…" : "Log in")}
          </button>
          <button
            className="meeting-text-button"
            type="button"
            disabled={pending}
            onClick={toggleRegistering}
          >
            {registering ? "Back to login" : "Create a club account"}
          </button>
        </form>
      ) : null}
      {notice ? <p role="status">{notice}</p> : null}
      {error ? <p className="account-error" role="alert">{error}</p> : null}
    </dialog>
  );
}
