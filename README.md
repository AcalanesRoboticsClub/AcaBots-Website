# AcaBots Website

Public website for AcaBots, Acalanes High School’s FIRST Tech Challenge Team 24689 in Lafayette, California. This repository contains the standalone React/Vite site and the design and content notes used to build it.

## Local preview

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 4173 --strictPort
```

Open `http://127.0.0.1:4173/`.

## Account login

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` for local login and in the hosting environment before building a deployment. These values are included in the browser bundle, so use the Supabase project URL and its publishable key.

Login uses confirmed email and password accounts in the Supabase project. Club signup verifies the member’s Google email and requires the club code and an email already on the AcaBots roster. The site verifies the current session before showing the account email and supports signing out of the current session. The public homepage and sponsorship form are available to all visitors.

## Club meetings

Members open **Club meetings** from the member dashboard. They can enter up to seven meetings at a time in Pacific time. Each event goes on the connected club calendar and Google Calendar invites everyone on the roster. Guests can RSVP from their email. A repeat submission for the same title and times returns the existing event.

For setup, apply the roster migration and deploy the `acabots-meetings` Edge Function to the Supabase project used for login. Add the first approved, lowercase email to `public.acabots_meeting_members` through the Supabase dashboard. From the website, any approved member can add another club email. Store the signup code in the `ACABOTS_JOIN_CODE` Function secret. For signup, configure a Google OAuth web client with `https://roboticsdraft.vercel.app/?acabots_google=1` as its redirect URI and set `ACABOTS_SIGNUP_GOOGLE_CLIENT_ID` and `ACABOTS_SIGNUP_GOOGLE_CLIENT_SECRET` in the Edge Function. Signup asks Google to verify the address using `openid email`.

Configure the following Supabase Function secrets for the organizer’s authorized Google Calendar. Use a user OAuth grant that can create events and invite attendees on the chosen calendar.

- `ACABOTS_GOOGLE_CALENDAR_ID`
- `ACABOTS_GOOGLE_CLIENT_ID`
- `ACABOTS_GOOGLE_CLIENT_SECRET`
- `ACABOTS_GOOGLE_REFRESH_TOKEN`

The production origin is `https://roboticsdraft.vercel.app`. Set `ACABOTS_ALLOWED_ORIGINS` to any additional trusted origins as a comma-separated list. Test with synthetic recipients before using the actual roster.

## Build and checks

```sh
npm run build
npm run test:sites
```

The public static site is written to `dist/client`. The packaging script also prepares the Sites handoff files in `dist/`.

For a Vercel import, use this repository’s root directory, `npm ci` as the install command, `npm run build` as the build command, and `dist/client` as the output directory.

## Content and assets

- Edit leadership, planned competition dates, meeting information, sponsor recognition, and contact links in `src/content.js`.
- Edit page copy in `src/App.jsx` and visual styles in `src/styles.css`.
- Sponsor logos link to their organizations’ websites. Their sources are recorded in `design/content-sources.md`.
- Photo crops and derivatives are documented in `design/photo-sources.json`. The demonstration robots are not described as the team’s competition robot.
- Dates are plans and may change. Unconfirmed room and weekend details are intentionally omitted.
- Sponsorship is presented with LPIE as lead sponsor, Anderson Power as in-kind sponsor, and Almond and Lightberry as equal community partners. The site makes no donation or benefit promises.

The sponsorship inquiry button links to a Google Form. Other contact links use email. Keep private correspondence, operational records, and credentials out of this public repository.


## Alliance scouting

After sign-in, members can edit their display name and password from **Account**. The **Alliance**
workspace uses the same approved roster as Club meetings. It shares match notes, recording URLs, scores,
and up to three compressed photos per record. Members can filter the match log from the league team list.

Apply the Alliance migrations to the live Auth project before deploying the Vercel site. The Alliance
API uses the same Supabase URL and publishable key as account login and enforces membership in the
database. Add a server-only `HANZO_API_KEY` to Vercel for a vision-capable Hanzo model. Set `HANZO_VISION_MODEL` to override the default `enso-flash`. Scouting storage and FTCScout standings also
work while Hanzo is being configured. Only explicitly selected records are sent for recommendations.
