/**
 * SLOT BOOKING admin app - server side.
 *
 * The slot monitor runs on a PC (it needs Chrome signed in to Testi) and reports
 * here every ~30 seconds with a shared token (SLOT_AGENT_TOKEN). The admin panel
 * reads that status and changes settings / sends commands, which the monitor
 * picks up on its next report.
 *
 *   POST /api/slot-booking/agent/report      monitor -> server (Bearer token)
 *   POST /api/slot-booking/agent/session     PC -> server: Testi sign-in for the server-side monitor (Bearer token)
 *   GET  /api/admin/slot-booking             admin: everything
 *   PUT  /api/admin/slot-booking/settings    admin: save settings
 *   POST /api/admin/slot-booking/command     admin: pause | resume | check-now
 *   POST /api/admin/slot-booking/login       admin: sign the server monitor in to Testi by email code
 *                                            { action: 'send', email } | { action: 'code', code } | { action: 'cancel' }
 */
import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import { join } from 'path';

const ONLINE_WINDOW_MS = 90 * 1000;
const MAX_LOG = 300;
const MAX_ALERTS = 50;

// Slot alerts always go to these addresses, plus any added in the admin panel
const ALWAYS_EMAIL_TO = ['mahesh3122@gmail.com', 'harshithabp798@gmail.com'];
const withAlwaysTo = (list) => {
  const all = [...ALWAYS_EMAIL_TO, ...String(list || '').split(',')].map((x) => x.trim()).filter(Boolean);
  return [...new Map(all.map((x) => [x.toLowerCase(), x])).values()].join(', ');
};

const DEFAULT_SETTINGS = {
  paused: false,
  intervalMin: 2,
  quietStart: '23:40', // DVSA's change-booking service is closed 23:40-06:00
  quietEnd: '06:00',
  emailTo: '',
  adminEmail: '',
  companyName: 'Mcharv Techlabs Private Limited',
  companyShortName: 'Mcharv Techlabs',
  bookUrl: 'https://driverpracticaltest.dvsa.gov.uk/application',
  changeUrl: 'https://driverpracticaltest.dvsa.gov.uk/login',
  licenceNumber: '', // shown in slot alerts and used by the "Autofill DVSA" bookmark
  bookingRef: '',
  repeatAlerts: false,
  alertOnStart: true
};

export function createSlotBookingRouter({ verifyAdmin, dataDir }) {
  const router = express.Router();
  const file = join(dataDir, 'slot-booking.json');
  const sessionFile = join(dataDir, 'slot-booking-session.json'); // read by the monitor in server mode

  const load = () => {
    let d;
    try {
      d = { settings: { ...DEFAULT_SETTINGS }, settingsSeeded: false, status: {}, log: [], alerts: [], commands: {}, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
    } catch {
      d = { settings: { ...DEFAULT_SETTINGS }, settingsSeeded: false, status: {}, log: [], alerts: [], commands: {} };
    }
    d.settings = { ...DEFAULT_SETTINGS, ...d.settings, emailTo: withAlwaysTo(d.settings?.emailTo) };
    // The old default pause began at 23:58; DVSA's change service closes at 23:40, so checks after that are wasted
    if (d.settings.quietStart === '23:58') d.settings.quietStart = '23:40';
    return d;
  };
  const save = (d) => {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
    fs.renameSync(tmp, file);
  };

  const requireAdmin = (req, res, next) => {
    if (!verifyAdmin(req)) return res.status(401).json({ error: 'Admin authentication required' });
    next();
  };

  const requireAgent = (req, res, next) => {
    const expected = process.env.SLOT_AGENT_TOKEN || '';
    if (!expected) return res.status(503).json({ error: 'SLOT_AGENT_TOKEN is not set on the server' });
    const got = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const a = Buffer.from(got);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Invalid agent token' });
    next();
  };

  // ---------- validation ----------
  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const EMAILS = /^\s*[^\s@,]+@[^\s@,]+\.[^\s@,]+(\s*,\s*[^\s@,]+@[^\s@,]+\.[^\s@,]+)*\s*$/;
  const URL_RE = /^https?:\/\/\S+$/i;

  function cleanSettings(input, current) {
    const s = { ...current };
    const errors = [];
    const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);

    if ('intervalMin' in input) {
      const n = Number(input.intervalMin);
      if (!Number.isFinite(n) || n < 1 || n > 120) errors.push('Interval must be between 1 and 120 minutes');
      else s.intervalMin = Math.round(n * 10) / 10;
    }
    for (const k of ['quietStart', 'quietEnd']) {
      if (k in input) {
        const v = str(input[k], 5);
        if (v && !TIME.test(v)) errors.push(`${k === 'quietStart' ? 'Pause from' : 'Resume at'} must be HH:MM (24h)`);
        else s[k] = v;
      }
    }
    if (!!s.quietStart !== !!s.quietEnd) errors.push('Set both night pause times, or leave both empty');
    for (const k of ['emailTo', 'adminEmail']) {
      if (k in input) {
        const v = str(input[k], 500);
        if (v && !EMAILS.test(v)) errors.push(`${k === 'emailTo' ? 'Alert recipients' : 'Admin email'}: enter valid email addresses, separated by commas`);
        else s[k] = v;
      }
    }
    for (const k of ['companyName', 'companyShortName']) {
      if (k in input) {
        const v = str(input[k], 120);
        if (!v) errors.push('Company names cannot be empty');
        else s[k] = v;
      }
    }
    for (const k of ['bookUrl', 'changeUrl']) {
      if (k in input) {
        const v = str(input[k], 500);
        if (!URL_RE.test(v)) errors.push(`${k === 'bookUrl' ? 'Booking link' : 'Change slot link'} must start with http:// or https://`);
        else s[k] = v;
      }
    }
    if ('licenceNumber' in input) {
      const v = str(input.licenceNumber, 30).replace(/\s+/g, '').toUpperCase();
      if (v && !/^[A-Z0-9]{16}$/.test(v)) errors.push('Driving licence number: 16 letters and numbers, as on the licence card');
      else s.licenceNumber = v;
    }
    if ('bookingRef' in input) {
      const v = str(input.bookingRef, 30).replace(/\s+/g, '');
      if (v && !/^\d{6,12}$/.test(v)) errors.push('Test booking reference: the number from the DVSA booking email (usually 8 digits)');
      else s.bookingRef = v;
    }
    for (const k of ['repeatAlerts', 'alertOnStart', 'paused']) {
      if (k in input) s[k] = !!input[k];
    }
    return { settings: s, errors };
  }

  // ---------- monitor -> server ----------
  router.post('/api/slot-booking/agent/report', requireAgent, (req, res) => {
    const d = load();
    const { status = {}, logs = [], alerts = [], config } = req.body || {};

    // First contact: take the PC's current settings as the starting point
    if (!d.settingsSeeded && config && typeof config === 'object') {
      d.settings = cleanSettings(config, d.settings).settings;
      d.settingsSeeded = true;
    }

    d.status = { ...status, lastSeen: new Date().toISOString() };
    // The monitor's view of a Testi email-code sign-in; a newer request from the admin page wins until picked up
    if (status.login && !(d.login?.state === 'requested' && d.commands?.login)) d.login = status.login;
    if (Array.isArray(logs) && logs.length) {
      d.log = [...d.log, ...logs.slice(-MAX_LOG).map((l) => ({ t: String(l.t || ''), m: String(l.m || '').slice(0, 1000) }))].slice(-MAX_LOG);
    }
    if (Array.isArray(alerts) && alerts.length) {
      d.alerts = [...alerts.slice(-MAX_ALERTS), ...d.alerts].slice(0, MAX_ALERTS);
    }

    const commands = { ...d.commands };
    d.commands = {}; // delivered
    save(d);
    res.json({ settings: d.settings, commands });
  });

  // The PC exports its Testi sign-in (cookies + local storage) so the monitor can run on this server
  router.post('/api/slot-booking/agent/session', requireAgent, (req, res) => {
    const st = req.body?.storageState;
    if (!st || !Array.isArray(st.cookies) || !Array.isArray(st.origins)) {
      return res.status(400).json({ error: 'storageState with cookies and origins is required' });
    }
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = `${sessionFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ cookies: st.cookies, origins: st.origins }), { mode: 0o600 });
    fs.renameSync(tmp, sessionFile);
    const d = load();
    d.sessionUploadedAt = new Date().toISOString();
    d.sessionFrom = String(req.body?.host || '').slice(0, 100);
    d.log = [...d.log, { t: new Date().toLocaleString(), m: `Testi sign-in uploaded${d.sessionFrom ? ` from ${d.sessionFrom}` : ''} for the server monitor` }].slice(-MAX_LOG);
    save(d);
    res.json({ ok: true, cookies: st.cookies.length });
  });

  // ---------- admin ----------
  router.get('/api/admin/slot-booking', requireAdmin, (req, res) => {
    const d = load();
    const lastSeen = d.status.lastSeen ? Date.parse(d.status.lastSeen) : 0;
    res.json({
      settings: d.settings,
      status: { ...d.status, online: Date.now() - lastSeen < ONLINE_WINDOW_MS },
      alerts: d.alerts,
      log: d.log.slice(-150),
      pendingCommands: d.commands,
      agentTokenConfigured: !!process.env.SLOT_AGENT_TOKEN,
      sessionUploadedAt: d.sessionUploadedAt || null,
      serverSession: fs.existsSync(sessionFile),
      launcher: d.launcher || null,
      login: d.login || null,
      monitorStopped: !!d.monitorStopped
    });
  });

  router.put('/api/admin/slot-booking/settings', requireAdmin, (req, res) => {
    const d = load();
    const { settings, errors } = cleanSettings(req.body || {}, d.settings);
    if (errors.length) return res.status(400).json({ error: errors.join('. ') });
    d.settings = settings;
    d.settingsSeeded = true;
    save(d);
    res.json({ success: true, settings });
  });

  router.post('/api/admin/slot-booking/command', requireAdmin, (req, res) => {
    const action = req.body?.action;
    const d = load();
    if (action === 'pause') d.settings.paused = true;
    else if (action === 'resume') d.settings.paused = false;
    else if (action === 'check-now') d.commands.checkNow = true;
    else if (action === 'clear-log') d.log = [];
    else if (action === 'stop-monitor') d.monitorStopped = true;   // the launcher ends the monitor within ~10s
    else if (action === 'start-monitor') d.monitorStopped = false; // ...and starts it again
    else return res.status(400).json({ error: 'Unknown action' });
    d.settingsSeeded = true;
    save(d);
    res.json({ success: true, settings: d.settings, pendingCommands: d.commands });
  });

  // Testi sign-in by email code, carried out by the server monitor's browser
  router.post('/api/admin/slot-booking/login', requireAdmin, (req, res) => {
    const { action } = req.body || {};
    const d = load();
    if (action === 'send') {
      const email = String(req.body.email || '').trim().slice(0, 160);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter the email address of your Testi account' });
      d.commands.login = { action: 'send', email, id: crypto.randomUUID() };
      d.login = { state: 'requested', email, message: 'Asking the server to request a sign-in code from Testi…', at: new Date().toISOString() };
    } else if (action === 'code') {
      const code = String(req.body.code || '').replace(/\s/g, '');
      if (!/^\d{4,8}$/.test(code)) return res.status(400).json({ error: 'Enter the code from the Testi email (digits only)' });
      d.commands.login = { action: 'code', code, id: crypto.randomUUID() };
      d.login = { ...(d.login || {}), state: 'requested', message: 'Sending the code to Testi…', at: new Date().toISOString() };
    } else if (action === 'cancel') {
      d.commands.login = { action: 'cancel', id: crypto.randomUUID() };
      d.login = { state: 'idle', message: 'Sign-in cancelled', at: new Date().toISOString() };
    } else {
      return res.status(400).json({ error: 'Unknown action' });
    }
    save(d);
    res.json({ success: true, login: d.login });
  });

  return router;
}
