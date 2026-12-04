import assert from "node:assert/strict";
import { Temporal } from "npm:@js-temporal/polyfill@0.5.1";
import { connectCalendar, meetingId, validateDrafts } from "./calendar.ts";

const now = Temporal.Instant.from("2026-11-01T00:00:00Z");
const input = {
  title: "Build meeting",
  start: "2026-12-08T15:30",
  end: "2026-12-08T17:00",
  location: "Robotics room",
  notes: "Bring parts <from storage>",
};
const options = {
  calendarId: "club@example.com",
  clientId: "mock-client",
  clientSecret: "mock-secret",
  refreshToken: "mock-refresh",
};

Deno.test("validates Pacific time ranges before anything can be published", () => {
  const [draft] = validateDrafts([input], now);
  assert.equal(draft.start, "2026-12-08T15:30:00-08:00");
  assert.throws(() => validateDrafts([{ ...input, end: input.start }], now), /after the start/);
  assert.throws(
    () => validateDrafts([{ ...input, start: "2026-12-40T15:30" }], now),
    /valid Pacific time/,
  );
  assert.throws(
    () => validateDrafts([{ ...input, start: "2027-03-14T02:30", end: "2027-03-14T04:00" }], now),
    /valid Pacific time/,
  );
  assert.throws(
    () => validateDrafts([{ ...input, start: "2026-11-01T01:30" }], now),
    /valid Pacific time/,
  );
  assert.throws(
    () => validateDrafts([input, { ...input, title: " build meeting " }], now),
    /duplicate/,
  );
});

Deno.test("sends native invitations only to the supplied roster and reuses the event on retry", async () => {
  const [draft] = validateDrafts([input], now);
  const id = await meetingId(draft);
  assert.match(id, /^[0-9a-v]{5,1024}$/);
  const attendees = ["member-a@example.com", "member-b@example.com"];
  let inserts = 0;
  let inviteSends = 0;
  const event = {
    id,
    summary: draft.title,
    start: { dateTime: draft.start },
    end: { dateTime: draft.end },
    htmlLink: "https://www.google.com/calendar/event?eid=123",
    extendedProperties: { private: { source: "acabots-scheduler" } },
  };

  const mockFetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === "oauth2.googleapis.com") {
      return Response.json({ access_token: "mock-access" });
    }
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer mock-access");
    if (init?.method === "POST") {
      inserts++;
      assert.equal(url.searchParams.get("sendUpdates"), "all");
      const request = JSON.parse(String(init.body));
      assert.equal(request.id, id);
      assert.equal(request.start.timeZone, "America/Los_Angeles");
      assert.equal(request.description, "Bring parts &lt;from storage&gt;");
      assert.equal(request.guestsCanSeeOtherGuests, false);
      assert.deepEqual(request.attendees, attendees.map((email) => ({ email })));
      if (inserts > 1) return Response.json({}, { status: 409 });
      inviteSends++;
      return Response.json(event);
    }
    assert.match(url.pathname, new RegExp(`/events/${id}$`));
    return Response.json(event);
  };

  const calendar = await connectCalendar(options, mockFetch);
  assert.equal((await calendar.publish(draft, attendees)).alreadyScheduled, false);
  assert.equal((await calendar.publish(draft, attendees)).alreadyScheduled, true);
  assert.equal(inviteSends, 1);
});

Deno.test("lists only scheduler events and omits attendee addresses", async () => {
  const mockFetch: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === "oauth2.googleapis.com") {
      return Response.json({ access_token: "mock-access" });
    }
    assert.equal(url.searchParams.get("privateExtendedProperty"), "source=acabots-scheduler");
    const event = {
      id: "event1",
      summary: "Club meeting",
      start: { dateTime: "2026-12-08T15:30:00-08:00" },
      end: { dateTime: "2026-12-08T17:00:00-08:00" },
      attendees: [{ email: "private@example.com" }],
      htmlLink: "javascript:alert('unsafe')",
      extendedProperties: { private: { source: "acabots-scheduler" } },
    };
    return Response.json({ items: [event, { ...event, id: "event2", extendedProperties: {} }] });
  };

  const calendar = await connectCalendar(options, mockFetch);
  const meetings = await calendar.listUpcoming();
  assert.equal(meetings.length, 1);
  assert.equal(meetings[0].url, null);
  assert.equal("attendees" in meetings[0], false);
});
