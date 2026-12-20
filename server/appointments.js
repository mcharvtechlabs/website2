/**
 * APPOINTMENTS - personal appointment manager (server side).
 *
 *   GET    /api/admin/appointments                 admin: appointments + settings
 *   POST   /api/admin/appointments                 admin: create
 *   PUT    /api/admin/appointments/:id             admin: edit (also status changes)
 *   DELETE /api/admin/appointments/:id             admin: delete
 *   POST   /api/admin/appointments/:id/remind      admin: email a reminder now
 *   POST/PUT/DELETE /api/admin/appointments-customers[/:id]   admin: customer list
 *   POST/PUT/DELETE /api/admin/appointments-services[/:id]    admin: service list
 *   PUT    /api/admin/appointments-settings        admin: save settings
 *   POST   /api/admin/appointments-settings/test   admin: send a test email
 *   POST   /api/admin/appointments-settings/calendar-link  admin: new calendar feed link
 *   GET    /api/appointments/calendar/:token.ics   calendar feed (secret link) that
 *                                                  Google Calendar subscribes to
 *
 * Emails go to the owner (settings.notifyEmail) and, when the appointment has
 * "notifyCustomer" set and an email address, to the customer too.
 * A timer checks every minute and sends reminders at the configured offsets.
 *
 * The browser sends startAt (the absolute time of date + time in the owner's
 * time zone) and its time zone, so reminders fire correctly whatever time zone
 * the server runs in.
 *
 * Payments: each appointment has an amount and a paid flag (with method and
 * paid date). Google Calendar: emails carry an "Add to Google Calendar"
 * button, and Settings gives a secret feed link that Google Calendar can
 * subscribe to, so every appointment shows up there and stays in step.
 */
import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import { join } from 'path';

const REMINDER_CHOICES = [10080, 2880, 1440, 240, 120, 60, 30, 15]; // minutes before
const STATUSES = ['scheduled', 'completed', 'cancelled'];
const PAYMENT_METHODS = ['', 'cash', 'upi', 'card', 'bank', 'other'];
const METHOD_LABELS = { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank transfer', other: 'Other' };

const DEFAULT_SETTINGS = {
  notifyEmail: '',
  reminderOffsets: [1440, 60],
  timeZone: 'Asia/Kolkata',
  businessName: 'Mcharv Techlabs',
  countryCode: '91', // added to local phone numbers for WhatsApp links
  currency: '₹'
};

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const newToken = () => crypto.randomBytes(18).toString('base64url');
const validTz = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };

export function createAppointmentsRouter({ verifyAdmin, dataDir, sendEmail }) {
  const router = express.Router();
  const file = join(dataDir, 'appointments.json');

  const load = () => {
    let d;
    try {
      d = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      d = {};
    }
    d = { appointments: [], ...d, settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) } };
    let changed = false;
    if (!d.settings.calendarToken) { d.settings.calendarToken = newToken(); changed = true; }
    // Older files had no customer/service lists: build them from the appointments
    if (!Array.isArray(d.customers) || !Array.isArray(d.services)) {
      d.customers = Array.isArray(d.customers) ? d.customers : [];
      d.services = Array.isArray(d.services) ? d.services : [];
      for (const a of d.appointments) linkCustomer(d, a);
      for (const a of d.appointments) linkService(d, a);
      if (d.appointments.length) changed = true; // keep the new ids stable
    }
    if (changed) save(d);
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

  const ownerEmail = (settings) =>
    settings.notifyEmail || process.env.CONTACT_EMAIL || process.env.MAIL_FROM || process.env.SMTP_USER || '';

  // ---------- customers & services ----------
  const norm = (s) => String(s || '').trim().toLowerCase();
  const digits = (s) => String(s || '').replace(/\D/g, '').slice(-10);

  function cleanCustomer(b, existing = {}) {
    const c = {
      name: str(b.name ?? existing.name, 120),
      phone: str(b.phone ?? existing.phone, 30),
      email: str(b.email ?? existing.email, 160),
      notes: str(b.notes ?? existing.notes, 2000)
    };
    const errors = [];
    if (!c.name) errors.push('Customer name is required');
    if (c.email && !isEmail(c.email)) errors.push('Email is not valid');
    if (c.phone && !/^[+\d][\d\s()-]{5,}$/.test(c.phone)) errors.push('Phone number is not valid');
    return { c, errors };
  }

  function cleanService(b, existing = {}) {
    const price = b.price ?? existing.price ?? '';
    const s = {
      name: str(b.name ?? existing.name, 120),
      durationMin: Number(b.durationMin ?? existing.durationMin ?? 30),
      price: price === '' || price === null ? '' : Number(price),
      notes: str(b.notes ?? existing.notes, 2000)
    };
    const errors = [];
    if (!s.name) errors.push('Service name is required');
    if (!Number.isFinite(s.durationMin) || s.durationMin < 5 || s.durationMin > 1440) s.durationMin = 30;
    if (s.price !== '' && (!Number.isFinite(s.price) || s.price < 0)) errors.push('Price is not valid');
    return { s, errors };
  }

  // Find the appointment's customer (by id, then phone, then name) or add a new one
  function linkCustomer(d, a) {
    let c = a.customerId && d.customers.find((x) => x.id === a.customerId);
    if (!c && digits(a.customerPhone).length >= 6) c = d.customers.find((x) => digits(x.phone) === digits(a.customerPhone) && norm(x.name) === norm(a.customerName));
    if (!c) c = d.customers.find((x) => norm(x.name) === norm(a.customerName) && (!a.customerPhone || !x.phone || digits(x.phone) === digits(a.customerPhone)));
    if (!c) {
      c = { id: crypto.randomUUID(), name: a.customerName, phone: a.customerPhone || '', email: a.customerEmail || '', notes: '', createdAt: new Date().toISOString() };
      d.customers.push(c);
    } else {
      // Fill in contact details the list didn't have yet
      if (!c.phone && a.customerPhone) c.phone = a.customerPhone;
      if (!c.email && a.customerEmail) c.email = a.customerEmail;
    }
    a.customerId = c.id;
  }

  function linkService(d, a) {
    let s = d.services.find((x) => norm(x.name) === norm(a.service));
    if (!s) {
      s = { id: crypto.randomUUID(), name: a.service, durationMin: a.durationMin || 30, price: '', notes: '', createdAt: new Date().toISOString() };
      d.services.push(s);
    }
    a.serviceId = s.id;
  }

  const byName = (x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' });

  // ---------- validation ----------
  function clean(body, existing = {}) {
    const a = {
      customerName: str(body.customerName ?? existing.customerName, 120),
      customerPhone: str(body.customerPhone ?? existing.customerPhone, 30),
      customerEmail: str(body.customerEmail ?? existing.customerEmail, 160),
      service: str(body.service ?? existing.service, 120),
      date: str(body.date ?? existing.date, 10),
      time: str(body.time ?? existing.time, 5),
      durationMin: Number(body.durationMin ?? existing.durationMin ?? 30),
      location: str(body.location ?? existing.location, 200),
      notes: str(body.notes ?? existing.notes, 2000),
      status: str(body.status ?? existing.status ?? 'scheduled', 20),
      notifyCustomer: Boolean(body.notifyCustomer ?? existing.notifyCustomer ?? false),
      startAt: str(body.startAt ?? existing.startAt, 40),
      customerId: str(body.customerId !== undefined ? body.customerId : existing.customerId, 40),
      timeZone: str(body.timeZone ?? existing.timeZone, 60),
      amount: body.amount !== undefined ? body.amount : existing.amount ?? '',
      paid: Boolean(body.paid ?? existing.paid ?? false),
      paymentMethod: str(body.paymentMethod ?? existing.paymentMethod ?? '', 10),
      paidAt: str(body.paidAt ?? existing.paidAt ?? '', 40)
    };
    const errors = [];
    if (a.amount === '' || a.amount === null) a.amount = '';
    else {
      a.amount = Math.round(Number(a.amount) * 100) / 100;
      if (!Number.isFinite(a.amount) || a.amount < 0) errors.push('Amount is not valid');
    }
    if (!PAYMENT_METHODS.includes(a.paymentMethod)) a.paymentMethod = 'other';
    if (!a.paid) { a.paymentMethod = ''; a.paidAt = ''; }
    else if (!a.paidAt || Number.isNaN(Date.parse(a.paidAt))) a.paidAt = new Date().toISOString();
    if (!a.customerName) errors.push('Customer name is required');
    if (!a.service) errors.push('Service is required');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date)) errors.push('Date is required');
    if (!/^\d{2}:\d{2}$/.test(a.time)) errors.push('Time is required');
    if (a.customerEmail && !isEmail(a.customerEmail)) errors.push('Customer email is not valid');
    if (a.customerPhone && !/^[+\d][\d\s()-]{5,}$/.test(a.customerPhone)) errors.push('Phone number is not valid');
    if (!Number.isFinite(a.durationMin) || a.durationMin < 5 || a.durationMin > 1440) a.durationMin = 30;
    if (!STATUSES.includes(a.status)) a.status = 'scheduled';
    if (Number.isNaN(Date.parse(a.startAt))) errors.push('Date/time could not be read');
    else a.startAt = new Date(a.startAt).toISOString();
    if (!validTz(a.timeZone)) a.timeZone = '';
    return { a, errors };
  }

  // Reminders whose time has already passed are marked as sent, so creating an
  // appointment for 2 hours from now does not fire the "1 day before" one.
  function markPassedReminders(a, offsets) {
    const start = Date.parse(a.startAt);
    a.remindersSent = offsets.filter((m) => Date.now() >= start - m * 60000);
  }

  // ---------- email ----------
  const when = (a, settings) => {
    const tz = a.timeZone || settings.timeZone;
    const d = new Date(a.startAt);
    try {
      return d.toLocaleString('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
    } catch {
      return `${a.date} ${a.time}`;
    }
  };

  const until = (a) => {
    const mins = Math.round((Date.parse(a.startAt) - Date.now()) / 60000);
    if (mins <= 0) return 'now';
    if (mins < 60) return `in ${mins} min`;
    const h = Math.round(mins / 60);
    if (h < 48) return `in ${h} hour${h === 1 ? '' : 's'}`;
    return `in ${Math.round(h / 24)} days`;
  };

  const money = (n, settings) =>
    n === '' || n === null || n === undefined ? '' : `${settings.currency || ''}${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const paymentLine = (a, settings) => {
    if (a.amount === '' || a.amount === undefined) return a.paid ? 'Paid' : '';
    return `${money(a.amount, settings)} - ${a.paid ? `Paid${a.paymentMethod ? ` (${METHOD_LABELS[a.paymentMethod]})` : ''}` : 'Not paid yet'}`;
  };
  const icsTime = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  // forOwner: include contact details and payment (the owner's own copy)
  const eventDetails = (a, settings, forOwner = true) => [
    forOwner && a.customerPhone && `Phone: ${a.customerPhone}`,
    forOwner && a.customerEmail && `Email: ${a.customerEmail}`,
    paymentLine(a, settings) && `Payment: ${paymentLine(a, settings)}`,
    a.notes
  ].filter(Boolean).join('\n');

  const eventTitle = (a, forOwner = true) => (forOwner ? `${a.service} - ${a.customerName}` : a.service);

  /** "Add to Google Calendar" link: opens Google Calendar with the event filled in */
  function googleLink(a, settings, forOwner = true) {
    const end = Date.parse(a.startAt) + a.durationMin * 60000;
    const q = new URLSearchParams({
      action: 'TEMPLATE',
      text: forOwner ? eventTitle(a) : `${a.service} - ${settings.businessName}`,
      dates: `${icsTime(a.startAt)}/${icsTime(end)}`,
      details: eventDetails(a, settings, forOwner)
    });
    if (a.location) q.set('location', a.location);
    return `https://calendar.google.com/calendar/render?${q}`;
  }

  const icsEsc = (s) => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  // Lines longer than 75 bytes are folded, as the calendar format requires
  const fold = (line) => {
    const out = [];
    let cur = '';
    for (const ch of line) {
      if (Buffer.byteLength(cur + ch) > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
      cur += ch;
    }
    out.push(cur);
    return out.join('\r\n ');
  };

  function vevent(a, settings, { cancelled = false, forOwner = true } = {}) {
    const end = Date.parse(a.startAt) + a.durationMin * 60000;
    return [
      'BEGIN:VEVENT',
      `UID:${a.id}@appointments`,
      `DTSTAMP:${icsTime(a.updatedAt || Date.now())}`,
      `LAST-MODIFIED:${icsTime(a.updatedAt || Date.now())}`,
      `DTSTART:${icsTime(a.startAt)}`,
      `DTEND:${icsTime(end)}`,
      `SUMMARY:${icsEsc((cancelled ? 'Cancelled: ' : '') + eventTitle(a, forOwner))}`,
      a.location ? `LOCATION:${icsEsc(a.location)}` : '',
      `DESCRIPTION:${icsEsc(eventDetails(a, settings, forOwner))}`,
      cancelled ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED',
      'END:VEVENT'
    ].filter(Boolean).map(fold);
  }

  function ics(a, settings, method = 'REQUEST', forOwner = true) {
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mcharv Techlabs//Appointments//EN', `METHOD:${method}`,
      ...vevent(a, settings, { cancelled: method === 'CANCEL', forOwner }),
      'END:VCALENDAR', ''
    ].join('\r\n');
  }

  function emailHtml(heading, intro, a, settings, accent = '#D4A032', { forOwner = true, calendar = true } = {}) {
    const rows = [
      ['Customer', a.customerName],
      ['Service', a.service],
      ['When', when(a, settings)],
      ['Duration', `${a.durationMin} min`],
      a.location && ['Location', a.location],
      a.customerPhone && ['Phone', a.customerPhone],
      a.customerEmail && ['Email', a.customerEmail],
      paymentLine(a, settings) && ['Payment', paymentLine(a, settings)],
      a.notes && ['Notes', a.notes]
    ].filter(Boolean);
    const button = calendar
      ? `<p style="margin:22px 0 0;"><a href="${esc(googleLink(a, settings, forOwner))}" style="display:inline-block;background:#1a73e8;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 18px;border-radius:6px;">&#128197; Add to Google Calendar</a></p>
<p style="margin:8px 0 0;color:#7a8a9a;font-size:12px;">Using another calendar? Open the attached appointment.ics file.</p>`
      : '';
    return `<!DOCTYPE html><html><body style="margin:0;background:#f4f1ea;font-family:Arial,Helvetica,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e5dfd2;">
<tr><td style="background:#0C1E35;padding:18px 24px;color:#F0BE56;font-size:13px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;">${esc(settings.businessName)}</td></tr>
<tr><td style="padding:24px;border-top:4px solid ${accent};">
<h1 style="margin:0 0 8px;font-size:22px;color:#0C1E35;">${esc(heading)}</h1>
<p style="margin:0 0 18px;color:#4a5a6a;font-size:15px;line-height:1.5;">${esc(intro)}</p>
<table width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
${rows.map(([k, v]) => `<tr><td style="padding:8px 0;color:#7a8a9a;width:110px;vertical-align:top;border-bottom:1px solid #f0ece4;">${esc(k)}</td><td style="padding:8px 0;color:#0C1E35;font-weight:bold;border-bottom:1px solid #f0ece4;white-space:pre-wrap;">${esc(v)}</td></tr>`).join('')}
</table>
${button}
</td></tr></table></td></tr></table></body></html>`;
  }

  const emailText = (intro, a, settings, { forOwner = true, calendar = true } = {}) => `${intro}\n\n` + [
    `Customer: ${a.customerName}`,
    `Service:  ${a.service}`,
    `When:     ${when(a, settings)}`,
    `Duration: ${a.durationMin} min`,
    a.location && `Location: ${a.location}`,
    a.customerPhone && `Phone:    ${a.customerPhone}`,
    a.customerEmail && `Email:    ${a.customerEmail}`,
    paymentLine(a, settings) && `Payment:  ${paymentLine(a, settings)}`,
    a.notes && `Notes:    ${a.notes}`
  ].filter(Boolean).join('\n') + (calendar ? `\n\nAdd to Google Calendar: ${googleLink(a, settings, forOwner)}` : '');

  /** kind: created | updated | cancelled | deleted | reminder */
  async function notify(kind, a, settings) {
    const owner = ownerEmail(settings);
    const toCustomer = a.notifyCustomer && a.customerEmail;
    const label = `${a.service} - ${a.customerName}`;
    const w = when(a, settings);

    const owners = {
      created: [`New appointment: ${label}`, 'New appointment', `Booked for ${w}.`, '#3DD68C'],
      updated: [`Appointment changed: ${label}`, 'Appointment updated', `Now on ${w}.`, '#6FB7FF'],
      cancelled: [`Appointment cancelled: ${label}`, 'Appointment cancelled', `The appointment on ${w} is cancelled.`, '#FF6B6B'],
      deleted: [`Appointment deleted: ${label}`, 'Appointment deleted', `The appointment on ${w} was deleted.`, '#FF6B6B'],
      reminder: [`Reminder: ${label} ${until(a)}`, `Reminder: ${until(a)}`, `You have an appointment ${until(a)} (${w}).`, '#D4A032']
    };
    const customers = {
      created: [`Appointment confirmed: ${a.service}`, 'Your appointment is confirmed', `Hi ${a.customerName}, your appointment is booked for ${w}.`, '#3DD68C'],
      updated: [`Appointment changed: ${a.service}`, 'Your appointment has changed', `Hi ${a.customerName}, your appointment is now on ${w}.`, '#6FB7FF'],
      cancelled: [`Appointment cancelled: ${a.service}`, 'Your appointment is cancelled', `Hi ${a.customerName}, your appointment on ${w} has been cancelled.`, '#FF6B6B'],
      deleted: [`Appointment cancelled: ${a.service}`, 'Your appointment is cancelled', `Hi ${a.customerName}, your appointment on ${w} has been cancelled.`, '#FF6B6B'],
      reminder: [`Reminder: ${a.service} ${until(a)}`, 'Appointment reminder', `Hi ${a.customerName}, this is a reminder of your appointment ${until(a)} (${w}).`, '#D4A032']
    };

    const method = kind === 'cancelled' || kind === 'deleted' ? 'CANCEL' : 'REQUEST';
    const calendar = method !== 'CANCEL'; // no "Add to Google Calendar" on cancellations
    const attach = (forOwner) => kind === 'reminder' ? [] : [{ filename: 'appointment.ics', content: ics(a, settings, method, forOwner), contentType: `text/calendar; method=${method}` }];
    const ownerOpts = { forOwner: true, calendar };
    const customerOpts = { forOwner: false, calendar };
    const sends = [];
    const sent = [];
    if (owner) {
      const [subject, heading, intro, accent] = owners[kind];
      sends.push(sendEmail({ to: owner, subject, text: emailText(intro, a, settings, ownerOpts), html: emailHtml(heading, intro, a, settings, accent, ownerOpts), attachments: attach(true) }).then(() => sent.push(owner)));
    }
    if (toCustomer) {
      const [subject, heading, intro, accent] = customers[kind];
      sends.push(sendEmail({ to: a.customerEmail, subject, text: emailText(intro, a, settings, customerOpts), html: emailHtml(heading, intro, a, settings, accent, customerOpts), attachments: attach(false) }).then(() => sent.push(a.customerEmail)));
    }
    const results = await Promise.allSettled(sends);
    const failed = results.filter((r) => r.status === 'rejected').map((r) => r.reason?.message || String(r.reason));
    if (failed.length) console.error(`[appointments] ${kind} email failed: ${failed.join('; ')}`);
    return { sent, failed };
  }

  // Run emails after responding, so a slow mail server doesn't block the page
  const notifyLater = (kind, a, settings) => { notify(kind, a, settings).catch((e) => console.error('[appointments]', e)); };

  // ---------- reminders ----------
  let checking = false;
  async function checkReminders() {
    if (checking) return;
    checking = true;
    try {
      const d = load();
      const offsets = d.settings.reminderOffsets;
      const due = [];
      for (const a of d.appointments) {
        if (a.status !== 'scheduled') continue;
        const start = Date.parse(a.startAt);
        if (Date.now() >= start) continue;
        const sentList = a.remindersSent || [];
        // Several offsets due at once (e.g. server was off): send one reminder, mark them all
        const dueNow = offsets.filter((m) => !sentList.includes(m) && Date.now() >= start - m * 60000);
        if (dueNow.length) due.push({ id: a.id, offsets: dueNow });
      }
      if (!due.length) return;

      // Mark first so a crash can't cause repeated emails
      for (const { id, offsets: o } of due) {
        const a = d.appointments.find((x) => x.id === id);
        a.remindersSent = [...new Set([...(a.remindersSent || []), ...o])];
      }
      save(d);
      for (const { id } of due) {
        const a = d.appointments.find((x) => x.id === id);
        const r = await notify('reminder', a, d.settings);
        if (r.sent.length) console.log(`[appointments] Reminder sent for ${a.service} - ${a.customerName} to ${r.sent.join(', ')}`);
      }
    } catch (e) {
      console.error('[appointments] reminder check failed:', e.message);
    } finally {
      checking = false;
    }
  }
  setInterval(checkReminders, 60 * 1000).unref();
  setTimeout(checkReminders, 10 * 1000).unref();

  // ---------- routes ----------
  router.get('/api/admin/appointments', requireAdmin, (req, res) => {
    const d = load();
    d.appointments.sort((x, y) => Date.parse(x.startAt) - Date.parse(y.startAt));
    d.customers.sort(byName);
    d.services.sort(byName);
    res.json({ ...d, reminderChoices: REMINDER_CHOICES, ownerEmail: ownerEmail(d.settings) });
  });

  // Calendar feed for Google Calendar ("From URL"). The secret token is the
  // only protection, like Google's own "secret address in iCal format".
  router.get('/api/appointments/calendar/:token.ics', (req, res) => {
    const d = load();
    const a = Buffer.from(String(req.params.token));
    const b = Buffer.from(d.settings.calendarToken);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(404).send('Not found');
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mcharv Techlabs//Appointments//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      fold(`X-WR-CALNAME:${icsEsc(`${d.settings.businessName} appointments`)}`),
      'X-PUBLISHED-TTL:PT1H', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H'
    ];
    for (const appt of d.appointments) lines.push(...vevent(appt, d.settings, { cancelled: appt.status === 'cancelled' }));
    lines.push('END:VCALENDAR', '');
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': 'inline; filename="appointments.ics"' });
    res.send(lines.join('\r\n'));
  });

  router.post('/api/admin/appointments-settings/calendar-link', requireAdmin, (req, res) => {
    const d = load();
    d.settings.calendarToken = newToken();
    save(d);
    res.json({ settings: d.settings });
  });

  router.post('/api/admin/appointments', requireAdmin, (req, res) => {
    const d = load();
    const { a, errors } = clean(req.body || {});
    if (errors.length) return res.status(400).json({ error: errors.join('. ') });
    const now = new Date().toISOString();
    const appt = { id: crypto.randomUUID(), ...a, createdAt: now, updatedAt: now };
    markPassedReminders(appt, d.settings.reminderOffsets);
    linkCustomer(d, appt);
    linkService(d, appt);
    d.appointments.push(appt);
    save(d);
    res.status(201).json({ appointment: appt });
    if (appt.status === 'scheduled') notifyLater('created', appt, d.settings);
  });

  router.put('/api/admin/appointments/:id', requireAdmin, (req, res) => {
    const d = load();
    const i = d.appointments.findIndex((x) => x.id === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'Appointment not found' });
    const old = d.appointments[i];
    const { a, errors } = clean(req.body || {}, old);
    if (errors.length) return res.status(400).json({ error: errors.join('. ') });

    const appt = { ...old, ...a, updatedAt: new Date().toISOString() };
    const moved = appt.startAt !== old.startAt;
    const reopened = old.status !== 'scheduled' && appt.status === 'scheduled';
    if (moved || reopened) markPassedReminders(appt, d.settings.reminderOffsets);
    if (appt.customerName !== old.customerName || appt.customerPhone !== old.customerPhone || appt.customerId !== old.customerId) linkCustomer(d, appt);
    if (appt.service !== old.service || !appt.serviceId) linkService(d, appt);
    d.appointments[i] = appt;
    save(d);
    res.json({ appointment: appt });

    if (appt.status === 'cancelled' && old.status !== 'cancelled') notifyLater('cancelled', appt, d.settings);
    else if (reopened) notifyLater('created', appt, d.settings);
    else if (appt.status === 'scheduled') {
      const details = ['customerName', 'service', 'startAt', 'durationMin', 'location'].some((k) => appt[k] !== old[k]);
      if (details) notifyLater('updated', appt, d.settings);
    }
  });

  router.delete('/api/admin/appointments/:id', requireAdmin, (req, res) => {
    const d = load();
    const i = d.appointments.findIndex((x) => x.id === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'Appointment not found' });
    const [appt] = d.appointments.splice(i, 1);
    save(d);
    res.json({ ok: true });
    const notifyDelete = String(req.query.notify ?? 'true') !== 'false';
    if (notifyDelete && appt.status === 'scheduled' && Date.parse(appt.startAt) > Date.now()) notifyLater('deleted', appt, d.settings);
  });

  router.post('/api/admin/appointments/:id/remind', requireAdmin, async (req, res) => {
    const d = load();
    const appt = d.appointments.find((x) => x.id === req.params.id);
    if (!appt) return res.status(404).json({ error: 'Appointment not found' });
    const r = await notify('reminder', appt, d.settings);
    if (!r.sent.length) return res.status(502).json({ error: r.failed[0] || 'No recipient: set a notification email in Settings' });
    res.json({ ok: true, sent: r.sent, failed: r.failed });
  });

  // ---------- customer & service lists ----------
  router.post('/api/admin/appointments-customers', requireAdmin, (req, res) => {
    const d = load();
    const { c, errors } = cleanCustomer(req.body || {});
    if (errors.length) return res.status(400).json({ error: errors.join('. ') });
    const dup = d.customers.find((x) => norm(x.name) === norm(c.name) && (!c.phone || !x.phone || digits(x.phone) === digits(c.phone)));
    if (dup) return res.status(409).json({ error: `${dup.name} is already in your customers` });
    const customer = { id: crypto.randomUUID(), ...c, createdAt: new Date().toISOString() };
    d.customers.push(customer);
    save(d);
    res.status(201).json({ customer });
  });

  router.put('/api/admin/appointments-customers/:id', requireAdmin, (req, res) => {
    const d = load();
    const customer = d.customers.find((x) => x.id === req.params.id);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });
    const { c, errors } = cleanCustomer(req.body || {}, customer);
    if (errors.length) return res.status(400).json({ error: errors.join('. ') });
    Object.assign(customer, c, { updatedAt: new Date().toISOString() });
    // Keep upcoming appointments in step with the new details
    let updated = 0;
    for (const a of d.appointments) {
      if (a.customerId === customer.id && a.status === 'scheduled' && Date.parse(a.startAt) > Date.now()) {
        a.customerName = customer.name; a.customerPhone = customer.phone; a.customerEmail = customer.email;
        updated++;
      }
    }
    save(d);
    res.json({ customer, updatedAppointments: updated });
  });

  router.delete('/api/admin/appointments-customers/:id', requireAdmin, (req, res) => {
    const d = load();
    const i = d.customers.findIndex((x) => x.id === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'Customer not found' });
    d.customers.splice(i, 1);
    // Appointments keep their own copy of the name/phone/email
    for (const a of d.appointments) if (a.customerId === req.params.id) a.customerId = '';
    save(d);
    res.json({ ok: true });
  });

  router.post('/api/admin/appointments-services', requireAdmin, (req, res) => {
    const d = load();
    const { s: svc, errors } = cleanService(req.body || {});
    if (errors.length) return res.status(400).json({ error: errors.join('. ') });
    if (d.services.some((x) => norm(x.name) === norm(svc.name))) return res.status(409).json({ error: `${svc.name} is already in your services` });
    const service = { id: crypto.randomUUID(), ...svc, createdAt: new Date().toISOString() };
    d.services.push(service);
    save(d);
    res.status(201).json({ service });
  });

  router.put('/api/admin/appointments-services/:id', requireAdmin, (req, res) => {
    const d = load();
    const service = d.services.find((x) => x.id === req.params.id);
    if (!service) return res.status(404).json({ error: 'Service not found' });
    const { s: svc, errors } = cleanService(req.body || {}, service);
    if (errors.length) return res.status(400).json({ error: errors.join('. ') });
    if (d.services.some((x) => x.id !== service.id && norm(x.name) === norm(svc.name))) return res.status(409).json({ error: `${svc.name} is already in your services` });
    const oldName = service.name;
    Object.assign(service, svc, { updatedAt: new Date().toISOString() });
    // A renamed service is renamed on upcoming appointments too
    if (oldName !== service.name) {
      for (const a of d.appointments) {
        if (a.serviceId === service.id && a.status === 'scheduled' && Date.parse(a.startAt) > Date.now()) a.service = service.name;
      }
    }
    save(d);
    res.json({ service });
  });

  router.delete('/api/admin/appointments-services/:id', requireAdmin, (req, res) => {
    const d = load();
    const i = d.services.findIndex((x) => x.id === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'Service not found' });
    d.services.splice(i, 1);
    for (const a of d.appointments) if (a.serviceId === req.params.id) a.serviceId = '';
    save(d);
    res.json({ ok: true });
  });

  router.put('/api/admin/appointments-settings', requireAdmin, (req, res) => {
    const d = load();
    const b = req.body || {};
    const s = { ...d.settings };
    if (b.notifyEmail !== undefined) {
      const e = str(b.notifyEmail, 160);
      if (e && !isEmail(e)) return res.status(400).json({ error: 'Notification email is not valid' });
      s.notifyEmail = e;
    }
    if (Array.isArray(b.reminderOffsets)) {
      s.reminderOffsets = [...new Set(b.reminderOffsets.map(Number).filter((m) => REMINDER_CHOICES.includes(m)))].sort((x, y) => y - x);
    }
    if (b.timeZone !== undefined && validTz(str(b.timeZone, 60))) s.timeZone = str(b.timeZone, 60);
    if (b.countryCode !== undefined) s.countryCode = str(b.countryCode, 4).replace(/\D/g, '');
    if (b.currency !== undefined) s.currency = str(b.currency, 4);
    if (b.businessName !== undefined) s.businessName = str(b.businessName, 80) || DEFAULT_SETTINGS.businessName;

    // New offsets apply to future reminders only
    const added = s.reminderOffsets.filter((m) => !d.settings.reminderOffsets.includes(m));
    if (added.length) {
      for (const a of d.appointments) {
        const start = Date.parse(a.startAt);
        const passed = added.filter((m) => Date.now() >= start - m * 60000);
        a.remindersSent = [...new Set([...(a.remindersSent || []), ...passed])];
      }
    }
    d.settings = s;
    save(d);
    res.json({ settings: s, ownerEmail: ownerEmail(s) });
  });

  router.post('/api/admin/appointments-settings/test', requireAdmin, async (req, res) => {
    const d = load();
    const to = ownerEmail(d.settings);
    if (!to) return res.status(400).json({ error: 'Set a notification email first' });
    try {
      await sendEmail({
        to,
        subject: `${d.settings.businessName}: appointment emails work`,
        text: 'Appointment notifications and reminders will be sent to this address.',
        html: `<p style="font-family:Arial,sans-serif">Appointment notifications and reminders will be sent to this address.</p>`
      });
      res.json({ ok: true, to });
    } catch (e) {
      res.status(502).json({ error: `Email failed: ${e.message}` });
    }
  });

  return router;
}
