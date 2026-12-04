import { useEffect, useRef, useState } from "react";
import { accountAvailable, getAccountClient } from "./accountClient.js";

const maxDrafts = 7;
const clubTimeZone = "America/Los_Angeles";
const displayDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: clubTimeZone,
});

function newDraft() {
  return { key: crypto.randomUUID(), unconfirmed: false };
}

function requestDraft(values, key) {
  const date = values.get(`${key}-date`);
  return {
    title: values.get(`${key}-title`),
    start: `${date}T${values.get(`${key}-start`)}`,
    end: `${date}T${values.get(`${key}-end`)}`,
    location: values.get(`${key}-location`),
    notes: values.get(`${key}-notes`),
  };
}

async function meetingsRequest(client, method = "GET", body, action = "") {
  const functionName = action ? `acabots-meetings?action=${action}` : "acabots-meetings";
  const { data, error } = await client.functions.invoke(functionName, {
    method,
    body,
  });
  if (!error) return data;

  let message;
  try {
    const response = await error.context?.json();
    message = response?.message;
  } catch {
    // A gateway or network error might not have a JSON response.
  }
  throw new Error(message ?? "Club meetings are temporarily unavailable. Try again.");
}

function DraftFields({ draft, index, remove }) {
  const { key } = draft;
  return (
    <fieldset className="meeting-draft">
      <legend>Meeting {index + 1}</legend>
      <label>
        Title
        <input name={`${key}-title`} maxLength={120} required />
      </label>
      <div className="meeting-times">
        <label>
          Date
          <input type="date" name={`${key}-date`} required />
        </label>
        <label>
          Starts
          <input type="time" name={`${key}-start`} required />
        </label>
        <label>
          Ends
          <input type="time" name={`${key}-end`} required />
        </label>
      </div>
      <label>
        Location <span>(optional)</span>
        <input name={`${key}-location`} maxLength={160} />
      </label>
      <label>
        Notes <span>(optional)</span>
        <textarea name={`${key}-notes`} maxLength={1000} rows={2} />
      </label>
      {draft.unconfirmed && <p className="meeting-error">Google Calendar didn’t confirm this meeting. You can retry it.</p>}
      {remove && <button type="button" className="meeting-text-button" onClick={remove}>Remove meeting</button>}
    </fieldset>
  );
}

function Scheduler({ client, upcoming, setUpcoming }) {
  const [drafts, setDrafts] = useState(() => [newDraft()]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function publish(event) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    setError("");

    try {
      const { results } = await meetingsRequest(client, "POST", {
        meetings: drafts.map(({ key }) => requestDraft(values, key)),
      });
      const accepted = results.filter(({ meeting }) => meeting);
      setUpcoming((current) => {
        const combined = new Map(current.map((meeting) => [meeting.id, meeting]));
        for (const { meeting } of accepted) combined.set(meeting.id, meeting);
        return Array.from(combined.values()).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
      });

      const remaining = drafts.flatMap((draft, index) =>
        results[index]?.status === "unconfirmed" || !results[index] ? [{ ...draft, unconfirmed: true }] : []
      );
      const created = results.filter(({ status }) => status === "created").length;
      const existing = accepted.length - created;
      const notices = [];
      if (created) notices.push(`${created} ${created === 1 ? "meeting scheduled." : "meetings scheduled."} Google Calendar is sending the invitations.`);
      if (existing) notices.push(`${existing} ${existing === 1 ? "meeting was" : "meetings were"} already on the club calendar.`);
      setMessage(notices.join(" "));
      if (remaining.length) setError("Some meetings still need confirmation.");
      setDrafts(remaining.length ? remaining : [newDraft()]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="meetings-grid">
      <section aria-labelledby="meeting-create-heading">
        <h2 id="meeting-create-heading">Schedule meetings</h2>
        <p>Use Pacific time. Everyone on the club roster gets a Google Calendar invitation.</p>
        {message && <p className="meeting-feedback" role="status">{message}</p>}
        {error && <p className="meeting-feedback meeting-error" role="alert">{error}</p>}
        <form className="meeting-form" onSubmit={publish}>
          <fieldset className="meeting-form-fields" disabled={pending}>
            <legend className="visually-hidden">Meeting details</legend>
            {drafts.map((draft, index) => (
              <DraftFields
                key={draft.key}
                index={index}
                draft={draft}
                remove={drafts.length > 1 ? () => setDrafts((list) => list.filter((item) => item.key !== draft.key)) : null}
              />
            ))}
            <div className="meeting-actions">
              <button
                type="button"
                className="meeting-text-button"
                onClick={() => setDrafts((list) => [...list, newDraft()])}
                disabled={drafts.length >= maxDrafts}
              >
                Add another meeting
              </button>
              <button className="button button-blue" type="submit">
                {pending ? "Sending invites…" : "Send calendar invites"}
              </button>
            </div>
          </fieldset>
        </form>
      </section>
      <section aria-labelledby="meetings-upcoming-heading">
        <h2 id="meetings-upcoming-heading">Upcoming meetings</h2>
        {upcoming.length ? (
          <ul className="meeting-list">
            {upcoming.map((meeting) => (
              <li key={meeting.id}>
                <h3>{meeting.title}</h3>
                <p><time dateTime={meeting.start}>{displayDate.formatRange(new Date(meeting.start), new Date(meeting.end))}</time> PT</p>
                {meeting.location && <p>{meeting.location}</p>}
                {meeting.url && <a className="text-link" href={meeting.url}>Open in Google Calendar</a>}
              </li>
            ))}
          </ul>
        ) : <p>No upcoming club meetings.</p>}
      </section>
    </div>
  );
}

function RosterForm({ client }) {
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function addMember(event) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const email = new FormData(form).get("email");
    setPending(true);
    setFeedback(null);
    try {
      const { message } = await meetingsRequest(client, "POST", { email }, "add-member");
      form.reset();
      setFeedback({ message });
    } catch (error) {
      setFeedback({ message: error.message, error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="meeting-roster" aria-labelledby="meeting-roster-heading">
      <h2 id="meeting-roster-heading">Add a club member</h2>
      <p>Use the email they’ll sign in with. They’ll receive future meeting invitations.</p>
      <form className="meeting-roster-form" onSubmit={addMember}>
        <label>
          Club member’s email
          <input name="email" type="email" autoComplete="off" maxLength={254} required />
        </label>
        <button className="button button-blue" type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add to club roster"}
        </button>
      </form>
      {feedback && (
        <p className={feedback.error ? "meeting-error" : ""} role={feedback.error ? "alert" : "status"}>
          {feedback.message}
        </p>
      )}
    </section>
  );
}

export default function MeetingsPage({ openAccount }) {
  const heading = useRef(null);
  const [auth, setAuth] = useState(undefined);
  const [view, setView] = useState(null);
  const [upcoming, setUpcoming] = useState([]);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    let disposed = false;
    let subscription;
    if (!accountAvailable) {
      setAuth(null);
      return;
    }
    getAccountClient().then((client) => {
      if (disposed) return;
      subscription = client.auth.onAuthStateChange((_event, session) => {
        const userId = session?.user?.id;
        setAuth((current) => {
          if (!userId) return null;
          return current?.userId === userId ? current : { client, userId };
        });
      }).data.subscription;
    }).catch(() => {
      if (!disposed) setAuth(null);
    });
    return () => {
      disposed = true;
      subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!auth) return;
    let disposed = false;

    meetingsRequest(auth.client).then(({ meetings, calendarReady }) => {
      if (disposed) return;
      setUpcoming(meetings);
      setView({ auth, calendarReady });
    }).catch((error) => {
      if (!disposed) setView({ auth, error: error.message });
    });

    return () => {
      disposed = true;
    };
  }, [auth]);

  return (
    <div className="meetings-page" id="meetings">
      <h1 ref={heading} tabIndex={-1}>Club meetings</h1>
      {!accountAvailable && <p>Club meetings are currently unavailable.</p>}
      {accountAvailable && auth === null && (
        <div className="meetings-sign-in">
          <p>Log in with the email address on the AcaBots roster.</p>
          <button className="button button-blue" type="button" onClick={openAccount}>Log in</button>
        </div>
      )}
      {(auth === undefined || (auth && view?.auth !== auth)) && <p role="status">Checking meeting access…</p>}
      {auth && view?.auth === auth && (view.error ? (
        <p className="meeting-error" role="alert">{view.error}</p>
      ) : (
        <>
          {view.calendarReady ? (
            <Scheduler client={auth.client} upcoming={upcoming} setUpcoming={setUpcoming} />
          ) : <p role="status">Meeting invitations will be available once the organizer’s Google Calendar is connected.</p>}
          <RosterForm client={auth.client} />
        </>
      ))}
    </div>
  );
}
