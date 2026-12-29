#!/usr/bin/env node
/**
 * Testi appointment monitor
 *
 * You sign in once yourself (Google) in a real Chrome window that uses a
 * dedicated profile folder. The monitor reuses that signed-in profile to check
 * for test slots on a schedule and emails you when new ones appear.
 * When the session expires it emails you and opens the login window again.
 *
 * Commands:
 *   npm run login        open Chrome to sign in (close the window when done)
 *   npm start            keep checking
 *   npm run once         a single check
 *   npm run debug        a single check with the browser visible
 *   npm run test-email   send a test email
 *   npm run export-session   upload this PC's Testi sign-in to the website (for server mode)
 *
 * Server mode (MONITOR_MODE=server, used on the live host): no Chrome profile or
 * login window. It uses headless Chromium with the sign-in uploaded by
 * "npm run export-session" (SESSION_FILE) and saves the refreshed sign-in after
 * every check. When Testi signs it out, it emails you to export again.
 *
 * On hosting where a browser can't run (Hostinger's Node.js hosting kills
 * Chromium), server mode reads the slot list straight from Testi's own data
 * request (get-available-tests) with the uploaded sign-in cookies: no browser.
 * This is the default in server mode; CHECK_METHOD=browser uses Chromium instead.
 * Testi limits that request (about once every few hours on the free plan) and
 * says when the next one is allowed; until then the last list is reused.
 */
// Server mode gets all settings from the website's environment: never read a local .env there
const ENV_FILE = (process.env.MONITOR_MODE || '').trim().toLowerCase() !== 'server';
if (ENV_FILE) require('dotenv').config();
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
// "playwright" when installed in this folder; "playwright-core" from the website's packages on the live host
const { chromium } = (() => { try { return require('playwright'); } catch { return require('playwright-core'); } })();
const nodemailer = require('nodemailer');

const args = new Set(process.argv.slice(2));
const ROOT = path.join(__dirname, '..');
// Server mode keeps its memory (slots already emailed, first start) in the persistent data folder
// beside the sign-in: the app folder is replaced on every deploy
const STATE_FILE = (process.env.MONITOR_MODE || '').trim().toLowerCase() === 'server' && (process.env.SESSION_FILE || '').trim()
  ? path.join(path.dirname(process.env.SESSION_FILE.trim()), 'slot-monitor-state.json')
  : path.join(ROOT, 'state.json');
const SHOT_DIR = path.join(ROOT, 'screenshots');
const REMOTE_FILE = path.join(ROOT, 'portal-settings.json'); // last settings received from the admin panel
const SERVER_MODE = (process.env.MONITOR_MODE || '').trim().toLowerCase() === 'server';
const SESSION_FILE = (process.env.SESSION_FILE || '').trim() || path.join(ROOT, 'session.json');
// Server mode checks through Testi's data request unless CHECK_METHOD=browser
const API_MODE = SERVER_MODE && (process.env.CHECK_METHOD || '').trim().toLowerCase() !== 'browser';
// PC only, CHECK_METHOD=watch: open Testi's page once, keep it open and read the lists the page
// fetches by itself (about once a minute). The monitor never reloads it.
const WATCH_MODE = !SERVER_MODE && (process.env.CHECK_METHOD || '').trim().toLowerCase() === 'watch';

// Matches a slot line such as "Monday 17 May 2027 8:00am"
const DEFAULT_PATTERN = String.raw`^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\s+\d{1,2}\s+[A-Za-z]+\s+\d{4}\s+\d{1,2}:\d{2}\s*(am|pm)$`;

// Slot alerts always go to these addresses, plus any in EMAIL_TO / the admin panel
const ALWAYS_EMAIL_TO = ['mahesh3122@gmail.com', 'harshithabp798@gmail.com'];
const withAlwaysTo = (list) => {
  const all = [...ALWAYS_EMAIL_TO, ...String(list || '').split(',')].map((x) => x.trim()).filter(Boolean);
  return [...new Map(all.map((x) => [x.toLowerCase(), x])).values()].join(', ');
};
const env = (k, d = '') => (process.env[k] || '').trim() || d; // blank in .env = use the default
const bool = (k, d) => env(k, d).toLowerCase() === 'true';
// Settings from the website admin panel (SLOT BOOKING); they override .env when PORTAL_URL is set
let remote = (() => { try { return JSON.parse(fs.readFileSync(REMOTE_FILE, 'utf8')); } catch { return null; } })();

// Re-read .env before every check, so edits apply without a restart
function loadConfig() {
  if (ENV_FILE) require('dotenv').config({ override: true, quiet: true });
  return applyRemote({
  loginUrl: env('LOGIN_URL', 'https://testi.app/login'),
  appointmentsUrl: env('APPOINTMENTS_URL', 'https://testi.app/app'),
  profileDir: path.resolve(ROOT, env('CHROME_PROFILE_DIR', 'chrome-profile')),
  chromePath: env('CHROME_PATH'),
  headless: bool('HEADLESS', 'true') && !args.has('--headed'),
  reloadPage: bool('RELOAD_PAGE', 'false'), // watch mode: reload Testi's page on every check

  loginMarker: env('LOGIN_PAGE_TEXT', 'Send code'),
  apptPattern: env('APPOINTMENT_TEXT_PATTERN', DEFAULT_PATTERN),
  apptSel: env('APPOINTMENT_SELECTOR'),
  noApptText: env('NO_APPOINTMENTS_TEXT'),
  intervalMin: Math.max(1, Number(env('CHECK_INTERVAL_MINUTES', '5')) || 5),
  repeatAlerts: bool('REPEAT_ALERTS', 'false'),
  alertOnStart: bool('ALERT_ON_START', 'true'),
  quietStart: env('QUIET_START', '23:40'), // no checks from this time (DVSA's change service closes at 23:40)...
  quietEnd: env('QUIET_END', '06:00'),     // ...until this time (local time, 24h)
  autoOpenLogin: bool('AUTO_OPEN_LOGIN', 'true') && !SERVER_MODE,
  smtp: {
    host: env('SMTP_HOST'),
    port: Number(env('SMTP_PORT', '465')),
    secure: bool('SMTP_SECURE', 'true'),
    // The website's settings may use the EMAIL_* / SMTP_PASSWORD names
    auth: { user: env('SMTP_USER') || env('EMAIL_USER'), pass: env('SMTP_PASS') || env('SMTP_PASSWORD') || env('EMAIL_PASSWORD') },
  },
  from: env('EMAIL_FROM') || env('MAIL_FROM') || env('SMTP_USER') || env('EMAIL_USER'),
  to: withAlwaysTo(env('EMAIL_TO')),
  adminTo: env('ADMIN_EMAIL') || withAlwaysTo(env('EMAIL_TO')), // sign-in / failure notices
  brand: env('COMPANY_NAME', 'Mcharv Techlabs Private Limited'),
  brandShort: env('COMPANY_SHORT_NAME', 'Mcharv Techlabs'),
  bookUrl: env('BOOK_URL', 'https://driverpracticaltest.dvsa.gov.uk/application'),
  changeUrl: env('CHANGE_URL', 'https://driverpracticaltest.dvsa.gov.uk/login'),
  licenceNumber: env('LICENCE_NUMBER'), // shown in alerts, ready to copy into DVSA
  bookingRef: env('BOOKING_REF'),
  portalUrl: env('PORTAL_URL'),
  portalToken: env('SLOT_AGENT_TOKEN'),
  paused: false,
  });
}

function applyRemote(c) {
  const r = remote;
  if (!r || !c.portalUrl) return c;
  if (Number(r.intervalMin) >= 1) c.intervalMin = Number(r.intervalMin);
  if (typeof r.quietStart === 'string') c.quietStart = r.quietStart;
  if (typeof r.quietEnd === 'string') c.quietEnd = r.quietEnd;
  if (r.emailTo) c.to = withAlwaysTo(r.emailTo);
  if (r.adminEmail) c.adminTo = r.adminEmail;
  else if (r.emailTo && !env('ADMIN_EMAIL')) c.adminTo = withAlwaysTo(r.emailTo);
  if (r.companyName) c.brand = r.companyName;
  if (r.companyShortName) c.brandShort = r.companyShortName;
  if (r.bookUrl) c.bookUrl = r.bookUrl;
  if (r.changeUrl) c.changeUrl = r.changeUrl;
  if (typeof r.licenceNumber === 'string' && r.licenceNumber) c.licenceNumber = r.licenceNumber;
  if (typeof r.bookingRef === 'string' && r.bookingRef) c.bookingRef = r.bookingRef;
  if (typeof r.repeatAlerts === 'boolean') c.repeatAlerts = r.repeatAlerts;
  if (typeof r.alertOnStart === 'boolean') c.alertOnStart = r.alertOnStart;
  c.paused = !!r.paused;
  return c;
}
let cfg = loadConfig();

const pendingLogs = []; // sent to the admin panel with the next report
const log = (...m) => {
  const t = new Date().toLocaleString();
  const msg = m.map((x) => (typeof x === 'string' ? x : String(x))).join(' ');
  console.log(`[${t}]`, msg);
  pendingLogs.push({ t, m: msg });
  if (pendingLogs.length > 500) pendingLogs.splice(0, pendingLogs.length - 500);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function validate() {
  const missing = [];
  for (const [k, v] of [['SMTP_HOST', cfg.smtp.host], ['SMTP_USER', cfg.smtp.auth.user],
    ['SMTP_PASS', cfg.smtp.auth.pass]]) if (!v) missing.push(k);
  // Recipients can come from the admin panel instead of .env
  if (!cfg.to && !(cfg.portalUrl && cfg.portalToken)) missing.push('EMAIL_TO');
  else if (!cfg.to) log('No EMAIL_TO yet: set "Alert recipients" in the admin panel');
  if (missing.length) {
    if (SERVER_MODE) { // keep running: checks still work and the admin panel shows the problem
      log(`Email is not set up on the server (missing ${missing.join(', ')}): alerts cannot be sent until these are added`);
      return;
    }
    console.error('Missing settings in .env: ' + missing.join(', '));
    process.exit(1);
  }
}

// ---------- state ----------
const loadState = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; } };
const saveState = (s) => fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));

// ---------- website admin panel (SLOT BOOKING) ----------
const agent = {
  state: 'starting', nextCheckAt: null, slots: [], lastStatus: null, lastCheck: null,
  consecutiveErrors: 0, startedAt: new Date().toISOString(), host: os.hostname(), mode: SERVER_MODE ? 'server' : 'pc',
  login: { state: 'idle' },
};
const pendingAlerts = [];
let wake = null;               // resolves the current wait early
let checkNowRequested = false;
let portalFailing = false;
let hbChain = Promise.resolve();

function setState(state, nextAt = null) {
  agent.state = state;
  agent.nextCheckAt = nextAt ? new Date(nextAt).toISOString() : null;
}

/** Interruptible wait: ends early when the admin panel sends a command or new settings. */
function waitFor(ms) {
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); if (wake === done) wake = null; resolve(); };
    const timer = setTimeout(done, Math.max(0, Math.min(ms, 2 ** 31 - 1)));
    wake = done;
  });
}

const configSnapshot = () => ({
  intervalMin: cfg.intervalMin, quietStart: cfg.quietStart, quietEnd: cfg.quietEnd,
  emailTo: cfg.to, adminEmail: env('ADMIN_EMAIL'), companyName: cfg.brand, companyShortName: cfg.brandShort,
  bookUrl: cfg.bookUrl, changeUrl: cfg.changeUrl, repeatAlerts: cfg.repeatAlerts, alertOnStart: cfg.alertOnStart,
  licenceNumber: cfg.licenceNumber, bookingRef: cfg.bookingRef,
});

// PORTAL_URL may list several addresses (comma separated); on failure the next one is tried
let portalIndex = 0;
const portalUrls = () => cfg.portalUrl.split(',').map((u) => u.trim()).filter(Boolean);
const currentPortal = () => { const l = portalUrls(); return l[portalIndex % l.length]; };

let lastHeartbeat = 0;
async function doHeartbeat() {
  if (!cfg.portalUrl || !cfg.portalToken) return;
  // Safety net: at most one report every 5 seconds, whatever the main loop does
  const gap = Date.now() - lastHeartbeat;
  if (gap < 5000) await sleep(5000 - gap);
  lastHeartbeat = Date.now();
  const portal = currentPortal();
  const logs = pendingLogs.splice(0);
  const alerts = pendingAlerts.splice(0);
  try {
    const res = await fetch(new URL('/api/slot-booking/agent/report', portal), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.portalToken}` },
      body: JSON.stringify({ status: agent, logs, alerts, config: remote ? undefined : configSnapshot() }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 150)}`);
    const out = await res.json();
    if (portalFailing) { portalFailing = false; log(`Connected to the website admin panel (${portal})`); }

    const before = JSON.stringify(remote);
    if (out.settings) {
      remote = out.settings;
      fs.writeFileSync(REMOTE_FILE, JSON.stringify(remote, null, 2));
    }
    if (JSON.stringify(remote) !== before) {
      cfg = loadConfig();
      log(before === 'null' ? 'Connected to the website admin panel' : 'Settings updated from the admin panel');
      if (wake) wake();
    }
    if (out.commands?.login) handleLoginCommand(out.commands.login); // runs alongside, reports progress itself
    if (out.commands?.checkNow) {
      checkNowRequested = true;
      log('Check requested from the admin panel');
      if (wake) wake();
    }
  } catch (e) {
    pendingLogs.unshift(...logs);
    pendingAlerts.unshift(...alerts);
    if (!portalFailing) { portalFailing = true; log(`Could not reach the website admin panel at ${portal}: ${e.cause?.code || e.cause?.errors?.[0]?.code || e.cause?.message || e.message}`); }
    if (portalUrls().length > 1) {
      portalIndex++;
      log(`Trying the admin panel at ${currentPortal()} next`);
      portalFailing = false; // log each address's result once per switch
    }
  }
}
/** Report to the admin panel (queued, so reports never overlap). */
const heartbeat = () => (hbChain = hbChain.then(doHeartbeat, doHeartbeat));

// ---------- email ----------
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function sendEmail(subject, text, { attachments = [], html, to = cfg.to } = {}) {
  html = html || `<pre style="font-family:inherit;white-space:pre-wrap">${esc(text)}</pre>`;
  await nodemailer.createTransport(cfg.smtp)
    .sendMail({ from: cfg.from, to, subject, text, html, attachments });
  log(`Email sent to ${to}: ${subject}`);
}

// ---------- browser ----------
/** Server mode: Playwright's own headless Chromium (no installed Chrome needed). */
// Server mode tries these browser setups in turn; after a crash the next one is used, a working one is kept.
const BASE_ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-blink-features=AutomationControlled',
  '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--disable-default-apps', '--mute-audio', '--no-first-run'];
function puppeteerChrome() { // full Chrome downloaded for the invoice PDFs (the build's home may differ from the app's)
  const homes = [os.homedir(), process.env.HOME, (__dirname.match(/^\/home\/[^/]+/) || [])[0]].filter(Boolean);
  for (const home of [...new Set(homes)]) {
    const base = path.join(home, '.cache', 'puppeteer', 'chrome');
    try {
      for (const v of fs.readdirSync(base).sort().reverse()) {
        const exe = path.join(base, v, 'chrome-linux64', 'chrome');
        if (fs.existsSync(exe)) return exe;
      }
    } catch { /* none here */ }
  }
  return '';
}
const BROWSER_PROFILES = [
  { name: 'lean single-process', args: [...BASE_ARGS, '--no-zygote', '--single-process', '--renderer-process-limit=1'] },
  { name: 'multi-process', args: [...BASE_ARGS, '--renderer-process-limit=1'] },
  { name: 'Puppeteer Chrome', exe: puppeteerChrome, args: [...BASE_ARGS, '--renderer-process-limit=1'] },
];
let profileIndex = 0;
const browserLog = []; // Chromium's own output, logged when it crashes

async function launchHeadless() {
  if (!SERVER_MODE) return chromium.launch({ channel: 'chrome', headless: true });
  let p = BROWSER_PROFILES[profileIndex % BROWSER_PROFILES.length];
  let exe = cfg.chromePath || (p.exe ? p.exe() : '');
  if (p.exe && !exe) { profileIndex++; p = BROWSER_PROFILES[profileIndex % BROWSER_PROFILES.length]; exe = cfg.chromePath || ''; }
  browserLog.length = 0;
  const browser = await chromium.launch({
    headless: true,
    executablePath: exe || undefined,
    args: p.args,
    logger: { isEnabled: (name) => name === 'browser', log: (name, sev, msg) => { browserLog.push(String(msg).slice(0, 300)); if (browserLog.length > 40) browserLog.shift(); } },
  });
  browser.__profile = p.name;
  browser.on('disconnected', () => { browser.__gone = true; });
  return browser;
}

/** After "Target page, context or browser has been closed": log why, and use the next browser setup next time. */
function browserCrashed(browser, where) {
  const name = browser?.__profile || BROWSER_PROFILES[profileIndex % BROWSER_PROFILES.length].name;
  const lines = browserLog.slice(-10);
  log(`Browser (${name}) crashed during ${where}${lines.length ? ':' : ' (no error output)'}`);
  for (const l of lines) log(`   ${l}`);
  profileIndex++;
  log(`Next attempt uses: ${BROWSER_PROFILES[profileIndex % BROWSER_PROFILES.length].name}`);
}
const isCrash = (e) => /Target page, context or browser has been closed|Browser closed|browser has disconnected|crashed/i.test(String(e?.message || e));

/** Server mode, once at start: find out whether (and with which setup) a browser can load pages on this host. */
async function browserSelfTest() {
  log('Browser self-test: built-in page, then example.com, then the Testi sign-in page, for each setup');
  for (let i = 0; i < BROWSER_PROFILES.length; i++) {
    const p = BROWSER_PROFILES[i];
    if (p.exe && !p.exe()) { log(`   ${p.name}: skipped (not installed)`); continue; }
    profileIndex = i;
    let browser; let step = 'start';
    try {
      browser = await launchHeadless();
      const page = await browser.newPage();
      let pageCrashed = false;
      page.on('crash', () => { pageCrashed = true; });
      step = 'built-in page';
      await page.setContent('<h1>ok</h1>');
      step = 'example.com';
      await page.goto('https://example.com', { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(1500);
      step = 'Testi sign-in page';
      await page.goto(cfg.loginUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(4000);
      const title = await page.title();
      log(`   ${p.name}: OK (Testi page title "${title}") - using this setup`);
      await browser.close().catch(() => {});
      return true;
    } catch (e) {
      const what = browser && !browser.isConnected() ? 'the whole browser exited' : 'the page crashed or failed';
      log(`   ${p.name}: FAILED at "${step}" (${what}): ${String(e.message).split('\n')[0].slice(0, 160)}`);
      for (const l of browserLog.slice(-8)) log(`      ${l}`);
      if (browser) await browser.close().catch(() => {});
    }
  }
  profileIndex = 0;
  log('Browser self-test: no setup could load the pages on this server');
  return false;
}

/** Logged once at start in server mode: what the host allows us. */
function logEnvironment() {
  const mb = (n) => `${Math.round(n / 1048576)} MB`;
  log(`Server: ${os.cpus().length} CPU, memory ${mb(os.freemem())} free of ${mb(os.totalmem())}`);
  for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes', '/sys/fs/cgroup/pids.max']) {
    try { const v = fs.readFileSync(f, 'utf8').trim(); log(`   ${f.split('/').slice(-1)[0]}: ${/^\d+$/.test(v) && Number(v) > 1e6 ? mb(Number(v)) : v}`); } catch { /* not available */ }
  }
  try {
    const out = require('child_process').execSync('ulimit -u; ulimit -v', { shell: '/bin/sh', timeout: 3000 }).toString().trim().split('\n');
    log(`   max processes: ${out[0]}, max virtual memory: ${out[1]}`);
  } catch { /* not available */ }
  log(`   Puppeteer Chrome: ${puppeteerChrome() || 'not found'}`);
}

// ---------- branded alert (email body + attached image) ----------
const splitSlot = (x) => {
  const i = x.indexOf(': ');
  return i > 0 ? { centre: x.slice(0, i), when: x.slice(i + 2) } : { centre: '', when: x };
};

/** Branded card listing the slots. Used both in the email and for the attached PNG. */
function slotCardHtml(slots, seen) {
  const rows = slots.map((x) => {
    const { centre, when } = splitSlot(x);
    const isNew = !seen.has(x);
    return `<tr>
      <td style="padding:14px 16px;border-bottom:1px solid #e6e9f0;font-size:15px;color:#1b2540">${esc(when)}</td>
      <td style="padding:14px 16px;border-bottom:1px solid #e6e9f0;font-size:14px;color:#55607a">${esc(centre)}</td>
      <td style="padding:14px 16px;border-bottom:1px solid #e6e9f0;text-align:right">${isNew
        ? '<span style="background:#e7f6ec;color:#127a3a;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px">NEW</span>' : ''}</td>
    </tr>`;
  }).join('');
  const btn = (href, label, primary) => `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 20px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;${primary
    ? 'background:#0b3d91;color:#ffffff' : 'background:#ffffff;color:#0b3d91;border:1px solid #0b3d91'}">${label}</a>`;
  return `<div style="max-width:640px;margin:0 auto;font-family:Segoe UI,Helvetica,Arial,sans-serif;background:#ffffff;border:1px solid #e6e9f0;border-radius:12px;overflow:hidden">
  <div style="background:#0b3d91;padding:22px 24px;color:#ffffff">
    <div style="font-size:22px;font-weight:800;letter-spacing:.3px">${esc(cfg.brandShort)}</div>
    <div style="font-size:13px;opacity:.85;margin-top:2px">${esc(cfg.brand)}</div>
  </div>
  <div style="padding:22px 24px 8px">
    <div style="font-size:20px;font-weight:700;color:#1b2540">Driving test slots available</div>
    <div style="font-size:13px;color:#55607a;margin-top:4px">Found ${esc(new Date().toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short' }))}</div>
  </div>
  <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:8px">
    <tr style="background:#f5f7fb"><th align="left" style="padding:10px 16px;font-size:12px;color:#55607a;text-transform:uppercase;letter-spacing:.5px">Date &amp; time</th>
    <th align="left" style="padding:10px 16px;font-size:12px;color:#55607a;text-transform:uppercase;letter-spacing:.5px">Test centre</th><th></th></tr>
    ${rows}
  </table>
  <div style="padding:20px 24px 12px">
    ${btn(cfg.bookUrl, 'Open Site to book appointment', true)}${btn(cfg.changeUrl, 'Change your slot', false)}
  </div>
  ${cfg.licenceNumber || cfg.bookingRef ? `<div style="margin:0 24px 16px;padding:14px 16px;background:#f5f7fb;border:1px solid #e6e9f0;border-radius:8px">
    <div style="font-size:12px;color:#55607a;text-transform:uppercase;letter-spacing:.5px;font-weight:700;margin-bottom:8px">Your details for DVSA</div>
    ${cfg.licenceNumber ? `<div style="font-size:14px;color:#55607a;margin:4px 0">Driving licence number<br><span style="font-family:Consolas,Menlo,monospace;font-size:18px;font-weight:700;color:#1b2540;letter-spacing:1px;user-select:all">${esc(cfg.licenceNumber)}</span></div>` : ''}
    ${cfg.bookingRef ? `<div style="font-size:14px;color:#55607a;margin:10px 0 4px">Test booking reference<br><span style="font-family:Consolas,Menlo,monospace;font-size:18px;font-weight:700;color:#1b2540;letter-spacing:1px;user-select:all">${esc(cfg.bookingRef)}</span></div>` : ''}
    <div style="font-size:12px;color:#8a93a8;margin-top:8px">Tap and hold to copy. On a computer, the "Autofill DVSA" bookmark from the admin page fills both in.</div>
  </div>` : ''}
  <div style="padding:12px 24px 20px;font-size:12px;color:#8a93a8;border-top:1px solid #e6e9f0">
    Slots can be taken quickly; book as soon as you can.<br>&copy; ${new Date().getFullYear()} ${esc(cfg.brand)}
  </div>
</div>`;
}

/** Renders the branded card to a PNG for attaching. */
async function renderSlotCard(slots, seen) {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const file = path.join(SHOT_DIR, `mcharv-slots-${Date.now()}.png`);
  const browser = await launchHeadless();
  try {
    const page = await browser.newPage({ viewport: { width: 720, height: 400 }, deviceScaleFactor: 2 });
    await page.setContent(`<body style="margin:0;padding:24px;background:#f0f2f7">${slotCardHtml(slots, seen)}</body>`);
    await page.locator('body > div').screenshot({ path: file });
  } finally {
    await browser.close();
  }
  return file;
}

async function sendSlotAlert(slots, seen) {
  const fresh = slots.filter((x) => !seen.has(x));
  const n = fresh.length || slots.length;
  const first = splitSlot(fresh[0] || slots[0]);
  const subject = `${cfg.brandShort}: ${n} new driving test slot${n === 1 ? '' : 's'} - ${first.when}${first.centre ? ` (${first.centre})` : ''}`;
  const text = `${cfg.brand}\n\nDriving test slots available (found ${new Date().toLocaleString('en-GB')}):\n\n`
    + slots.map((x) => `  ${seen.has(x) ? '-    ' : 'NEW  '} ${x}`).join('\n')
    + `\n\nOpen Site to book appointment: ${cfg.bookUrl}\nTo change the slot use this: ${cfg.changeUrl}\n`
    + (cfg.licenceNumber ? `\nDriving licence number: ${cfg.licenceNumber}` : '')
    + (cfg.bookingRef ? `\nTest booking reference: ${cfg.bookingRef}\n` : '');

  let attachments = [];
  if (!API_MODE) try { // the picture needs a browser, which the server can't run

    const png = await renderSlotCard(slots, seen);
    attachments = [{ filename: 'driving-test-slots.png', path: png }];
  } catch (e) {
    log('Could not create the slot image (sending without it):', e.message);
  }
  await sendEmail(subject, text, {
    attachments,
    html: `<div style="background:#f0f2f7;padding:24px 12px">${slotCardHtml(slots, seen)}</div>`,
  });
  pendingAlerts.push({
    at: new Date().toISOString(), type: 'slots', to: cfg.to, slots,
    summary: `${n} new: ${(fresh.length ? fresh : slots).join(' · ')}`,
  });
}

// ---------- manual login in a normal Chrome window ----------
function findChrome() {
  const candidates = [
    cfg.chromePath,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Google Chrome not found. Install it or set CHROME_PATH in .env.');
  return found;
}

/** Opens a plain Chrome window (not automated) on the login page and waits until it is closed. */
function openLoginWindow() {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(cfg.profileDir, { recursive: true });
    log('Opening Chrome. Sign in with Google, check you can see Available Tests, then CLOSE the Chrome window.');
    const p = spawn(findChrome(), [
      `--user-data-dir=${cfg.profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      cfg.loginUrl,
    ], { stdio: 'ignore' });
    p.on('error', reject);
    p.on('exit', () => { log('Chrome closed; login window finished.'); resolve(); });
  });
}

// ---------- reading slots from the page ----------
/** Each slot is a line like "Monday 17 May 2027 8:00am"; the line above a group is the test centre. */
function slotsFromText(bodyText) {
  const re = new RegExp(cfg.apptPattern, 'i');
  const slots = [];
  let centre = '';
  for (const raw of bodyText.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    if (re.test(line)) slots.push(centre ? `${centre}: ${line}` : line);
    else centre = line;
  }
  return slots;
}

// ---------- the check without a browser (server mode) ----------
const TESTI = 'https://testi.app';
// Kept beside the sign-in (the persistent data folder), so a restart or redeploy
// still respects Testi's wait instead of asking again straight away
const API_STATE_FILE = `${SESSION_FILE.replace(/\.json$/, '')}-api.json`;
// Testi allows only so many fresh lists (its own site shows "Refresh limit reached" too), and asking
// too often earns waits of up to a day. So fresh lists are paced: at least `gapMin` minutes apart.
// Each "too many requests" doubles the gap (up to MAX_GAP_MIN); every 12 calm hours halve it again,
// back down to the "Check every" setting. Checks in between reuse the last list.
const MAX_GAP_MIN = 30;
const START_GAP_MIN = 5;
const CALM_MS = 12 * 3600 * 1000;
const api = (() => {
  const base = { userId: '', retryUntil: 0, last: null, sessionMtime: 0, gapMin: START_GAP_MIN, lastFetchAt: 0, calmSince: 0 };
  try {
    const s = JSON.parse(fs.readFileSync(API_STATE_FILE, 'utf8'));
    return { ...base, userId: s.userId || '', retryUntil: Number(s.retryUntil) || 0, last: s.last || null, sessionMtime: Number(s.sessionMtime) || 0,
      gapMin: Number(s.gapMin) || START_GAP_MIN, lastFetchAt: Number(s.lastFetchAt) || Number(s.last?.at) || 0, calmSince: Number(s.calmSince) || 0 };
  } catch { return base; } // last: { slots, at }
})();
/** "16:36", or "Tue 29 Dec 16:36" when it isn't today (UK time, like DVSA) */
function whenText(ms) {
  const tz = { timeZone: 'Europe/London' };
  const time = new Date(ms).toLocaleTimeString('en-GB', { ...tz, hour: '2-digit', minute: '2-digit' });
  const day = (t) => new Date(t).toLocaleDateString('en-GB', tz);
  return day(ms) === day(Date.now()) ? time : `${new Date(ms).toLocaleDateString('en-GB', { ...tz, weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}
/** What the admin panel's "View Testi data" window shows: Testi's last fresh answer and the next allowed fetch. */
function updateTestiStatus() {
  agent.testi = {
    fetchedAt: api.last?.at ? new Date(api.last.at).toISOString() : null,
    nextAllowedAt: (() => { // Testi's own wait, or our pacing, whichever is later
      const pace = api.lastFetchAt ? api.lastFetchAt + Math.max(cfg.intervalMin, api.gapMin) * 60000 - 15000 : 0;
      const t = Math.max(api.retryUntil, pace);
      return t > Date.now() ? new Date(t).toISOString() : null;
    })(),
    gapMin: Math.max(cfg.intervalMin, api.gapMin),
    slots: api.last?.slots || [],
    raw: api.last?.raw || '',
  };
}
if (API_MODE) updateTestiStatus();

function saveApiState() {
  updateTestiStatus();
  try {
    const tmp = `${API_STATE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(api), { mode: 0o600 });
    fs.renameSync(tmp, API_STATE_FILE);
  } catch (e) { log('Could not save the Testi wait time:', e.message); }
}

function sessionCookies() {
  const st = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
  const now = Date.now() / 1000;
  return { st, cookies: (st.cookies || []).filter((c) => /(^|\.)testi\.app$/.test(c.domain) && (!c.expires || c.expires < 0 || c.expires > now)) };
}

/** Keep cookies Testi refreshes, so the sign-in lasts as long as it would in a browser. */
function saveSetCookies(res, st) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  if (!list.length) return;
  for (const line of list) {
    const [pair, ...attrs] = line.split(';').map((x) => x.trim());
    const i = pair.indexOf('=');
    if (i < 1) continue;
    const name = pair.slice(0, i);
    const value = pair.slice(i + 1);
    const a = Object.fromEntries(attrs.map((x) => { const j = x.indexOf('='); return j < 0 ? [x.toLowerCase(), true] : [x.slice(0, j).toLowerCase(), x.slice(j + 1)]; }));
    let expires = -1;
    if (a['max-age'] !== undefined) expires = Math.floor(Date.now() / 1000) + Number(a['max-age']);
    else if (a.expires) expires = Math.floor(Date.parse(a.expires) / 1000);
    st.cookies = (st.cookies || []).filter((c) => !(c.name === name && /(^|\.)testi\.app$/.test(c.domain)));
    if (expires !== -1 && expires * 1000 < Date.now()) continue; // deleted
    st.cookies.push({ name, value, domain: 'testi.app', path: a.path || '/', expires, httpOnly: !!a.httponly, secure: !!a.secure, sameSite: 'Lax' });
  }
  const tmp = `${SESSION_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(st, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, SESSION_FILE);
  api.sessionMtime = mtime(SESSION_FILE); // our own write, not a new upload
  saveApiState();
}

async function testiRpc(method, params, st, cookies) {
  const res = await fetch(`${TESTI}/api/auth/user/rpc?method=${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json',
      Cookie: cookies.map((c) => `${c.name}=${c.value}`).join('; '),
      Origin: TESTI, Referer: `${TESTI}/app`,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36',
    },
    body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
    signal: AbortSignal.timeout(30000),
  });
  saveSetCookies(res, st);
  const text = await res.text();
  if (res.status === 401 || res.status === 403 && /unauth/i.test(text)) return { loggedOut: true };
  if (/just a moment|attention required|cf-chl/i.test(text)) return { blocked: true };
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`Testi answered ${res.status} with something unexpected: ${text.slice(0, 120)}`); }
  if (body.error) {
    if (/unauth|not signed|login/i.test(body.error.message || '')) return { loggedOut: true };
    return { error: body.error };
  }
  return { result: body.result };
}

/**
 * centres: [{ name, dates: ["Tuesday 22 December 2026 11:58am"] }] -> "Greenham: Tuesday 22 ..."
 * Testi has sent the centres both as the answer itself and inside { centres }; anything else is an
 * error rather than "no slots", so a format change can't silently hide slots.
 */
function slotsFromApi(result) {
  const centres = Array.isArray(result) ? result : (result?.centres ?? result?.data?.centres);
  if (!Array.isArray(centres) || centres.some((c) => !c || typeof c !== 'object' || ('dates' in c && !Array.isArray(c.dates)))) return null;
  const slots = [];
  for (const c of centres) for (const d of c.dates || []) slots.push(c.name ? `${c.name}: ${String(d).trim()}` : String(d).trim());
  return [...new Set(slots)];
}

async function checkViaApi() {
  if (!fs.existsSync(SESSION_FILE)) return { status: 'no-session', url: '' };
  const fromLast = (note) => {
    const slots = api.last.slots;
    return { status: slots.length ? 'found' : 'none', slots, url: `${TESTI}/app`, note };
  };
  const nextAt = () => whenText(api.retryUntil);
  if (api.retryUntil && api.sessionMtime && mtime(SESSION_FILE) !== api.sessionMtime) {
    log('New Testi sign-in uploaded: trying it straight away'); // the wait belonged to the old sign-in
    api.retryUntil = 0; api.userId = '';
    saveApiState();
  }
  if (Date.now() < api.retryUntil) {
    if (api.last) return fromLast(`Testi's list from ${whenText(api.last.at)}; Testi allows a fresh one at ${nextAt()}`);
    return { status: 'waiting', url: '', note: `Testi allows the next check at ${nextAt()}` };
  }
  // Pacing: not more than one fresh list per gapMin (never less than the "Check every" setting)
  const gap = Math.max(cfg.intervalMin, api.gapMin);
  const paceUntil = api.lastFetchAt + gap * 60000 - 15000; // checks are spread ±20%, so allow a little slack
  if (api.last && Date.now() < paceUntil) {
    return fromLast(`Testi's list from ${whenText(api.last.at)}; next fresh one at ${whenText(paceUntil)} (one every ${gap} min, to stay within Testi's limit)`);
  }
  const { st, cookies } = sessionCookies();
  if (!cookies.some((c) => /session/i.test(c.name))) return { status: 'logged-out', url: '' };

  // The account id can change on Testi's side (it did when the account went Premium): ask for it again
  // whenever Testi says the saved one is "Not found"
  const fetchUserId = async () => {
    const u = await testiRpc('get-linked-user-ids', {}, st, sessionCookies().cookies);
    if (u.loggedOut) return { status: 'logged-out', url: '' };
    if (u.blocked) return { status: 'blocked', url: '' };
    if (u.error) throw new Error(`Testi: ${u.error.message || JSON.stringify(u.error)}`);
    const id = u.result?.userIds?.[0] || '';
    if (!id) throw new Error('Testi did not return the account id');
    if (api.userId && api.userId !== id) log('Testi account id changed: using the new one');
    api.userId = id;
    saveApiState();
    return null;
  };
  if (!api.userId) { const stop = await fetchUserId(); if (stop) return stop; }
  let r = await testiRpc('get-available-tests', { id: api.userId }, st, sessionCookies().cookies);
  if (r.error && /not\s*found/i.test(r.error.message || '')) {
    const stop = await fetchUserId();
    if (stop) return stop;
    r = await testiRpc('get-available-tests', { id: api.userId }, st, sessionCookies().cookies);
  }
  if (r.loggedOut) { api.userId = ''; return { status: 'logged-out', url: '' }; }
  if (r.blocked) return { status: 'blocked', url: '' };
  if (r.error) {
    const wait = Number(r.error.retryAfterSeconds);
    if (Number.isFinite(wait) && wait > 0) { // Testi's limit: wait as long as it asks
      api.retryUntil = Date.now() + wait * 1000 + 30000;
      api.sessionMtime = mtime(SESSION_FILE);
      // and fetch less often afterwards
      api.gapMin = Math.min(MAX_GAP_MIN, Math.max(cfg.intervalMin, api.gapMin) * 2);
      api.calmSince = 0;
      saveApiState();
      log(`Testi limits how often the list can be fetched: next fetch at ${nextAt()}, then at most one every ${api.gapMin} min`);
      if (api.last) return fromLast(`Testi allows a fresh list at ${nextAt()}`);
      return { status: 'waiting', url: '', note: `Testi allows the next check at ${nextAt()}` };
    }
    throw new Error(`Testi: ${r.error.message || JSON.stringify(r.error)}`);
  }
  const slots = slotsFromApi(r.result);
  if (!slots) throw new Error(`Testi's answer was not a list of centres: ${JSON.stringify(r.result).slice(0, 200)}`);
  api.last = { slots, at: Date.now(), raw: JSON.stringify(r.result, null, 2).slice(0, 8000) };
  api.lastFetchAt = Date.now();
  // After 12 hours without Testi's limit, fetch more often again (down to the "Check every" setting)
  if (!api.calmSince) api.calmSince = Date.now();
  else if (Date.now() - api.calmSince >= CALM_MS && api.gapMin > cfg.intervalMin) {
    api.gapMin = Math.max(cfg.intervalMin, Math.round(api.gapMin / 2));
    api.calmSince = Date.now();
    log(`No Testi limit for 12 hours: fresh list now every ${api.gapMin} min`);
  }
  saveApiState();
  return { status: slots.length ? 'found' : 'none', slots, url: `${TESTI}/app` };
}

// ---------- PC watch mode: Testi's page stays open (reloaded on each check with RELOAD_PAGE) ----------
// Testi's page fetches the list only when it loads (or its refresh is tapped); a reload within a
// minute of the last fetch shows its saved copy without asking Testi again.
const watch = { context: null, page: null, last: null, limitUntil: 0, loggedOut: false, fetches: 0, since: Date.now() };
const sinceText = () => `${watch.fetches} fresh list(s) since ${whenText(watch.since)}`;

/** Every slot list Testi's own page fetches: keep it, and check straight away when it changes. */
function onTestiResponse(res) {
  if (!/[?&]method=get-available-tests\b/.test(res.url())) return;
  if (res.status() === 401) { watch.loggedOut = true; return; }
  res.json().then((body) => {
    if (body?.error) {
      const wait = Number(body.error.retryAfterSeconds);
      if (Number.isFinite(wait) && wait > 0) {
        watch.limitUntil = Date.now() + wait * 1000;
        log(`Testi's page reached its refresh limit after ${sinceText()}; next fresh list allowed at ${whenText(watch.limitUntil)}`);
      } else if (/unauth|not signed|login/i.test(body.error.message || '')) watch.loggedOut = true;
      else log(`Testi's page got an error: ${body.error.message || JSON.stringify(body.error).slice(0, 150)}`);
      return;
    }
    const slots = slotsFromApi(body?.result);
    if (!slots) { log(`Testi's page got an answer that is not a list of centres: ${JSON.stringify(body?.result).slice(0, 150)}`); return; }
    const changed = !watch.last || JSON.stringify(watch.last.slots) !== JSON.stringify(slots);
    watch.last = { slots, at: Date.now() };
    watch.limitUntil = 0;
    watch.fetches++;
    log(`Testi's page got a fresh list (${sinceText()})`);
    if (changed && agent.state === 'waiting') { checkNowRequested = true; if (wake) wake(); }
  }).catch(() => {}); // not JSON (e.g. a Cloudflare page): the next check sees the page itself
}

async function closeWatch() {
  const c = watch.context;
  watch.context = null;
  watch.page = null;
  if (c) { await c.close().catch(() => {}); log('Closed the Testi page'); }
}

async function openWatch() {
  await closeWatch();
  try {
    watch.context = await chromium.launchPersistentContext(cfg.profileDir, {
      channel: 'chrome', headless: cfg.headless, viewport: { width: 1280, height: 900 },
    });
  } catch (e) {
    if (/ProcessSingleton|already in use|lock/i.test(e.message)) {
      throw new Error('The Chrome profile is in use. Close the Testi Chrome window and the check will run next time.');
    }
    throw e;
  }
  const context = watch.context;
  context.on('close', () => { if (watch.context === context) { watch.context = null; watch.page = null; } });
  context.on('response', onTestiResponse);
  watch.page = context.pages()[0] || await context.newPage();
  watch.page.on('crash', () => log('The Testi page crashed; it will be opened again at the next check'));
  watch.loggedOut = false; // limitUntil is kept: Testi's wait still applies after a night pause or crash
  log(`Opening ${cfg.appointmentsUrl} (the page is kept open${cfg.reloadPage ? ' and reloaded on each check' : ''})`);
  await watch.page.goto(cfg.appointmentsUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
  for (let i = 0; i < 30 && !watch.last && !watch.loggedOut && !watch.limitUntil; i++) await sleep(1000);
}

async function checkViaWatch() {
  if (!watch.page || watch.page.isClosed()) await openWatch();
  else if (cfg.reloadPage && !(watch.limitUntil > Date.now())) { // while Testi says wait, don't reload
    const before = watch.last?.at || 0;
    await watch.page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
    for (let i = 0; i < 30 && (watch.last?.at || 0) === before && !watch.loggedOut && !(watch.limitUntil > Date.now()); i++) await sleep(1000);
  }
  const page = watch.page;
  const url = page.url();
  if (/just a moment|attention required/i.test(await page.title().catch(() => ''))) return { status: 'blocked', url };
  if (watch.loggedOut || /\/login/i.test(new URL(url).pathname)) {
    await closeWatch(); // the sign-in window needs the same Chrome profile
    watch.last = null;
    return { status: 'logged-out', url };
  }
  const limit = watch.limitUntil > Date.now() ? `; it fetches again at ${whenText(watch.limitUntil)}` : '';
  if (!watch.last) {
    return { status: 'waiting', url, note: limit ? `Testi's page reached its refresh limit${limit}` : 'Waiting for Testi\'s page to load the list' };
  }
  const slots = watch.last.slots;
  return { status: slots.length ? 'found' : 'none', slots, url, note: `Testi's page, list from ${whenText(watch.last.at)}${limit}` };
}

// ---------- the check ----------
async function checkOnce() {
  if (API_MODE) return checkViaApi();
  if (WATCH_MODE) return checkViaWatch();
  let context;
  let browser;
  if (SERVER_MODE) {
    if (!fs.existsSync(SESSION_FILE)) return { status: 'no-session', url: '' };
    browser = await launchHeadless();
    try {
    // A normal Chrome user agent (the headless one says "HeadlessChrome")
    const ua = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version().split('.')[0]}.0.0.0 Safari/537.36`;
    context = await browser.newContext({ storageState: SESSION_FILE, viewport: { width: 1280, height: 900 }, userAgent: ua, locale: 'en-GB', timezoneId: 'Europe/London' });
      // Only text is read: skip images, fonts and media to save memory
      await context.route('**/*', (route) => (['image', 'media', 'font'].includes(route.request().resourceType()) ? route.abort() : route.continue()));
    } catch (e) { await browser.close(); throw e; }
  } else try {
    context = await chromium.launchPersistentContext(cfg.profileDir, {
      channel: 'chrome', // the installed Chrome, so it can read the saved sign-in
      headless: cfg.headless,
      viewport: { width: 1280, height: 900 },
    });
  } catch (e) {
    if (/ProcessSingleton|already in use|lock/i.test(e.message)) {
      throw new Error('The Chrome profile is in use. Close the Testi Chrome window and the check will run next time.');
    }
    throw e;
  }

  try {
    const page = context.pages()[0] || await context.newPage();
    page.on('crash', () => log('The browser page crashed (often too little memory on the server)'));
    log(`Opening ${cfg.appointmentsUrl}`);
    await page.goto(cfg.appointmentsUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500); // let the app render
    // Slow loads: give the slot list up to 15s more to appear (a page with no slots just waits it out)
    if (cfg.apptPattern) {
      await page.waitForFunction(({ p, none }) => {
        const t = document.body ? document.body.innerText : '';
        return new RegExp(p, 'im').test(t) || (none && t.toLowerCase().includes(none.toLowerCase()));
      }, { p: cfg.apptPattern, none: cfg.noApptText }, { timeout: 15000 }).catch(() => {});
    }

    const title = await page.title();
    const bodyText = await page.locator('body').innerText().catch(() => '');

    if (/just a moment|attention required/i.test(title)) return { status: 'blocked', url: page.url() };
    const onLoginPage = /\/login/i.test(new URL(page.url()).pathname)
      || (cfg.loginMarker && bodyText.includes(cfg.loginMarker));
    if (onLoginPage) return { status: 'logged-out', url: page.url() };

    let slots = cfg.apptPattern ? slotsFromText(bodyText) : [];
    if (cfg.apptSel) {
      slots.push(...(await page.locator(cfg.apptSel).allInnerTexts())
        .map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean));
    }
    slots = [...new Set(slots)];
    const noneShown = cfg.noApptText && bodyText.toLowerCase().includes(cfg.noApptText.toLowerCase());
    const found = slots.length > 0 && !noneShown;

    if (args.has('--headed')) { // debug only: local copy of the page, never emailed
      fs.mkdirSync(SHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SHOT_DIR, `debug-${Date.now()}.png`), fullPage: true });
    }
    if (SERVER_MODE) { // keep the refreshed sign-in for the next check
      profileIndex = profileIndex % BROWSER_PROFILES.length; // this setup works: keep it
      const tmp = `${SESSION_FILE}.tmp`;
      await context.storageState({ path: tmp });
      fs.renameSync(tmp, SESSION_FILE);
    }
    return { status: found ? 'found' : 'none', slots, url: page.url() };
  } catch (e) {
    if (SERVER_MODE && isCrash(e)) browserCrashed(browser, 'a check');
    throw e;
  } finally {
    await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

async function runCheck() {
  cfg = loadConfig();
  const state = loadState();
  state.lastCheck = new Date().toISOString();
  try {
    const r = await checkOnce();
    state.consecutiveErrors = 0;
    state.lastStatus = r.status === 'waiting' ? r.note
      : r.status === 'none' ? `No slots listed right now${r.note ? ` (${r.note})` : ''}`
      : r.status === 'found' ? `${r.slots.length} slot(s) listed${r.note ? ` (${r.note})` : ''}`
        : r.status === 'logged-out' ? 'Testi sign-in has expired: please sign in again'
          : r.status === 'no-session' ? 'No Testi sign-in on the server yet: run "npm run export-session" on your PC' : 'Blocked by Cloudflare';

    if (SERVER_MODE && (r.status === 'logged-out' || r.status === 'no-session')) {
      log(r.status === 'no-session' ? 'No Testi sign-in uploaded yet. On your PC run: npm run export-session' : 'Testi signed the server out. On your PC sign in again (npm run login), then run: npm run export-session');
      if (!state.loggedOutNotified) {
        await sendEmail(`${cfg.brandShort} monitor: Testi sign-in needed on the server`,
          `The server monitor ${r.status === 'no-session' ? 'has no Testi sign-in yet' : `was signed out of Testi at ${new Date().toLocaleString()}`}, so checks are paused.\n\n`
          + 'On your PC, in Website2:\n  1. npm run login --prefix apps/slot-booking/monitor   (only if Testi asks you to sign in)\n'
          + '  2. npm run export-session --prefix apps/slot-booking/monitor\n\nChecks resume by themselves once the sign-in is uploaded.',
          { to: cfg.adminTo }).catch((e) => log('Email failed:', e.message));
        state.loggedOutNotified = true;
      }
      saveState(state);
      setState('login-needed');
      agent.lastStatus = state.lastStatus;
      heartbeat();
      if (await waitForNewSession()) state.loggedOutNotified = false; // new sign-in: email again if it also fails
      state.needsLogin = true;
    } else if (r.status === 'logged-out') {
      log('Session expired: you need to sign in again.');
      if (!state.loggedOutNotified) {
        await sendEmail(`${cfg.brandShort} monitor: please sign in to Testi again`,
          `The Testi session expired at ${new Date().toLocaleString()}, so checks are paused.\n\n`
          + (cfg.autoOpenLogin
            ? 'A Chrome window has been opened on the computer running the monitor. Sign in with Google there and close the window.'
            : 'On the computer running the monitor, run:  npm run login'), { to: cfg.adminTo }).catch((e) => log('Email failed:', e.message));
        state.loggedOutNotified = true;
      }
      saveState(state);
      if (cfg.autoOpenLogin && !args.has('--once')) {
        setState('login-needed');
        agent.lastStatus = state.lastStatus;
        heartbeat();
        await openLoginWindow();
        state.loggedOutNotified = false;
      }
      state.needsLogin = true;
    } else if (r.status === 'blocked') {
      throw new Error(API_MODE ? 'Testi\'s Cloudflare protection blocked the request from this server' : 'Cloudflare challenge page shown. Try HEADLESS=false in .env, or a longer interval.');
    } else if (r.status === 'waiting') {
      log(r.note);
    } else {
      state.loggedOutNotified = false;
      state.needsLogin = false;

      if (r.note && r.status !== 'none' && r.slots.every((x) => (state.seenSlots || []).includes(x))) {
        log(`${r.slots.length} slot(s) listed (${r.note})`); // reused list, already handled
        agent.slots = r.slots.map((x) => ({ ...splitSlot(x), isNew: false }));
      } else if (r.status === 'none') {
        log(`No test slots found${r.note ? ` (${r.note})` : ''}`);
        state.seenSlots = [];
        agent.slots = [];
      } else {
        const seen = new Set(state.seenSlots || []);
        const fresh = r.slots.filter((x) => !seen.has(x));
        agent.slots = r.slots.map((x) => ({ ...splitSlot(x), isNew: !seen.has(x) }));
        log(`${r.slots.length} slot(s) listed, ${fresh.length} new`);
        r.slots.forEach((x) => log(`   ${seen.has(x) ? ' ' : '*'} ${x}`));

        if (fresh.length || cfg.repeatAlerts) {
          await sendSlotAlert(r.slots, seen);
          state.lastAlert = new Date().toISOString();
        } else {
          log('No new slots since the last email; not emailing again');
        }
        state.seenSlots = r.slots;
      }
    }
  } catch (err) {
    state.needsLogin = false; // a failed check waits for the normal (backed-off) interval
    state.consecutiveErrors = (state.consecutiveErrors || 0) + 1;
    log(`Check failed (${state.consecutiveErrors} in a row): ${err.message}`);
    state.lastStatus = `Check failed: ${err.message}`;
    if (state.consecutiveErrors === 5) {
      await sendEmail(`${cfg.brandShort} monitor is failing`,
        `The last 5 checks failed. Latest error:\n\n${err.stack || err.message}`, { to: cfg.adminTo }).catch(() => {});
    }
  }
  saveState(state);
  agent.lastCheck = state.lastCheck;
  agent.lastStatus = state.lastStatus;
  agent.consecutiveErrors = state.consecutiveErrors || 0;
  return state;
}

/** Sent on every start (unless a slot alert already went out) so you know the monitor is running. */
async function sendStartedEmail(state) {
  const when = new Date().toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short' });
  const status = state.lastStatus || 'Unknown';
  const text = `${cfg.brand}\n\nDriving test slot monitoring has started (${when}).\n\n`
    + `First check: ${status}\nChecking every ~${cfg.intervalMin} minute(s). You will get an email as soon as a new slot appears.\n`;
  const html = `<div style="background:#f0f2f7;padding:24px 12px"><div style="max-width:640px;margin:0 auto;font-family:Segoe UI,Helvetica,Arial,sans-serif;background:#fff;border:1px solid #e6e9f0;border-radius:12px;overflow:hidden">
  <div style="background:#0b3d91;padding:22px 24px;color:#fff"><div style="font-size:22px;font-weight:800">${esc(cfg.brandShort)}</div><div style="font-size:13px;opacity:.85">${esc(cfg.brand)}</div></div>
  <div style="padding:22px 24px;color:#1b2540">
    <div style="font-size:20px;font-weight:700">Monitoring started &#10003;</div>
    <div style="font-size:13px;color:#55607a;margin-top:4px">${esc(when)}</div>
    <p style="font-size:15px;margin:18px 0 6px"><b>First check:</b> ${esc(status)}</p>
    <p style="font-size:15px;margin:0">Checking every ~${cfg.intervalMin} minute(s). You will get an email as soon as a new slot appears.</p>
  </div>
  <div style="padding:12px 24px 20px;font-size:12px;color:#8a93a8;border-top:1px solid #e6e9f0">&copy; ${new Date().getFullYear()} ${esc(cfg.brand)}</div></div></div>`;
  try {
    await sendEmail(`${cfg.brandShort}: monitoring started - ${status}`, text, { html, to: cfg.adminTo });
    pendingAlerts.push({ at: new Date().toISOString(), type: 'started', to: cfg.adminTo, summary: status });
  } catch (e) {
    log('Could not send the "monitoring started" email:', e.message);
  }
}

// ---------- server mode: sign-in handover ----------
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

/** Server mode: wait until a new sign-in is uploaded (or a check is requested from the admin panel). */
async function waitForNewSession() {
  const before = mtime(SESSION_FILE);
  while (mtime(SESSION_FILE) === before && !checkNowRequested) await waitFor(60000);
  const fresh = mtime(SESSION_FILE) !== before;
  if (fresh) log('New Testi sign-in received');
  return fresh;
}

/** PC: copy the signed-in Testi session from the Chrome profile and upload it to the website. */
async function exportSession() {
  if (!cfg.portalUrl || !cfg.portalToken) throw new Error('Set PORTAL_URL and SLOT_AGENT_TOKEN in .env first');
  if (!fs.existsSync(cfg.profileDir)) throw new Error('No saved sign-in yet. Run: npm run login');
  log('Reading the Testi sign-in from the Chrome profile...');
  let context;
  try {
    context = await chromium.launchPersistentContext(cfg.profileDir, { channel: 'chrome', headless: true });
  } catch (e) {
    if (/ProcessSingleton|already in use|lock/i.test(e.message)) throw new Error('The Chrome profile is in use: stop the monitor / close the Testi Chrome window, then try again.');
    throw e;
  }
  let state;
  try {
    const page = context.pages()[0] || await context.newPage();
    await page.goto(cfg.appointmentsUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const body = await page.locator('body').innerText().catch(() => '');
    if (/\/login/i.test(new URL(page.url()).pathname) || (cfg.loginMarker && body.includes(cfg.loginMarker))) {
      throw new Error('This PC is signed out of Testi. Run: npm run login, sign in, close Chrome, then export again.');
    }
    // Only Testi's own cookies/storage: never upload the Google account sign-in
    const site = new URL(cfg.appointmentsUrl).hostname.split('.').slice(-2).join('.');
    const ours = (host) => { host = host.replace(/^\./, ''); return host === site || host.endsWith(`.${site}`); };
    const full = await context.storageState();
    state = {
      cookies: full.cookies.filter((c) => ours(c.domain)),
      origins: full.origins.filter((o) => ours(new URL(o.origin).hostname)),
    };
    if (!state.cookies.length && !state.origins.length) throw new Error(`No ${site} sign-in found in the Chrome profile`);
  } finally {
    await context.close();
  }
  const res = await fetch(new URL('/api/slot-booking/agent/session', portalUrls()[0]), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.portalToken}` },
    body: JSON.stringify({ storageState: state, host: os.hostname() }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Upload failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  log(`Testi sign-in uploaded to ${portalUrls()[0]} (${state.cookies.length} ${new URL(cfg.appointmentsUrl).hostname} cookies; Google sign-in not included). The server monitor will use it from its next check.`);
}

// ---------- server mode: Testi sign-in by email code (from the admin panel) ----------
let loginSession = null;    // { browser, context, page, email, timer } while waiting for the code
let loginBusy = false;      // a login step is running: checks wait
let fastReports = null;
const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;

function setLogin(state, message, extra = {}) {
  agent.login = { state, message, at: new Date().toISOString(), ...extra };
  log(`Testi sign-in: ${message}`);
  heartbeat();
}

/** Report every 3s while a sign-in is in progress, so the admin page responds quickly. */
function fastReporting(on) {
  if (on && !fastReports) fastReports = setInterval(heartbeat, 3000);
  if (!on && fastReports) { clearInterval(fastReports); fastReports = null; }
}

async function closeLoginSession() {
  if (!loginSession) return;
  clearTimeout(loginSession.timer);
  const { browser } = loginSession;
  loginSession = null;
  await browser.close().catch(() => {});
}

async function handleLoginCommand(cmd) {
  if (!SERVER_MODE) { setLogin('error', 'Email-code sign-in is for the server monitor; on the PC use: npm run login'); return; }
  if (API_MODE && cmd.action !== 'cancel') {
    setLogin('error', 'Signing in needs a browser, which this server cannot run. On your PC: sign in to Testi (npm run login), then upload it with: npm run export-session');
    return;
  }
  if (loginBusy && cmd.action !== 'cancel') { setLogin(agent.login.state, 'Still working on the previous step, please wait'); return; }
  loginBusy = true;
  fastReporting(true);
  try {
    if (cmd.action === 'cancel') { await closeLoginSession(); setLogin('idle', 'Sign-in cancelled'); return; }
    if (cmd.action === 'send') await loginSendCode(cmd.email);
    else if (cmd.action === 'code') await loginEnterCode(cmd.code);
  } catch (e) {
    setLogin(loginSession ? 'code-sent' : 'error', `Failed: ${e.message.split('\n')[0]}`, loginSession ? { email: loginSession.email } : {});
  } finally {
    loginBusy = false;
    if (!loginSession) fastReporting(false);
  }
}

async function loginSendCode(email) {
  await closeLoginSession();
  setLogin('working', `Opening the Testi sign-in page for ${email}…`, { email });
  const browser = await launchHeadless();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-GB', timezoneId: 'Europe/London',
      userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version().split('.')[0]}.0.0.0 Safari/537.36` });
    const page = await context.newPage();
    await page.goto(cfg.loginUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    if (/just a moment|attention required/i.test(await page.title())) throw new Error('Testi showed a Cloudflare check to the server');
    const emailBox = page.locator('#login-email, input[type=email]').first();
    await emailBox.waitFor({ state: 'visible', timeout: 20000 });
    await emailBox.fill(email);
    // "Send code" stays disabled until the Cloudflare check on the page passes
    setLogin('working', 'Waiting for the Cloudflare check on the Testi sign-in page…', { email });
    const passed = await page.waitForFunction(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /send code/i.test(x.innerText));
      return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true';
    }, null, { timeout: 45000 }).then(() => true).catch(() => false);
    if (!passed) throw new Error("Testi's Cloudflare check did not pass for the server's browser, so Send code stayed disabled. Use npm run export-session on your PC instead.");
    await page.getByRole('button', { name: /send code/i }).first().click();
    // The page then asks for the code
    await page.waitForFunction(() => /code/i.test(document.body.innerText) && [...document.querySelectorAll('input')].some((i) => i.offsetParent && i.type !== 'email'),
      null, { timeout: 30000 }).catch(() => {});
    const errText = await page.locator('[role=alert], .error, .text-red-500').first().innerText({ timeout: 1000 }).catch(() => '');
    if (errText && /invalid|error|try again|too many/i.test(errText)) throw new Error(errText.trim().slice(0, 200));
    loginSession = { browser, context, page, email, timer: setTimeout(() => { closeLoginSession(); setLogin('idle', 'Sign-in timed out (no code entered within 10 minutes)'); fastReporting(false); }, LOGIN_TIMEOUT_MS) };
    setLogin('code-sent', `Testi has emailed a 6-digit code to ${email}. Enter it here.`, { email });
  } catch (e) {
    if (isCrash(e)) browserCrashed(browser, 'the Testi sign-in');
    if (!loginSession) await browser.close().catch(() => {});
    throw e;
  }
}

async function loginEnterCode(code) {
  if (!loginSession) throw new Error('No sign-in in progress: request a new code first');
  const { page, context, email } = loginSession;
  setLogin('working', 'Entering the code on Testi…', { email });
  const boxes = page.locator('input:visible:not([type=email]):not([type=hidden]):not([type=checkbox])');
  const n = await boxes.count();
  if (!n) throw new Error('Could not find the code box on the Testi page');
  if (n === 1) await boxes.first().fill(code);
  else { await boxes.first().click(); await page.keyboard.type(code, { delay: 80 }); } // one box per digit
  // Some pages submit by themselves; otherwise press the button
  await page.waitForTimeout(1500);
  if (/\/login/i.test(new URL(page.url()).pathname)) {
    const btn = page.getByRole('button', { name: /verify|continue|sign in|log in|submit/i }).first();
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((x) => /verify|continue/i.test(x.innerText) && !x.disabled), null, { timeout: 5000 }).catch(() => {});
    if (await btn.count()) await btn.click().catch(() => {});
    else await page.keyboard.press('Enter').catch(() => {});
  }
  // Signed in once the page leaves /login and the login text is gone
  const ok = await page.waitForFunction((marker) => !/\/login/i.test(location.pathname) && !(marker && document.body.innerText.includes(marker)),
    cfg.loginMarker, { timeout: 30000 }).then(() => true).catch(() => false);
  if (!ok) {
    const text = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
    const hint = (text.match(/[^.]*(invalid|incorrect|expired|wrong)[^.]*/i) || [])[0];
    throw new Error(hint ? hint.trim().slice(0, 200) : 'Testi did not accept the code. Check it and try again, or request a new code.');
  }
  await page.waitForTimeout(2000);
  const tmp = `${SESSION_FILE}.tmp`;
  await context.storageState({ path: tmp });
  fs.renameSync(tmp, SESSION_FILE);
  await closeLoginSession();
  setLogin('done', `Signed in to Testi as ${email}. Checks start now.`, { email });
  checkNowRequested = true;
  if (wake) wake();
}

// ---------- quiet hours ----------
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };

/**
 * Milliseconds until quiet hours end, or 0 if it is not quiet hours now. Handles windows that cross
 * midnight. Times are UK time (DVSA's hours), whatever time zone the server runs in.
 */
function msUntilQuietEnd(now = new Date()) {
  if (!cfg.quietStart || !cfg.quietEnd) return 0;
  const start = toMin(cfg.quietStart);
  const end = toMin(cfg.quietEnd);
  const [h, m, s] = now.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour12: false }).split(':').map(Number);
  const cur = (h % 24) * 60 + m;
  const quiet = start <= end ? cur >= start && cur < end : cur >= start || cur < end;
  if (!quiet) return 0;
  const mins = (end - cur + 1440) % 1440 || 1440;
  return mins * 60000 - s * 1000;
}


// ---------- main ----------
(async () => {
  if (args.has('--login')) { await openLoginWindow(); return; }
  if (args.has('--export-session')) { await exportSession(); return; }
  if (args.has('--preview-card')) { // render the branded image only, no email
    const file = await renderSlotCard(['Greenham: Monday 17 May 2027 8:00am', 'Greenham: Wednesday 19 May 2027 2:22pm',
      'Greenham: Monday 24 May 2027 8:00am'], new Set(['Greenham: Monday 24 May 2027 8:00am']));
    log(`Preview saved: ${file}`);
    return;
  }
  if (args.has('--test-email')) {
    validate();
    if (args.has('--sample')) {
      await sendSlotAlert(['Greenham: Monday 17 May 2027 8:00am', 'Greenham: Wednesday 19 May 2027 2:22pm'],
        new Set(['Greenham: Wednesday 19 May 2027 2:22pm']));
    } else {
      await sendEmail(`${cfg.brandShort}: test email`, `Email settings work. Alerts from ${cfg.brand} will come to this address.`);
    }
    return;
  }

  validate();
  if (!SERVER_MODE && !fs.existsSync(cfg.profileDir)) {
    log('No saved sign-in yet. Opening the login window first.');
    await openLoginWindow();
  }
  if (args.has('--once')) { await runCheck(); await closeWatch(); setState('stopped'); await heartbeat(); return; }

  if (SERVER_MODE) {
    log(`Server mode: using the uploaded Testi sign-in (${SESSION_FILE})`);
    if (API_MODE) log('Checking through Testi\'s data request (no browser needed)');
    else { logEnvironment(); await browserSelfTest(); }
  }
  if (WATCH_MODE) {
    log(cfg.reloadPage
      ? `Watch mode: Testi's page stays open and is reloaded every ~${cfg.intervalMin} min (not while Testi says to wait)`
      : 'Watch mode: Testi\'s page is opened once and left open; the monitor reads the lists it fetches and never reloads it');
  }
  log(`Monitoring ${cfg.appointmentsUrl} every ~${cfg.intervalMin} min, paused ${cfg.quietStart}-${cfg.quietEnd}. Press Ctrl+C to stop.`);
  // A fresh start (the very first run, or "Start monitor" pressed after Stop) sends the "started" email
  // and, with ALERT_ON_START, emails the current slots. Redeploys, restarts and crashes just resume.
  const resuming = !(process.env.MONITOR_FRESH === '1' || !loadState().everStarted);
  if (!resuming) { const st = loadState(); st.everStarted = new Date().toISOString(); saveState(st); }
  if (resuming) log('Resuming: only new slots will be emailed');
  if (cfg.alertOnStart && !resuming) { // forget what was emailed before, so the first check emails the current slots
    const st = loadState(); st.seenSlots = []; saveState(st);
    log('ALERT_ON_START: the first check will email all current slots');
  }
  const shutdown = async () => {
    log('Stopping...');
    setState('stopped');
    await closeLoginSession().catch(() => {});
    await closeWatch();
    await Promise.race([heartbeat(), sleep(6000)]);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown); // Stop monitor from the admin page

  if (cfg.portalUrl && cfg.portalToken) {
    log(`Reporting to the admin panel at ${cfg.portalUrl}`);
    await heartbeat();
    setInterval(heartbeat, 10000); // commands from the admin panel arrive within ~10s
  }

  let first = true;
  let nextCheckAt = Date.now(); // first check straight away
  let lastCheckEnd = 0;
  let backoff = 1;
  let intervalUsed = cfg.intervalMin;
  for (;;) {
    cfg = loadConfig();
    const force = checkNowRequested;

    if (cfg.paused && !force) {
      if (agent.state !== 'paused') { log('Paused from the admin panel'); setState('paused'); heartbeat(); }
      await closeWatch(); // a page left open would keep fetching
      await waitFor(5 * 60000);
      continue;
    }
    const quietMs = msUntilQuietEnd();
    if (quietMs && !force) {
      if (agent.state !== 'quiet') {
        log(`Night pause (${cfg.quietStart}-${cfg.quietEnd}): no checks. Resuming at ${new Date(Date.now() + quietMs).toLocaleString()}`);
        setState('quiet', Date.now() + quietMs);
        heartbeat();
      }
      await closeWatch();
      await waitFor(quietMs);
      if (!msUntilQuietEnd()) log('Night pause over: resuming checks');
      continue;
    }
    if (cfg.intervalMin !== intervalUsed && lastCheckEnd) { // interval changed while waiting
      nextCheckAt = lastCheckEnd + cfg.intervalMin * 60000 * backoff;
      intervalUsed = cfg.intervalMin;
      log(`Interval is now ${cfg.intervalMin} min; next check at ${new Date(nextCheckAt).toLocaleTimeString()}`);
    }
    if (!force && Date.now() < nextCheckAt) {
      setState('waiting', nextCheckAt);
      await waitFor(nextCheckAt - Date.now());
      continue;
    }

    while (loginBusy || loginSession) await sleep(2000); // one browser at a time during a sign-in
    checkNowRequested = false;
    setState('checking');
    heartbeat();
    const alertBefore = loadState().lastAlert;
    const state = await runCheck();
    if (first) {
      first = false;
      if (state.lastAlert === alertBefore && !resuming) await sendStartedEmail(state); // no slot email went out
    }
    lastCheckEnd = Date.now();
    if (state.needsLogin) { // just signed in again: check straight away, once
      state.needsLogin = false;
      saveState(state);
      nextCheckAt = Date.now();
      continue;
    }

    backoff = Math.min(2 ** Math.max(0, (state.consecutiveErrors || 0) - 1), 8);
    intervalUsed = cfg.intervalMin;
    const waitMs = cfg.intervalMin * 60000 * backoff * (0.8 + Math.random() * 0.4);
    nextCheckAt = Date.now() + waitMs;
    log(`Next check in ${(waitMs / 60000).toFixed(1)} min`);
    setState('waiting', nextCheckAt);
    heartbeat();
  }
})().catch((e) => { console.error(e); process.exit(1); });
