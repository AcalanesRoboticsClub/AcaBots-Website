import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { connectCalendar, validateDrafts } from "./calendar.ts";

const siteOrigin = "https://roboticsdraft.vercel.app";
const allowedOrigins = new Set([
  siteOrigin,
  ...((Deno.env.get("ACABOTS_ALLOWED_ORIGINS") ?? "").split(",").map((origin) => origin.trim())
    .filter(Boolean)),
]);

function clubEmail(value: unknown) {
  if (typeof value !== "string" || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

async function readBody(request: Request) {
  const body = await request.text();
  if (body.length > 16_000) throw new Error("This request is too long.");
  return JSON.parse(body);
}

function getCalendarOptions() {
  const calendarId = Deno.env.get("ACABOTS_GOOGLE_CALENDAR_ID");
  const clientId = Deno.env.get("ACABOTS_GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("ACABOTS_GOOGLE_CLIENT_SECRET");
  const refreshToken = Deno.env.get("ACABOTS_GOOGLE_REFRESH_TOKEN");
  return calendarId && clientId && clientSecret && refreshToken
    ? { calendarId, clientId, clientSecret, refreshToken }
    : null;
}

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin");
  const headers = new Headers({
    "Vary": "Origin",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-region",
  });

  if (origin && allowedOrigins.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
  if (origin && !allowedOrigins.has(origin)) return json({ message: "Origin not allowed." }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "GET" && request.method !== "POST") {
    return json({ message: "Method not allowed." }, 405);
  }

  const action = new URL(request.url).searchParams.get("action");
  const setupCode = Deno.env.get("ACABOTS_JOIN_CODE");
  const signupReady = Boolean(setupCode) && Deno.env.get("ACABOTS_SIGNUP_EMAIL_READY") === "true";
  if (action === "signup" && request.method === "GET") return json({ ready: signupReady });
  if (action && (request.method !== "POST" || !["add-member", "signup"].includes(action))) {
    return json({ message: "Method not allowed." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json({ message: "Club meetings are temporarily unavailable." }, 503);
  }

  const clientConfig = { auth: { persistSession: false, autoRefreshToken: false } };
  const auth = createClient(supabaseUrl, anonKey, clientConfig).auth;
  const database = createClient(supabaseUrl, serviceKey, clientConfig);

  try {
    if (action === "signup") {
      if (!signupReady) {
        return json({ message: "Club signup is waiting for email confirmation setup." }, 503);
      }
      const signup = await readBody(request);
      const email = clubEmail(signup?.email);
      const password = signup?.password;
      if (!email || typeof password !== "string" || password.length < 8 || password.length > 72) {
        return json(
          { message: "Enter a valid club email and a password from 8 to 72 characters." },
          400,
        );
      }
      if (signup?.code !== setupCode) {
        return json({ message: "That club code did not match." }, 400);
      }
      const { data: onRoster, error: rosterError } = await database
        .from("acabots_meeting_members")
        .select("email")
        .eq("email", email)
        .maybeSingle();
      if (rosterError) return json({ message: "Club signup is temporarily unavailable." }, 503);
      if (onRoster) {
        const { error } = await auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${siteOrigin}/?confirm_acabots=1` },
        });
        if (error) console.warn("AcaBots signup could not send confirmation", error.code);
      }
      // Return the same message for accounts outside the private roster.
      return json({
        message:
          "If your email is on the club roster, check your inbox for a confirmation. If you already have an account, log in.",
      });
    }

    const token = request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) return json({ message: "Log in to view club meetings." }, 401);
    const { data: { user }, error: authError } = await auth.getUser(token);
    if (authError || !user?.email || !user.email_confirmed_at || user.is_anonymous) {
      return json({ message: "Log in with a confirmed club email address." }, 401);
    }

    const { data: member, error: memberError } = await database
      .from("acabots_meeting_members")
      .select("email")
      .eq("email", user.email.trim().toLowerCase())
      .maybeSingle();
    if (memberError) return json({ message: "The club roster is temporarily unavailable." }, 503);
    if (!member) return json({ message: "This account isn’t on the AcaBots meeting roster." }, 403);

    if (action === "add-member") {
      const body = await readBody(request);
      const email = clubEmail(body?.email);
      if (!email) return json({ message: "Enter a valid email address." }, 400);
      const { error } = await database.from("acabots_meeting_members")
        .upsert({ email }, { onConflict: "email", ignoreDuplicates: true });
      if (error) return json({ message: "Couldn’t update the club roster." }, 503);
      return json({ message: "The email is on the club roster." });
    }

    const calendarOptions = getCalendarOptions();
    if (request.method === "GET") {
      if (!calendarOptions) return json({ meetings: [], calendarReady: false });
      try {
        const calendar = await connectCalendar(calendarOptions);
        return json({ meetings: await calendar.listUpcoming(), calendarReady: true });
      } catch {
        return json({ meetings: [], calendarReady: false });
      }
    }
    if (!calendarOptions) {
      return json({ message: "The AcaBots Google Calendar hasn’t been connected yet." }, 503);
    }

    let drafts;
    try {
      drafts = validateDrafts((await readBody(request))?.meetings);
    } catch (error) {
      return json({
        message: error instanceof Error && !(error instanceof SyntaxError)
          ? error.message
          : "Check the meeting details.",
      }, 400);
    }

    const { data: roster, error: rosterError } = await database
      .from("acabots_meeting_members")
      .select("email")
      .order("email")
      .limit(201);
    if (rosterError || !roster?.length || roster.length > 200) {
      return json({ message: "The club invite list is temporarily unavailable." }, 503);
    }
    const emails = roster.map(({ email }) => email as string);
    const calendar = await connectCalendar(calendarOptions);
    const results = await Promise.all(drafts.map(async (draft) => {
      try {
        const { meeting, alreadyScheduled } = await calendar.publish(draft, emails);
        return { status: alreadyScheduled ? "alreadyScheduled" : "created", meeting };
      } catch {
        return { status: "unconfirmed" };
      }
    }));
    return json({ results });
  } catch (error) {
    if (error instanceof SyntaxError) return json({ message: "Check the submitted details." }, 400);
    return json({ message: "Couldn’t complete the club request. Try again in a moment." }, 502);
  }
});
