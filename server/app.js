/**
 * Website2 - Main Express Server
 * Serves all integrated applications (Invoice, Report, Resume, TDS Manager)
 */

import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import PDFDocument from 'pdfkit';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import rateLimit from 'express-rate-limit';
import { httpProxy } from './proxyUtils.js';
import nodemailer from 'nodemailer';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { createRequire } from 'module';
import expressSession from 'express-session';
import passport from './oauth.js';
import { createSlotBookingRouter } from './slotBooking.js';
import { startSlotMonitor } from './slotMonitorLauncher.js';
import { createAppointmentsRouter } from './appointments.js';
import { dataDir } from './dataDir.js';
import { sendEmail } from './config/mailer.js';
import {
  getPublicReviews,
  submitReview,
  submitOAuthReview,
  getAdminReviews,
  createInvite,
  approveReview,
  rejectReview,
  updateReview,
  deleteReview,
  revokeInvite,
  validateInvite
} from './reviewManager.js';

// Load environment variables
dotenv.config();

// Get current directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = dirname(__dirname);

// Create Express app
const app = express();
const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

// ========== MIDDLEWARE ==========

// Security Headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  
  // Don't set X-Frame-Options for app routes (allow iframe embedding)
  if (!req.path.startsWith('/apps/')) {
    res.setHeader('X-Frame-Options', 'DENY');
  }
  
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

// Logging
app.use(morgan(NODE_ENV === 'development' ? 'dev' : 'combined'));

// Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP',
  // Slot Booking polls often; its routes are protected by the agent token / admin session instead
  skip: (req) => req.path.startsWith('/api/slot-booking/') || req.path.startsWith('/api/admin/slot-booking')
});
app.use(limiter);

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 30,
  skip: (req) => req.method === 'GET'
});

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many enquiries. Please try again later.' }
});

// CORS - Restricted for production
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000').split(',').map(o => o.trim());
app.use(cors({
  origin: NODE_ENV === 'production' ? allowedOrigins : '*',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400
}));

// Body parser with size limits
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.use(expressSession({
  secret: process.env.SESSION_SECRET || 'mcharv-local-review-session',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000
  }
}));
app.use(passport.initialize());
app.use(passport.session());

// Static files
app.use(express.static(join(rootDir, 'public')));

// Slot Booking admin app (monitor agent reports + admin controls)
app.use(createSlotBookingRouter({ verifyAdmin: verifyAdminSession, dataDir }));

// Appointments app (add/edit/delete appointments, email notifications + reminders)
app.use(createAppointmentsRouter({ verifyAdmin: verifyAdminSession, dataDir, sendEmail }));

// Embedded invoice API (single-process Hostinger deployment)
process.env.INVOICE_EMBEDDED = 'true';
const require = createRequire(import.meta.url);
const invoiceApp = require(join(rootDir, 'apps/invoice-generator/backend/server.js'));
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return invoiceApp(req, res, next);
  next();
});

// ========== REVIEW AUTHENTICATION & ROUTES ==========
app.get('/auth/google', (req, res, next) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return res.status(503).send('Google review login is not configured.');
  }
  passport.authenticate('google', { scope: ['profile', 'email'], prompt: 'select_account' })(req, res, next);
});
app.get('/auth/google/callback', passport.authenticate('google', { failureRedirect: '/#testimonials' }), (req, res) => {
  res.redirect('/#testimonials');
});

app.get('/auth/linkedin', (req, res, next) => {
  if (!process.env.LINKEDIN_CLIENT_ID || !process.env.LINKEDIN_CLIENT_SECRET) {
    return res.status(503).send('LinkedIn review login is not configured.');
  }
  passport.authenticate('linkedin', { state: crypto.randomBytes(16).toString('hex') })(req, res, next);
});
app.get('/auth/linkedin/callback', passport.authenticate('linkedin', { failureRedirect: '/#testimonials' }), (req, res) => {
  res.redirect('/#testimonials');
});

app.get('/api/auth/providers', (req, res) => {
  res.json({
    google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    linkedin: !!(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET)
  });
});
app.get('/api/auth/user', (req, res) => {
  res.json({ authenticated: !!req.user, user: req.user || null });
});
app.post('/api/auth/logout', (req, res, next) => {
  req.logout(error => {
    if (error) return next(error);
    req.session.destroy(() => res.json({ success: true }));
  });
});

app.get('/api/reviews', getPublicReviews);
app.post('/api/reviews/submit-oauth', submitOAuthReview);
app.get('/api/reviews/invite/:token', validateInvite);
app.post('/api/reviews/submit', submitReview);

app.get('/api/admin/reviews', (req, res, next) => {
  if (!verifyAdminSession(req)) return res.status(401).json({ error: 'Admin authentication required' });
  next();
}, getAdminReviews);
app.post('/api/admin/reviews/invite', (req, res, next) => {
  if (!verifyAdminSession(req)) return res.status(401).json({ error: 'Admin authentication required' });
  next();
}, createInvite);
app.post('/api/admin/reviews/approve', (req, res, next) => {
  if (!verifyAdminSession(req)) return res.status(401).json({ error: 'Admin authentication required' });
  next();
}, approveReview);
app.post('/api/admin/reviews/reject', (req, res, next) => {
  if (!verifyAdminSession(req)) return res.status(401).json({ error: 'Admin authentication required' });
  next();
}, rejectReview);
app.post('/api/admin/reviews/update', (req, res, next) => {
  if (!verifyAdminSession(req)) return res.status(401).json({ error: 'Admin authentication required' });
  next();
}, updateReview);
app.post('/api/admin/reviews/delete', (req, res, next) => {
  if (!verifyAdminSession(req)) return res.status(401).json({ error: 'Admin authentication required' });
  next();
}, deleteReview);
app.post('/api/admin/reviews/revoke', (req, res, next) => {
  if (!verifyAdminSession(req)) return res.status(401).json({ error: 'Admin authentication required' });
  next();
}, revokeInvite);

app.get('/review/:token', (req, res) => {
  res.sendFile(join(rootDir, 'apps/dashboard/review-form.html'));
});

// ========== ROUTES ==========

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    environment: NODE_ENV,
    version: '2.0.0'
  });
});

// API Status
app.get('/api/status', (req, res) => {
  res.json({
    portal: 'OK',
    invoiceGenerator: process.env.INVOICE_PORT || 'not configured',
    reportGenerator: process.env.REPORT_PORT || 'not configured',
    letterGenerator: 'available',
    timestamp: new Date().toISOString()
  });
});

const invoiceBackendUrl = process.env.INVOICE_BACKEND_URL || 'http://127.0.0.1:3001';
app.all(['/api/send-invoice', '/api/test-email'], (req, res) => {
  return httpProxy(req, res, `${invoiceBackendUrl}${req.path}`);
});
app.get(['/api/email-status', '/api/invoice-health'], (req, res) => {
  const backendPath = req.path === '/api/invoice-health' ? '/api/health' : req.path;
  return httpProxy(req, res, `${invoiceBackendUrl}${backendPath}`);
});

app.post('/api/contact', contactLimiter, async (req, res) => {
  const {
    firstName = '',
    lastName = '',
    email = '',
    phone = '',
    service = '',
    budget = '',
    timeline = '',
    message = '',
    consent = false,
    company = ''
  } = req.body;

  if (company) {
    return res.status(202).json({ success: true });
  }

  const clean = (value, maxLength = 250) => String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
  const safeFirstName = clean(firstName, 80);
  const safeLastName = clean(lastName, 80);
  const safeEmail = clean(email, 254);
  const safePhone = clean(phone, 40);
  const safeService = clean(service, 120);
  const safeBudget = clean(budget, 80);
  const safeTimeline = clean(timeline, 80);
  const safeMessage = clean(message, 5000);
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!consent || !safeFirstName || !safeService || !safeMessage || !emailPattern.test(safeEmail) || safeMessage.length < 10) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid name, email, service and message.'
    });
  }

  const hasSmtpConfig = process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD;
  const hasServiceConfig = process.env.EMAIL_USER && process.env.EMAIL_PASSWORD;
  const hasEmailConfig = hasSmtpConfig || hasServiceConfig;
  if (!hasEmailConfig) {
    return res.status(503).json({
      success: false,
      message: 'Email delivery is not configured. Please email info@mcharvtechlabs.com.'
    });
  }

  const mailConfig = hasSmtpConfig
    ? {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD
        }
      }
    : {
        service: process.env.EMAIL_SERVICE || 'gmail',
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASSWORD
        }
      };
  const transporter = nodemailer.createTransport({
    ...mailConfig,
    connectionTimeout: 10000,
    socketTimeout: 10000
  });

  try {
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || process.env.SMTP_USER || process.env.EMAIL_USER,
      to: process.env.CONTACT_EMAIL || 'info@mcharvtechlabs.com',
      replyTo: safeEmail,
      subject: `Website enquiry: ${safeService} — ${safeFirstName} ${safeLastName}`.trim(),
      text: [
        `Name: ${safeFirstName} ${safeLastName}`.trim(),
        `Email: ${safeEmail}`,
        `Phone: ${safePhone || 'Not provided'}`,
        `Service: ${safeService}`,
        `Budget: ${safeBudget || 'Not specified'}`,
        `Timeline: ${safeTimeline || 'Flexible'}`,
        '',
        safeMessage
      ].join('\n')
    });

    res.json({ success: true, message: 'Your enquiry has been sent successfully.' });
  } catch (error) {
    console.error('Contact email failed:', error);
    res.status(502).json({
      success: false,
      message: 'We could not send your enquiry. Please email info@mcharvtechlabs.com.'
    });
  }
});

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH;
const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || process.env.SESSION_SECRET || ADMIN_PASSWORD || 'mcharv-session-fallback';
const ADMIN_COOKIE = 'mh_admin_session';

function signAdminSession() {
  const payload = Buffer.from('mcharv-admin', 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifyAdminSession(req) {
  const cookies = (req.headers.cookie || '').split(';').reduce((result, item) => {
    const separator = item.indexOf('=');
    if (separator > 0) result[item.slice(0, separator).trim()] = decodeURIComponent(item.slice(separator + 1).trim());
    return result;
  }, {});
  const value = cookies[ADMIN_COOKIE];
  if (!value) return false;
  const parts = value.split('.');
  if (parts.length !== 2) return false;
  const expected = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(parts[0]).digest('base64url');
  const received = Buffer.from(parts[1]);
  const expectedBuffer = Buffer.from(expected);
  return received.length === expectedBuffer.length && crypto.timingSafeEqual(received, expectedBuffer);
}

app.post('/api/admin/login', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const passwordMatches = ADMIN_PASSWORD
    ? password === ADMIN_PASSWORD
    : ADMIN_PASSWORD_HASH
      ? bcrypt.compareSync(password, ADMIN_PASSWORD_HASH)
      : false;
  if (!passwordMatches) {
    return res.status(401).json({ success: false, message: 'Invalid password' });
  }
  res.cookie(ADMIN_COOKIE, signAdminSession(), {
    httpOnly: true,
    sameSite: 'strict',
    secure: NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/'
  });
  return res.json({ success: true });
});

app.get('/api/admin/session', (req, res) => {
  res.json({ authenticated: verifyAdminSession(req) });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie(ADMIN_COOKIE, { path: '/', sameSite: 'strict', secure: NODE_ENV === 'production' });
  res.json({ success: true });
});

// Serve Dashboard
app.get('/', (req, res) => {
  res.sendFile(join(rootDir, 'apps/dashboard/index.html'));
});

// Serve Admin Dashboard
app.get('/admin', (req, res) => {
  res.sendFile(join(rootDir, 'apps/dashboard/admin.html'));
});

// Serve Invoice Generator (frontend only)
app.use('/apps/invoice-generator', express.static(join(rootDir, 'apps/invoice-generator/frontend')));

// Serve Report Generator (frontend only)
app.use('/apps/report-generator', express.static(join(rootDir, 'apps/report-generator/frontend')));

// Serve Resume Builder (frontend only)
app.use('/apps/resume-builder', express.static(join(rootDir, 'apps/resume-builder/frontend')));

// Serve TDS Manager (frontend only)
app.use('/apps/tds-manager', express.static(join(rootDir, 'apps/tds-manager/frontend')));

// Serve Slot Booking (frontend only; its API needs the admin session)
app.use('/apps/slot-booking', express.static(join(rootDir, 'apps/slot-booking/frontend')));

// Serve Appointments (frontend only; its API needs the admin session)
app.use('/apps/appointments', express.static(join(rootDir, 'apps/appointments/frontend')));

// Serve Seal Generator (built React app; documents are processed in the browser only)
app.use('/apps/seal-generator', express.static(join(rootDir, 'apps/seal-generator/dist')));

// Serve Letter Generator (frontend only)
app.use('/apps/letter-generator', express.static(join(rootDir, 'apps/letter-generator/frontend')));

// ========== LETTER GENERATOR API ==========

// API endpoint to generate letter (returns PDF)
app.post('/api/generate-letter', (req, res) => {
  try {
    const {
      companyName,
      companyAddress,
      companyEmail,
      companyPhone,
      recipientName,
      recipientAddress,
      subject,
      salutation,
      body,
      closingStatement,
      senderName,
      senderTitle,
      place,
      date
    } = req.body;

    // Validate required fields
    if (!companyName || !recipientName || !body) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Create PDF to buffer
    const doc = new PDFDocument({
      margin: 40,
      bufferPages: true
    });

    const chunks = [];
    
    // Collect all chunks
    doc.on('data', (chunk) => {
      chunks.push(chunk);
    });

    // When document finishes, send it
    doc.on('end', () => {
      const pdfBuffer = Buffer.concat(chunks);
      const filename = `Letter_${new Date().toISOString().split('T')[0]}.pdf`;
      
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.end(pdfBuffer);
    });

    // Handle errors
    doc.on('error', (err) => {
      console.error('PDF generation error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'PDF generation failed' });
      }
    });

    // Professional Letterhead Banner with Navy Blue Background and Gold Accents
    const logoPath = join(rootDir, 'apps/letter-generator/frontend/company-logo.jpg');
    
    // Banner background - Navy Blue
    doc.rect(0, 0, 595, 180).fill('#1a3a52');
    
    // Add logo if it exists
    try {
      if (fs.existsSync(logoPath)) {
        doc.image(logoPath, 20, 25, { width: 90, height: 90 });
      }
    } catch (err) {
      console.error('Logo loading error:', err);
    }

    // Company Name - White, Bold, Large
    doc.fontSize(26).font('Helvetica-Bold').fillColor('white').text(companyName, 130, 30, { align: 'left', width: 400 });
    
    // Website URL - Gold
    doc.fontSize(12).font('Helvetica').fillColor('#d4af37').text('https://mcharvtechlabs.com/', 130, 65, { align: 'left' });
    
    // Right side: Address and Contact
    doc.fontSize(11).font('Helvetica').fillColor('white');
    doc.text(companyAddress, 280, 25, { align: 'right', width: 285 });
    doc.fontSize(12).fillColor('#d4af37').text(`📞 ${companyPhone}`, 280, 65, { align: 'right', width: 285 });
    doc.text(`📧 ${companyEmail}`, 280, 80, { align: 'right', width: 285 });
    
    // Gold divider line below banner
    doc.strokeColor('#d4af37').lineWidth(2.5).moveTo(20, 180).lineTo(575, 180).stroke();
    
    // Move down after banner
    doc.y = 200;

    // Date
    doc.fontSize(10).font('Helvetica').fillColor('#333333');
    doc.text(`${date}`, { align: 'left' });
    doc.moveDown(0.8);

    // Recipient Address (To:)
    doc.fontSize(10).font('Helvetica-Bold').text('To:', { align: 'left' });
    doc.font('Helvetica').text(recipientName);
    doc.text(recipientAddress);
    doc.moveDown(0.8);

    // Subject Line
    doc.fontSize(11).font('Helvetica-Bold').fillColor('#1a3a52');
    doc.text(`Subject: ${subject}`, { align: 'left' });
    doc.moveDown(0.8);

    // Salutation
    doc.fontSize(11).font('Helvetica').fillColor('#333333');
    doc.text(`${salutation},`);
    doc.moveDown(0.6);

    // Body
    doc.fontSize(12).font('Helvetica').fillColor('#333333');
    doc.text(body, {
      align: 'left',
      lineGap: 5,
      width: 475
    });
    doc.moveDown(0.8);

    // Closing
    doc.fontSize(10).font('Helvetica').text(closingStatement);
    doc.moveDown(1.5);

    // Signature area
    doc.moveTo(40, doc.y).lineTo(200, doc.y).stroke();
    doc.moveDown(0.3);
    doc.font('Helvetica').text(senderName);
    doc.text(senderTitle);

    // Place and date footer
    doc.moveDown(0.5);
    doc.fontSize(9).font('Helvetica').fillColor('#666666');
    doc.text(`Place: ${place}`, { align: 'left'});

    // Finish the document
    doc.end();

  } catch (error) {
    console.error('PDF endpoint error:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: error.message || 'PDF generation failed' });
    }
  }
});

// API endpoint to preview letter (returns JSON with HTML content)
app.post('/api/preview-letter', (req, res) => {
  try {
    const {
      companyName,
      companyAddress,
      companyEmail,
      companyPhone,
      recipientName,
      recipientAddress,
      subject,
      salutation,
      body,
      closingStatement,
      senderName,
      senderTitle,
      place,
      date
    } = req.body;

    const letterContent = `
      <div style="font-family: 'Calibri', 'Arial', sans-serif; margin: 0; padding: 0; background: white;">
        <!-- Professional Letter Header Banner - Navy Blue with Logo -->
        <div style="background-color: #1a3a52; color: white; padding: 20px 30px; display: flex; align-items: center; gap: 25px; margin: 0; border-bottom: 3px solid #d4af37;">
          <!-- Logo Section -->
          <div style="flex: 0 0 auto; padding: 8px; background: white; border-radius: 4px; display: flex; align-items: center; justify-content: center;">
            <img src="/apps/letter-generator/company-logo.jpg" alt="Company Logo" style="width: 80px; height: 80px; display: block; object-fit: contain;">
          </div>
          
          <!-- Company Info -->
          <div style="flex: 1;">
            <h2 style="font-size: 28px; font-weight: bold; margin: 0 0 8px 0; letter-spacing: 2px; line-height: 1.2; text-transform: uppercase; color: white;">${companyName}</h2>
            <p style="font-size: 13px; margin: 0; color: #d4af37; font-weight: 600;">https://mcharvtechlabs.com/</p>
          </div>
          
          <!-- Contact Details -->
          <div style="flex: 0 0 auto; text-align: right; font-size: 12px; line-height: 2.2; color: white;">
            <p style="margin: 0; font-size: 12px; line-height: 1.8; font-weight: 600;">${companyAddress}</p>
            <p style="margin: 8px 0 0 0; color: #d4af37; font-weight: 700; font-size: 13px;">📞 ${companyPhone}</p>
            <p style="margin: 4px 0 0 0; color: #d4af37; font-weight: 700; font-size: 13px;">📧 ${companyEmail}</p>
          </div>
        </div>
        
        <!-- White Body Section -->
        <div style="background: white; padding: 40px; margin: 0;">
          <!-- Subject/Title -->
          <h1 style="font-size: 16px; font-weight: bold; margin: 0 0 20px 0; line-height: 1.4; text-transform: uppercase; color: #1a1a1a;">${subject}</h1>
          
          <!-- Date -->
          <div style="font-size: 11px; margin-bottom: 20px; text-align: right; color: #666;">Date: ${date}</div>
          
          <!-- To Section -->
          <div style="margin-bottom: 20px; font-size: 11px; line-height: 1.6; color: #333;">
            <strong>To:</strong><br>
            ${recipientName}<br>
            ${recipientAddress}
          </div>
          
          <!-- Subject Line -->
          <div style="margin-bottom: 20px; font-size: 11px; color: #333;">
            <strong>Subject:</strong> ${subject}
          </div>
          
          <!-- Salutation -->
          <div style="margin-bottom: 20px; font-size: 11px; color: #333;">${salutation},</div>
          
          <!-- Body -->
          <div style="margin-bottom: 20px; font-size: 13px; line-height: 2; color: #333;">
            ${body.replace(/\n/g, '<br>')}
          </div>
          
          <!-- Closing -->
          <div style="margin-bottom: 20px; font-size: 11px; color: #333;">${closingStatement}</div>
          
          <!-- Signature -->
          <div style="margin-bottom: 20px; font-size: 11px; color: #333;">
            ${senderName}<br>
            <em>${senderTitle}</em>
          </div>
          
          <!-- Place -->
          <div style="font-size: 11px; color: #666;"><strong>Place:</strong> ${place}</div>
        </div>
      </div>
    `;

    res.json({
      success: true,
      content: letterContent
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// AI Chat API
app.post('/api/chat', apiLimiter, (req, res) => {
  try {
    const { messages } = req.body;
    
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Invalid messages format' });
    }
    
    // Validate message format
    const validMessages = messages.every(m => m && m.content && typeof m.content === 'string' && m.content.length < 5000);
    if (!validMessages) {
      return res.status(400).json({ error: 'Message validation failed' });
    }

  // Get the last user message
  const lastMessage = messages[messages.length - 1];
  const userText = (lastMessage.content || '').toLowerCase().trim();

  // Keyword patterns with priority (higher = more specific)
  const patterns = [
    {
      priority: 100,
      keywords: ['training', 'course', 'learn', 'certification', 'certificate', 'upskill', 'teach'],
      response: "Great! We offer extensive training in:\n\n• **Cloud Technologies** - Azure, AWS certifications\n• **Programming** - Python, Java, JavaScript, React\n• **DevOps & CI/CD** - Kubernetes, Docker, Jenkins\n• **Data Science** - Machine Learning & Analytics\n• **Cybersecurity** - Ethical hacking, compliance\n\nWhich area interests you most?"
    },
    {
      priority: 100,
      keywords: ['recruit', 'hiring', 'hire', 'job', 'career', 'position', 'join us', 'work with', 'employment', 'vacancy'],
      response: "Excellent! We're always looking for talented professionals. We hire for:\n\n• **Software Developers** - Full-stack, frontend, backend\n• **DevOps Engineers** - Cloud infrastructure specialists\n• **Business Analysts** - Process improvement experts\n• **Support Specialists** - Customer success champions\n• **Managers & Leads** - Technical leadership roles\n\nWould you like to explore opportunities?"
    },
    {
      priority: 100,
      keywords: ['invoice', 'billing', 'payment', 'cost', 'price', 'pricing', 'rate', 'quote', 'charge', 'expense'],
      response: "We provide transparent, flexible billing:\n\n• **Hourly Rates** - For consulting & support\n• **Project-Based** - Fixed pricing for defined scope\n• **Monthly Retainers** - Ongoing support packages\n• **Enterprise Licenses** - Volume discounts available\n\nPlease contact sales at info@mcharvtechlabs.com for a custom quote."
    },
    {
      priority: 100,
      keywords: ['location', 'office', 'where', 'uk', 'india', 'us', 'ireland', 'country', 'region', 'headquarters'],
      response: "Mc'Harv Techlabs operates globally:\n\n• 🇬🇧 **United Kingdom** - EU Tech Hub\n• 🇮🇳 **India** - Development & Support Center\n• 🇺🇸 **United States** - Client Operations\n• 🇮🇪 **Ireland** - Regional Office\n\nWe're a DPIIT-recognised Startup India certified company. How can we serve you?"
    },
    {
      priority: 100,
      keywords: ['contact', 'email', 'phone', 'whatsapp', 'call', 'reach', 'support number', 'number', 'address'],
      response: "You can reach us anytime:\n\n📧 **Email:** info@mcharvtechlabs.com\n📱 **WhatsApp:** +44 7771 090667\n🌐 **Website:** mcharvtechlabs.com\n\nOur team is ready to help! Is there anything specific I can assist with?"
    },
    {
      priority: 90,
      keywords: ['support', 'help', 'issue', 'problem', 'bug', 'error', 'technical', 'troubleshoot', 'fix'],
      response: "I'd be happy to help! Mc'Harv Techlabs offers comprehensive IT support including:\n\n• **24/7 Technical Support** - Rapid issue resolution\n• **System Administration** - Infrastructure management\n• **Cloud Solutions** - Azure, AWS deployment\n• **Security Services** - Data protection & compliance\n\nWhat specific support do you need?"
    },
    {
      priority: 80,
      keywords: ['service', 'what', 'offer', 'do', 'provide', 'solution', 'product', 'can you'],
      response: "Mc'Harv Techlabs provides comprehensive services:\n\n• **IT Support & Consulting** - 24/7 technical assistance\n• **Cloud Solutions** - Azure, AWS, infrastructure\n• **Training & Certification** - Professional development\n• **Recruitment & Staffing** - Top tech talent\n• **Development** - Custom software solutions\n• **Automation** - Process optimization\n\nWhich service interests you?"
    },
    {
      priority: 50,
      keywords: ['hello', 'hi', 'hey', 'namaste', 'greetings', 'good morning', 'good afternoon', 'good evening'],
      response: "Namaste! 🙏 I'm **Tech Maharshi**, Mc'Harv Techlabs' AI assistant. Whether you need tech support, training, recruitment or a custom solution — I'm here to help. What can I guide you with today?"
    },
    {
      priority: 30,
      keywords: ['thank', 'thanks', 'bye', 'goodbye', 'exit', 'quit'],
      response: "Thank you for reaching out! 🙏 Feel free to come back anytime. For urgent matters, contact us directly at info@mcharvtechlabs.com or WhatsApp +44 7771 090667. Have a great day!"
    }
  ];

    // Score each pattern based on keyword matches
    let bestMatch = null;
    let bestScore = 0;

    for (let i = 0; i < patterns.length; i++) {
      const pattern = patterns[i];
      let hasMatch = false;
      
      for (const keyword of pattern.keywords) {
        const regex = new RegExp(`\\b${keyword}\\b`);
        if (regex.test(userText)) {
          hasMatch = true;
          break;
        }
      }
      
      const score = hasMatch ? pattern.priority : 0;
      if (score > bestScore) {
        bestScore = score;
        bestMatch = pattern;
      }
    }

    // Use matched response or default
    const reply = bestMatch?.response || "I'm here to help with questions about Mc'Harv Techlabs! You can ask me about:\n\n• **Our Services** - Tech support, training, recruitment, consulting\n• **Locations** - We operate in UK, India, US & Ireland\n• **Hiring** - Career opportunities with our team\n• **Contact** - How to reach us\n• **Billing** - Pricing & packages\n\nWhat would you like to know?";

    // Send response in Claude-like format
    res.json({
      content: [{ type: 'text', text: reply }]
    });
  } catch (err) {
    console.error('Chat API Error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ========== ERROR HANDLING ==========

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    path: req.path,
    method: req.method,
    timestamp: new Date().toISOString()
  });
});

// Error Handler
app.use((err, req, res, next) => {
  console.error('Error:', err.message);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
    ...(NODE_ENV === 'development' && { stack: err.stack })
  });
});

// ========== START SERVER ==========

app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════╗
║   Website2 - Business Portal Server   ║
╚════════════════════════════════════════╝

✓ Server running on http://localhost:${PORT}
✓ Environment: ${NODE_ENV}
✓ Node version: ${process.version}

📱 Applications:
  • Dashboard: http://localhost:${PORT}/
  • Admin Panel: http://localhost:${PORT}/admin
  • Invoice Generator: http://localhost:${PORT}/apps/invoice-generator
  • Report Generator: http://localhost:${PORT}/apps/report-generator
  • Resume Builder: http://localhost:${PORT}/apps/resume-builder
  • TDS Manager: http://localhost:${PORT}/apps/tds-manager
  • Slot Booking: http://localhost:${PORT}/apps/slot-booking
  • Appointments: http://localhost:${PORT}/apps/appointments

✓ API Status: http://localhost:${PORT}/api/status
✓ Health Check: http://localhost:${PORT}/health
  `);
  startSlotMonitor({ rootDir, dataDir, port: PORT });
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n✓ Server shutting down gracefully...');
  process.exit(0);
});
