/**
 * Starts the Slot Booking monitor (apps/slot-booking/monitor) together with the website,
 * and restarts it if it crashes.
 *
 * Skipped when:
 *   - SLOT_MONITOR_AUTOSTART=false, or NODE_ENV=production without SLOT_MONITOR_AUTOSTART=true
 *     (the monitor needs Chrome signed in to Testi, so it runs on a PC, not the live host)
 *   - the monitor folder or its node_modules is missing
 *   - a monitor already reported in during the last 90 seconds (it was started by hand)
 *
 * SLOT_MONITOR_DIR: the monitor folder; default is apps/slot-booking/monitor.
 */
import fs from 'fs';
import { spawn } from 'child_process';
import { join, resolve } from 'path';
import dotenv from 'dotenv';

const ONLINE_WINDOW_MS = 90 * 1000;
const STABLE_RUN_MS = 5 * 60 * 1000; // a run this long resets the restart backoff

export function startSlotMonitor({ rootDir, port }) {
  const autostart = (process.env.SLOT_MONITOR_AUTOSTART || '').trim().toLowerCase();
  if (autostart === 'false') return;
  if (process.env.NODE_ENV === 'production' && autostart !== 'true') {
    console.log('[slot-monitor] Not started in production (set SLOT_MONITOR_AUTOSTART=true to force)');
    return;
  }

  const dir = resolve(rootDir, (process.env.SLOT_MONITOR_DIR || '').trim() || join('apps', 'slot-booking', 'monitor'));
  const script = join(dir, 'src', 'monitor.js');
  if (!fs.existsSync(script)) {
    console.log(`[slot-monitor] Not started: ${script} not found (set SLOT_MONITOR_DIR)`);
    return;
  }
  if (!fs.existsSync(join(dir, 'node_modules'))) {
    console.log(`[slot-monitor] Not started: run "npm install" in ${dir} first`);
    return;
  }
  if (monitorAlreadyOnline(rootDir)) {
    console.log('[slot-monitor] Not started: a monitor is already reporting to this site');
    return;
  }

  // The child must not inherit the website's own .env values (SMTP settings etc.);
  // the monitor reads its own .env.
  const env = { ...process.env };
  try {
    for (const key of Object.keys(dotenv.parse(fs.readFileSync(join(rootDir, '.env'))))) delete env[key];
  } catch { /* no website .env */ }
  env.PORTAL_URL = `http://localhost:${port}`;
  if (process.env.SLOT_AGENT_TOKEN) env.SLOT_AGENT_TOKEN = process.env.SLOT_AGENT_TOKEN;

  let child = null;
  let stopping = false;
  let delay = 5000;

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
    const startedAt = Date.now();
    child = spawn(process.execPath, [script], { cwd: dir, env, windowsHide: true });
    console.log(`[slot-monitor] Started (pid ${child.pid}) from ${dir}`);
    pipe(child.stdout, process.stdout);
    pipe(child.stderr, process.stderr);
    child.on('error', (e) => console.error(`[slot-monitor] Could not start: ${e.message}`));
    child.on('exit', (code, signal) => {
      child = null;
      if (stopping) return;
      if (Date.now() - startedAt > STABLE_RUN_MS) delay = 5000;
      console.log(`[slot-monitor] Exited (${signal || `code ${code}`}); restarting in ${delay / 1000}s`);
      setTimeout(() => { if (!stopping) launch(); }, delay).unref();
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

function monitorAlreadyOnline(rootDir) {
  try {
    const d = JSON.parse(fs.readFileSync(join(rootDir, 'data', 'slot-booking.json'), 'utf8'));
    const seen = d.status?.lastSeen ? Date.parse(d.status.lastSeen) : 0;
    return d.status?.state !== 'stopped' && Date.now() - seen < ONLINE_WINDOW_MS;
  } catch {
    return false;
  }
}
