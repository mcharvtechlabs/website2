# Testi Appointment Monitor

Checks https://testi.app for driving test appointments on a schedule and emails you when any appear.

Testi signs in with Google and a Cloudflare check, so you sign in yourself once in a normal
Chrome window. The monitor reuses that saved sign-in (kept in `chrome-profile/`). When the session
expires it emails you and opens the Chrome login window again.

## Setup

```bash
npm install
# fill in .env (email settings + detection settings)
npm run test-email   # check email works
npm run login        # Chrome opens: sign in with Google, then CLOSE the window
npm run debug        # one check with the browser visible; screenshot saved to screenshots/
npm start            # keep checking
```

## Detection

Set at least one in `.env`:

- `APPOINTMENT_SELECTOR`: CSS selector for each available appointment.
- `NO_APPOINTMENTS_TEXT`: text Testi shows when there are none.

## Notes

- Close the Testi Chrome window before a check runs: the profile can only be open in one place.
- If checks show a Cloudflare page, set `HEADLESS=false`.
- Keep `CHECK_INTERVAL_MINUTES` reasonable and check Testi's terms of use.

## Website admin panel (SLOT BOOKING)

The monitor reports to Website2's admin panel (Admin → Applications → SLOT BOOKING) every ~30 seconds.
There you can see its status, current slots, alert history and log, press Check now / Pause, and edit the
schedule, recipients and branding. Settings saved there override `.env`.

In `.env`:

- `PORTAL_URL`: Website2 address, e.g. `http://localhost:3000` or the live site
- `SLOT_AGENT_TOKEN`: must match `SLOT_AGENT_TOKEN` in Website2's `.env`

The monitor keeps running on its own if the website is unreachable, using the last settings it received
(`portal-settings.json`).

## Running with the website

This folder lives inside Website2 at `apps/slot-booking/monitor`. Run `npm run install:monitor` once from
Website2; after that, starting the website locally (`npm start` / `npm run dev`) starts the monitor too.
It is never started when `NODE_ENV=production` (the live host) unless `SLOT_MONITOR_AUTOSTART=true`.
`npm run start:monitor` from Website2 runs it on its own.
