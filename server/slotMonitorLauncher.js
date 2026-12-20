/**
 * Starts the Slot Booking monitor (apps/slot-booking/monitor) together with the website,
 * and restarts it if it crashes.
 *
 * Two modes:
 *   - PC (local development): the monitor uses its own .env and the signed-in Chrome profile.
 *   - Server (NODE_ENV=production, or SLOT_MONITOR_MODE=server): headless Chromium with the
 *     Testi sign-in uploaded from the PC ("npm run export-session"), and the website's own
 *     email settings. Needs SLOT_MONITOR_AUTOSTART=true.
 *
 * Settings:
 *   SLOT_MONITOR_AUTOSTART  blank = on locally, off in production; true = always; false = never
 *   SLOT_MONITOR_MODE       pc | server (default: server in production, pc otherwise)
 *   SLOT_MONITOR_TZ         time zone for the night pause in server mode (default Europe/London)
 *   SLOT_MONITOR_DIR        the monitor folder (default apps/slot-booking/monitor)
 *   CHECK_METHOD            server mode: blank = read Testi without a browser; browser = headless Chromium
 *
 * If another monitor (e.g. the PC) is already reporting, this one waits and takes over
 * once that one has been silent for 90 seconds.
 */
import fs from 'fs';
import os from 'os';
import { spawn } from 'child_process';
import { createRequire } from 'module';
import { dirname, join, resolve } from 'path';
import dotenv from 'dotenv';

const ONLINE_WINDOW_MS = 90 * 1000;
const STABLE_RUN_MS = 5 * 60 * 1000; // a run this long resets the restart backoff
const RECHECK_MS = 2 * 60 * 1000;

/** Shown on the admin page (Slot Booking), so problems are visible without server logs. */
function reportLauncher(dataDir, info) {
  const file = join(dataDir, 'slot-booking.json');
  try {
    let d = {};
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* new file */ }
    d.launcher = { ...info, host: os.hostname(), at: new Date().toISOString() };
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(d, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  } catch (e) {
    console.error('[slot-monitor] Could not record launcher status:', e.message);
  }
}

export function startSlotMonitor({ rootDir, dataDir = join(rootDir, 'data'), port }) {
  const notStarted = (message) => {
    console.log(`[slot-monitor] Not started: ${message}`);
    reportLauncher(dataDir, { state: 'not-started', message });
  };
  const autostart = (process.env.SLOT_MONITOR_AUTOSTART || '').trim().toLowerCase();
  const production = process.env.NODE_ENV === 'production';
  if (autostart === 'false') return notStarted('SLOT_MONITOR_AUTOSTART is false');
  if (production && autostart !== 'true') {
    return notStarted(`SLOT_MONITOR_AUTOSTART is "${autostart}" on this server; set it to true and restart to run the monitor here`);
  }
  const modeSetting = (process.env.SLOT_MONITOR_MODE || '').trim().toLowerCase();
  const serverMode = modeSetting ? modeSetting === 'server' : production;

  const dir = resolve(rootDir, (process.env.SLOT_MONITOR_DIR || '').trim() || join('apps', 'slot-booking', 'monitor'));
  const script = join(dir, 'src', 'monitor.js');
  if (!fs.existsSync(script)) return notStarted(`${script} not found (set SLOT_MONITOR_DIR)`);
  // The monitor needs Playwright: its own install (PC) or the website's playwright-core (server)
  const req = createRequire(script);
  const hasPlaywright = ['playwright', 'playwright-core'].some((m) => { try { req.resolve(m); return true; } catch { return false; } });
  if (!hasPlaywright) return notStarted(`Playwright is not installed (run "npm install" in ${serverMode ? rootDir : dir}, then restart)`);
  const env = { ...process.env };
  if (serverMode) {
    // No .env of its own on the server: use the website's settings (SMTP etc.)
    env.MONITOR_MODE = 'server';
    env.SESSION_FILE = join(dataDir, 'slot-booking-session.json');
    env.TZ = (process.env.SLOT_MONITOR_TZ || '').trim() || 'Europe/London';
    // The app may sit behind Hostinger's front end and not be reachable on its port from inside,
    // so the monitor also gets the public address and switches to it if the local one fails
    const publicUrl = publicSiteUrl();
    env.PORTAL_URL = [`http://127.0.0.1:${port}`, publicUrl].filter(Boolean).join(',');
  } else {
    // The monitor reads its own .env; don't hand it the website's values (SMTP settings etc.)
    try {
      for (const key of Object.keys(dotenv.parse(fs.readFileSync(join(rootDir, '.env'))))) delete env[key];
    } catch { /* no website .env */ }
    delete env.MONITOR_MODE;
    env.PORTAL_URL = `http://localhost:${port}`;
  }
  if (process.env.SLOT_AGENT_TOKEN) env.SLOT_AGENT_TOKEN = process.env.SLOT_AGENT_TOKEN;

  let child = null;
  let stopping = false;
  let delay = 5000;
  let waitingLogged = false;
  const recent = []; // last lines the monitor printed, shown on the admin page
  let lastProgress = 0;

  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (chunk) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        out.write(`[slot-monitor] ${line}\n`);
        recent.push(line.slice(0, 300));
        if (recent.length > 15) recent.shift();
        // While running, refresh the admin page's status box with the latest output (at most every 20s)
        if (child && Date.now() - lastProgress > 20000) {
          lastProgress = Date.now();
          reportLauncher(dataDir, { state: 'running', mode: serverMode ? 'server' : 'pc', message: `Running in ${serverMode ? 'server' : 'PC'} mode; latest output below`, output: recent.slice() });
        }
      }
    });
  };

  // Only one monitor per data folder, even when the host runs several copies of the app
  const lockFile = join(dataDir, 'slot-monitor.lock');
  let haveLock = false;
  const acquireLock = () => {
    if (haveLock) return true;
    try {
      const st = fs.statSync(lockFile);
      if (Date.now() - st.mtimeMs < ONLINE_WINDOW_MS) return false; // another copy holds it
      fs.unlinkSync(lockFile); // stale: its owner stopped
    } catch { /* no lock yet */ }
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, host: os.hostname() }), { flag: 'wx' });
      haveLock = true;
      setInterval(() => { try { const t = new Date(); fs.utimesSync(lockFile, t, t); } catch { /* ignore */ } }, 30000).unref();
      return true;
    } catch {
      return false; // another copy took it first
    }
  };

  // Stop / Start from the admin page: a flag in the shared data file
  const wantStopped = () => { try { return !!JSON.parse(fs.readFileSync(join(dataDir, 'slot-booking.json'), 'utf8')).monitorStopped; } catch { return false; } };
  let pending = null; // a scheduled launch
  const schedule = (ms) => { clearTimeout(pending); pending = setTimeout(() => { pending = null; launch(); }, ms); pending.unref?.(); };
  let reportedStopped = false;
  let launches = 0;
  let adminStart = false; // the next launch follows "Start monitor" on the admin page

  const launch = () => {
    if (stopping || child) return;
    if (wantStopped()) {
      if (!reportedStopped) reportLauncher(dataDir, { state: 'stopped', message: 'Stopped from the admin page. Press Start monitor to run it again.' });
      reportedStopped = true;
      return; // the watcher below starts it when the flag is cleared
    }
    reportedStopped = false;
    if (!acquireLock()) {
      console.log(`[slot-monitor] Another copy of the website (pid ${readLockPid(lockFile)}) runs the monitor; checking again in 2 min`);
      schedule(RECHECK_MS);
      return;
    }
    const other = otherMonitorOnline(dataDir);
    if (other) {
      if (!waitingLogged) {
        console.log(`[slot-monitor] Waiting: a monitor on ${other} is already reporting; this one starts when it stops`);
        reportLauncher(dataDir, { state: 'waiting', message: `A monitor on ${other} is already reporting; the server monitor starts when it stops` });
      }
      waitingLogged = true;
      schedule(RECHECK_MS);
      return;
    }
    waitingLogged = false;
    const startedAt = Date.now();
    // After a Stop/Start or a crash the monitor resumes: no "alert all current slots" / "started" emails
    // "Start monitor" counts as a fresh start (the monitor emails "started"); redeploys and restarts resume quietly
    child = spawn(process.execPath, [script], { cwd: dir, env: { ...env, MONITOR_RESUME: launches++ > 0 ? '1' : '', MONITOR_FRESH: adminStart ? '1' : '' }, windowsHide: true });
    adminStart = false;
    console.log(`[slot-monitor] Started in ${serverMode ? 'server' : 'PC'} mode (pid ${child.pid})`);
    reportLauncher(dataDir, { state: 'started', mode: serverMode ? 'server' : 'pc', message: `Started in ${serverMode ? 'server' : 'PC'} mode` });
    pipe(child.stdout, process.stdout);
    pipe(child.stderr, process.stderr);
    child.on('error', (e) => {
      console.error(`[slot-monitor] Could not start: ${e.message}`);
      reportLauncher(dataDir, { state: 'error', message: `Could not start: ${e.message}` });
    });
    child.on('exit', (code, signal) => {
      child = null;
      if (stopping) return;
      if (wantStopped()) {
        console.log('[slot-monitor] Stopped from the admin page');
        reportLauncher(dataDir, { state: 'stopped', message: 'Stopped from the admin page. Press Start monitor to run it again.' });
        reportedStopped = true;
        return;
      }
      if (Date.now() - startedAt > STABLE_RUN_MS) delay = 5000;
      console.log(`[slot-monitor] Exited (${signal || `code ${code}`}); restarting in ${delay / 1000}s`);
      reportLauncher(dataDir, { state: 'crashed', message: `Monitor stopped (${signal || `exit code ${code}`}); restarting in ${Math.round(delay / 1000)}s`, output: recent.slice() });
      schedule(delay);
      delay = Math.min(delay * 2, 10 * 60 * 1000);
    });
  };

  const stop = () => {
    stopping = true;
    if (child) child.kill();
    if (haveLock) { try { fs.unlinkSync(lockFile); } catch { /* ignore */ } haveLock = false; }
  };
  // Every 10s: stop the monitor when the admin page asks, start it again when allowed
  setInterval(() => {
    if (stopping) return;
    const stopped = wantStopped();
    if (stopped && child) { console.log('[slot-monitor] Stopping (requested from the admin page)'); child.kill('SIGTERM'); }
    else if (!stopped && !child && !pending && reportedStopped) { delay = 5000; adminStart = true; launch(); }
  }, 10000).unref();

  process.on('exit', stop);
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  // Server mode: make sure Playwright's headless Chromium is downloaded (the host's build may skip
  // install scripts). Runs as the app's own user, so it lands where the monitor looks; quick if present.
  const ensureBrowser = () => new Promise((done) => {
    if (!serverMode) return done();
    if ((process.env.CHECK_METHOD || "").trim().toLowerCase() !== "browser") return done(); // the monitor reads Testi without a browser
    let cli;
    // cli.js is not in the packages' exports map, so locate it next to package.json
    for (const m of ['playwright-core', 'playwright']) {
      try { cli = join(dirname(req.resolve(`${m}/package.json`)), 'cli.js'); break; } catch { /* try next */ }
    }
    if (!cli || !fs.existsSync(cli)) return done();
    console.log('[slot-monitor] Checking the headless browser (downloads once, ~100 MB)...');
    reportLauncher(dataDir, { state: 'installing', message: 'Checking / downloading the headless browser (first time only, can take a few minutes)' });
    const out = [];
    const p = spawn(process.execPath, [cli, 'install', '--only-shell', 'chromium'], { cwd: dir, env, windowsHide: true });
    const keep = (c) => { for (const l of String(c).split(/\r?\n/)) if (l.trim()) { out.push(l.slice(0, 300)); if (out.length > 15) out.shift(); } };
    p.stdout.on('data', keep);
    p.stderr.on('data', keep);
    p.on('error', (e) => { out.push(e.message); });
    p.on('close', (code) => {
      if (code === 0) console.log('[slot-monitor] Headless browser ready');
      else {
        console.error(`[slot-monitor] Headless browser download failed (code ${code})`);
        reportLauncher(dataDir, { state: 'error', message: `Headless browser download failed (exit code ${code}); the monitor will start anyway and report check errors`, output: out });
      }
      done();
    });
  });

  // Give the server a moment to accept the monitor's first report
  setTimeout(() => ensureBrowser().then(() => launch()), 2000).unref();
}

function readLockPid(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).pid; } catch { return '?'; }
}

/** The site's public address: SLOT_MONITOR_PORTAL_URL, DOMAIN, or the first https CORS_ORIGIN. */
function publicSiteUrl() {
  const explicit = (process.env.SLOT_MONITOR_PORTAL_URL || '').trim();
  if (explicit) return explicit;
  const domain = (process.env.DOMAIN || '').trim();
  if (domain && !/localhost|127\.0\.0\.1/.test(domain)) return /^https?:\/\//.test(domain) ? domain : `https://${domain}`;
  return (process.env.CORS_ORIGIN || '').split(',').map((o) => o.trim()).find((o) => /^https:\/\//.test(o)) || '';
}

/** Host name of another monitor that reported in the last 90 seconds, or null. */
function otherMonitorOnline(dataDir) {
  try {
    const { status = {} } = JSON.parse(fs.readFileSync(join(dataDir, 'slot-booking.json'), 'utf8'));
    const seen = status.lastSeen ? Date.parse(status.lastSeen) : 0;
    if (status.state === 'stopped' || Date.now() - seen >= ONLINE_WINDOW_MS) return null;
    if (status.mode === 'server' && status.host === os.hostname()) return null; // this server's previous run
    return status.host || 'another machine';
  } catch {
    return null;
  }
}
