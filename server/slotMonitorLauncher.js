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
 *
 * If another monitor (e.g. the PC) is already reporting, this one waits and takes over
 * once that one has been silent for 90 seconds.
 */
import fs from 'fs';
import os from 'os';
import { spawn } from 'child_process';
import { createRequire } from 'module';
import { join, resolve } from 'path';
import dotenv from 'dotenv';

const ONLINE_WINDOW_MS = 90 * 1000;
const STABLE_RUN_MS = 5 * 60 * 1000; // a run this long resets the restart backoff
const RECHECK_MS = 2 * 60 * 1000;

export function startSlotMonitor({ rootDir, port }) {
  const autostart = (process.env.SLOT_MONITOR_AUTOSTART || '').trim().toLowerCase();
  const production = process.env.NODE_ENV === 'production';
  if (autostart === 'false') return;
  if (production && autostart !== 'true') {
    console.log('[slot-monitor] Not started in production (set SLOT_MONITOR_AUTOSTART=true to run it on this server)');
    return;
  }
  const modeSetting = (process.env.SLOT_MONITOR_MODE || '').trim().toLowerCase();
  const serverMode = modeSetting ? modeSetting === 'server' : production;

  const dir = resolve(rootDir, (process.env.SLOT_MONITOR_DIR || '').trim() || join('apps', 'slot-booking', 'monitor'));
  const script = join(dir, 'src', 'monitor.js');
  if (!fs.existsSync(script)) {
    console.log(`[slot-monitor] Not started: ${script} not found (set SLOT_MONITOR_DIR)`);
    return;
  }
  // The monitor needs Playwright: its own install (PC) or the website's playwright-core (server)
  const req = createRequire(script);
  const hasPlaywright = ['playwright', 'playwright-core'].some((m) => { try { req.resolve(m); return true; } catch { return false; } });
  if (!hasPlaywright) {
    console.log(`[slot-monitor] Not started: Playwright is not installed (run "npm install" in ${serverMode ? rootDir : dir})`);
    return;
  }

  const dataDir = join(rootDir, 'data');
  const env = { ...process.env };
  if (serverMode) {
    // No .env of its own on the server: use the website's settings (SMTP etc.)
    env.MONITOR_MODE = 'server';
    env.SESSION_FILE = join(dataDir, 'slot-booking-session.json');
    env.TZ = (process.env.SLOT_MONITOR_TZ || '').trim() || 'Europe/London';
    env.PORTAL_URL = `http://127.0.0.1:${port}`;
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

  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (chunk) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) if (line.trim()) out.write(`[slot-monitor] ${line}\n`);
    });
  };

  const launch = () => {
    if (stopping) return;
    const other = otherMonitorOnline(dataDir);
    if (other) {
      if (!waitingLogged) console.log(`[slot-monitor] Waiting: a monitor on ${other} is already reporting; this one starts when it stops`);
      waitingLogged = true;
      setTimeout(launch, RECHECK_MS).unref();
      return;
    }
    waitingLogged = false;
    const startedAt = Date.now();
    child = spawn(process.execPath, [script], { cwd: dir, env, windowsHide: true });
    console.log(`[slot-monitor] Started in ${serverMode ? 'server' : 'PC'} mode (pid ${child.pid})`);
    pipe(child.stdout, process.stdout);
    pipe(child.stderr, process.stderr);
    child.on('error', (e) => console.error(`[slot-monitor] Could not start: ${e.message}`));
    child.on('exit', (code, signal) => {
      child = null;
      if (stopping) return;
      if (Date.now() - startedAt > STABLE_RUN_MS) delay = 5000;
      console.log(`[slot-monitor] Exited (${signal || `code ${code}`}); restarting in ${delay / 1000}s`);
      setTimeout(launch, delay).unref();
      delay = Math.min(delay * 2, 10 * 60 * 1000);
    });
  };

  const stop = () => {
    stopping = true;
    if (child) child.kill();
  };
  process.on('exit', stop);
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  // Give the server a moment to accept the monitor's first report
  setTimeout(launch, 2000).unref();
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
