import { useEffect, useState } from "react";
import { getAccountClient } from "./accountClient.js";
import { Alliance } from "./Alliance.jsx";

export default function MemberPage({ section, openAccount }) {
  const [session, setSession] = useState(undefined);
  const [account, setAccount] = useState(null);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let active = true;
    let subscription;
    getAccountClient().then((client) => {
      if (!active) return;
      if (!client) {
        setSession(null);
        setStatus("Member login is temporarily unavailable.");
        return;
      }
      subscription = client.auth.onAuthStateChange((_event, next) => setSession(next)).data.subscription;
    }).catch(() => {
      if (active) {
        setSession(null);
        setStatus("Member login is temporarily unavailable.");
      }
    });
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  const token = session?.access_token;
  useEffect(() => {
    if (!token) return;
    let active = true;
    async function verify() {
      try {
        const client = await getAccountClient();
        const { data, error } = await client.auth.getUser(token);
        const user = data?.user;
        if (active) setAccount({ token, client,
          user: !error && user?.email_confirmed_at && !user.is_anonymous ? user : null });
      } catch {
        if (active) setAccount({ token, user: null });
      }
    }
    void verify();
    return () => { active = false; };
  }, [token]);

  const sameSession = session?.user.id && account?.user?.id === session.user.id;
  const loading = session === undefined || (token && !sameSession && account?.token !== token);
  const user = token && (account?.token === token || sameSession) ? account.user : null;

  async function saveSettings(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const displayName = new FormData(form).get("displayName").trim();
    setPending(true);
    setFeedback(null);
    try {
      const { data, error } = await account.client.auth.updateUser({ data: { display_name: displayName } });
      if (error) throw error;
      setAccount((current) => current?.user?.id === data.user.id ? { ...current, user: data.user } : current);
      setFeedback({ text: "Display name saved." });
    } catch {
      setFeedback({ text: "Couldn’t save your settings. Try again.", error: true });
    } finally {
      setPending(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { currentPassword, newPassword, confirmPassword } = Object.fromEntries(new FormData(form));
    if (newPassword !== confirmPassword) {
      setFeedback({ text: "The new passwords must match.", error: true });
      return;
    }
    setPending(true);
    setFeedback(null);
    try {
      const { error } = await account.client.auth.updateUser({ password: newPassword, current_password: currentPassword });
      if (error) throw error;
      form.reset();
      setFeedback({ text: "Password updated." });
    } catch (error) {
      const text = error?.code === "reauthentication_needed"
        ? "Log out and log back in before changing your password."
        : "Couldn’t update your password. Check your current password and try a different new password.";
      setFeedback({ text, error: true });
    } finally {
      setPending(false);
    }
  }

  async function logout() {
    setPending(true);
    try {
      const { error } = await account.client.auth.signOut({ scope: "local" });
      if (error) throw error;
      setAccount(null);
      setFeedback(null);
      window.location.hash = "#home";
    } catch {
      setFeedback({ text: "Couldn’t log out. Try again.", error: true });
    } finally {
      setPending(false);
    }
  }

  return <div className="member-workspace">
    <header className="member-heading">
      <div className="member-wrap">
        <p className="member-kicker">ACABOTS / FTC 24689</p>
        <h1>{section === "alliance" ? "Alliance scouting" : "Member dashboard"}</h1>
      </div>
    </header>
    <div className="member-wrap member-body">
      {loading ? <p role="status">Checking your session…</p> : user ? <>
        <nav className="member-nav" aria-label="Member workspace">
          <a href="#members" aria-current={section !== "alliance" ? "page" : undefined}>Account</a>
          <a href="#alliance" aria-current={section === "alliance" ? "page" : undefined}>Alliance</a>
          <a href="#meetings">Club meetings</a>
          <button type="button" onClick={logout} disabled={pending}>Log out</button>
        </nav>
        {feedback && <p className={feedback.error ? "account-error" : ""} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
        {section === "alliance" ? <Alliance key={user.id} client={account.client} /> :
          <div className="member-settings">
            <section className="member-panel">
              <h2>Profile</h2>
              <form className="member-form" onSubmit={saveSettings} key={user.id}>
                <label>Account email <input value={user.email} readOnly /></label>
                <label>Display name <input name="displayName" autoComplete="nickname"
                  maxLength={70} defaultValue={user.user_metadata?.display_name ?? ""} /></label>
                <button className="button button-blue" disabled={pending}>Save profile</button>
              </form>
            </section>
            <section className="member-panel">
              <h2>Change password</h2>
              <form className="member-form" onSubmit={changePassword}>
                <label>Current password <input type="password" name="currentPassword" autoComplete="current-password" required /></label>
                <label>New password <input type="password" name="newPassword" autoComplete="new-password" minLength={8} maxLength={72} required /></label>
                <label>Confirm new password <input type="password" name="confirmPassword" autoComplete="new-password" minLength={8} maxLength={72} required /></label>
                <button className="button button-blue" disabled={pending}>Update password</button>
              </form>
            </section>
          </div>}
      </> : <section className="member-panel">
        <h2>Log in to continue</h2>
        <p>{status || "Use your AcaBots account to access the member workspace."}</p>
        {!status && <button className="button button-blue" type="button" onClick={openAccount}>Log in</button>}
      </section>}
    </div>
  </div>;
}
