/**
 * SLOT BOOKING admin app - server side.
 *
 * The slot monitor runs on a PC (it needs Chrome signed in to Testi) and reports
 * here every ~30 seconds with a shared token (SLOT_AGENT_TOKEN). The admin panel
 * reads that status and changes settings / sends commands, which the monitor
 * picks up on its next report.
 *
 *   POST /api/slot-booking/agent/report      monitor -> server (Bearer token)
 *   GET  /api/admin/slot-booking             admin: everything
 *   PUT  /api/admin/slot-booking/settings    admin: save settings
 *   POST /api/admin/slot-booking/command     admin: pause | resume | check-now
 */
import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import { join } from 'path';

const ONLINE_WINDOW_MS = 90 * 1000;
const MAX_LOG = 300;
const MAX_ALERTS = 50;

const DEFAULT_SETTINGS = {
  paused: false,
  intervalMin: 2,
  quietStart: '23:58',
  quietEnd: '06:00',
  emailTo: '',
  adminEmail: '',
  companyName: 'Mcharv Techlabs Private Limited',
  companyShortName: 'Mcharv Techlabs',
  bookUrl: 'https://driverpracticaltest.dvsa.gov.uk/application',
  changeUrl: 'https://driverpracticaltest.dvsa.gov.uk/login',
  repeatAlerts: false,
  alertOnStart: true
};

export function createSlotBookingRouter({ verifyAdmin, dataDir }) {
  const router = express.Router();
  const file = join(dataDir, 'slot-booking.json');

  const load = () => {
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      return { settings: { ...DEFAULT_SETTINGS }, settingsSeeded: false, status: {}, log: [], alerts: [], commands: {}, ...d };
    } catch {
      return { settings: { ...DEFAULT_SETTINGS }, settingsSeeded: false, status: {}, log: [], alerts: [], commands: {} };
    }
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
      agentTokenConfigured: !!process.env.SLOT_AGENT_TOKEN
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
    else return res.status(400).json({ error: 'Unknown action' });
    d.settingsSeeded = true;
    save(d);
    res.json({ success: true, settings: d.settings, pendingCommands: d.commands });
  });

  return router;
}
