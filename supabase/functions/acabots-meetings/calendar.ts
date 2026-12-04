import { Temporal } from "npm:@js-temporal/polyfill@0.5.1";

export const clubTimeZone = "America/Los_Angeles";
export const maximumMeetings = 7;
const sourceTag = "acabots-scheduler";
const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export type Draft = {
  title: string;
  start: string;
  end: string;
  location: string;
  notes: string;
};

export type Meeting = {
  id: string;
  title: string;
  start: string;
  end: string;
  location: string;
  url: string | null;
};

type CalendarOptions = {
  calendarId: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
};

type GoogleEvent = {
  id?: string;
  summary?: string;
  location?: string;
  htmlLink?: string;
  status?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  extendedProperties?: { private?: { source?: string } };
};

function cleanText(text: unknown, maxLength: number) {
  return typeof text === "string" && text.length <= maxLength ? text.trim() : null;
}

function pacificDateTime(value: unknown) {
  if (typeof value !== "string" || !dateTimePattern.test(value)) {
    throw new Error("Choose a date and time.");
  }
  try {
    return Temporal.PlainDateTime.from(value, { overflow: "reject" })
      .toZonedDateTime(clubTimeZone, { disambiguation: "reject" });
  } catch {
    throw new Error("Choose a valid Pacific time.");
  }
}

export function validateDrafts(body: unknown, now = Temporal.Now.instant()): Draft[] {
  if (
    !Array.isArray(body) ||
    !body.length ||
    body.length > maximumMeetings
  ) {
    throw new Error("Enter between one and seven meetings.");
  }

  const drafts = body.map((row: unknown, index) => {
    try {
      if (!row || typeof row !== "object") throw new Error("Enter a meeting.");
      const item = row as Partial<Draft>;
      const title = cleanText(item.title, 120);
      const location = cleanText(item.location, 160);
      const notes = cleanText(item.notes, 1000);
      if (!title) throw new Error("Enter a title of up to 120 characters.");
      if (location === null || notes === null) {
        throw new Error("Use up to 160 characters for location and 1,000 for notes.");
      }
      const start = pacificDateTime(item.start);
      const end = pacificDateTime(item.end);
      if (Temporal.Instant.compare(start.toInstant(), now) <= 0) {
        throw new Error("Choose a start time in the future.");
      }
      if (Temporal.ZonedDateTime.compare(end, start) <= 0) {
        throw new Error("The end time must be after the start time.");
      }

      return {
        title,
        start: start.toString({ timeZoneName: "never" }),
        end: end.toString({ timeZoneName: "never" }),
        location,
        notes,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Check the meeting details.";
      throw new Error(`Meeting ${index + 1}. ${reason}`);
    }
  });
  if (new Set(drafts.map(meetingIdentity)).size !== drafts.length) {
    throw new Error("Remove the duplicate meeting before sending invitations.");
  }
  return drafts;
}

function meetingIdentity(draft: Draft) {
  return JSON.stringify([draft.title.toLowerCase(), draft.start, draft.end]);
}

export async function meetingId(draft: Draft) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(meetingIdentity(draft)),
  );
  // Google accepts base32hex event IDs. Hex is a subset of that alphabet.
  return "acabots" +
    Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeCalendarUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (url.hostname !== "calendar.google.com" && url.hostname !== "www.google.com") return null;
    return url.href;
  } catch {
    return null;
  }
}

function toMeeting(event: GoogleEvent): Meeting | null {
  if (
    !event.id || !event.start?.dateTime || !event.end?.dateTime ||
    event.status === "cancelled" || event.extendedProperties?.private?.source !== sourceTag
  ) return null;

  return {
    id: event.id,
    title: event.summary ?? "Club meeting",
    start: event.start.dateTime,
    end: event.end.dateTime,
    location: event.location ?? "",
    url: safeCalendarUrl(event.htmlLink),
  };
}

function escapeNotes(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export async function connectCalendar(options: CalendarOptions, fetcher = fetch) {
  const auth = await fetcher("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: options.clientId,
      client_secret: options.clientSecret,
      refresh_token: options.refreshToken,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(5_000),
  });
  if (!auth.ok) throw new Error("Google Calendar authorization failed");
  const { access_token } = await auth.json();
  if (typeof access_token !== "string" || !access_token) {
    throw new Error("Google Calendar returned no access token");
  }

  const endpoint = `https://www.googleapis.com/calendar/v3/calendars/${
    encodeURIComponent(options.calendarId)
  }/events`;

  function request(suffix: string, init?: RequestInit) {
    return fetcher(endpoint + suffix, {
      ...init,
      headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(5_000),
    });
  }

  return {
    async listUpcoming() {
      const query = new URLSearchParams({
        timeMin: new Date().toISOString(),
        singleEvents: "true",
        orderBy: "startTime",
        privateExtendedProperty: `source=${sourceTag}`,
        maxResults: "25",
        fields:
          "items(id,summary,location,htmlLink,status,start(dateTime),end(dateTime),extendedProperties/private)",
      });
      const response = await request(`?${query}`);
      if (!response.ok) throw new Error("Could not read the club calendar");
      const { items = [] } = await response.json() as { items?: GoogleEvent[] };
      return items.map(toMeeting).filter((item) => item !== null);
    },

    async publish(draft: Draft, emails: string[]) {
      const id = await meetingId(draft);
      let response = await request("?sendUpdates=all", {
        method: "POST",
        body: JSON.stringify({
          id,
          summary: draft.title,
          location: draft.location,
          description: escapeNotes(draft.notes),
          start: { dateTime: draft.start, timeZone: clubTimeZone },
          end: { dateTime: draft.end, timeZone: clubTimeZone },
          attendees: emails.map((email) => ({ email })),
          visibility: "private",
          guestsCanInviteOthers: false,
          guestsCanSeeOtherGuests: false,
          extendedProperties: { private: { source: sourceTag } },
        }),
      });
      const alreadyScheduled = response.status === 409;
      if (alreadyScheduled) response = await request(`/${id}`);
      if (!response.ok) throw new Error("Google Calendar did not confirm the meeting");
      const meeting = toMeeting(await response.json());
      if (!meeting || meeting.id !== id) throw new Error("Unexpected calendar event");
      return { meeting, alreadyScheduled };
    },
  };
}
