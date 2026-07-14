/**
 * Website2 - Main Express Server
 * Serves all integrated applications (Invoice, Report, Resume, TDS Manager)
 */

import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import rateLimit from 'express-rate-limit';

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
  message: 'Too many requests from this IP'
});
app.use(limiter);

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 30,
  skip: (req) => req.method === 'GET'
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
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Static files
app.use(express.static(join(rootDir, 'public')));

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

    // Create PDF with professional styling
    const doc = new PDFDocument({
      margin: 40,
      bufferPages: true
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="letter.pdf"');

    doc.pipe(res);

    // Professional Letterhead with Logo
    const logoPath = join(rootDir, 'apps/letter-generator/frontend/company-logo.jpg');
    
    try {
      // Add logo if it exists
      if (require('fs').existsSync(logoPath)) {
        doc.image(logoPath, 40, 30, { width: 100 });
      }
    } catch (err) {
      console.error('Logo not found:', err);
    }

    // Company Header on the right
    doc.fontSize(16).font('Helvetica-Bold').fillColor('#1a3a52').text(companyName, 150, 40, { align: 'left' });
    doc.fontSize(9).font('Helvetica').fillColor('#666666');
    doc.text(companyAddress, 150, 70);
    doc.text(`📧 ${companyEmail}`, 150, 88);
    doc.text(`📱 ${companyPhone}`, 150, 103);
    
    // Gold divider line
    doc.strokeColor('#d4af37').lineWidth(2).moveTo(40, 140).lineTo(555, 140).stroke();
    doc.moveDown(2);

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
    doc.fontSize(10.5).font('Helvetica').fillColor('#333333');
    doc.text(body, {
      align: 'left',
      lineGap: 4,
      width: 475
    });
    doc.moveDown(0.8);

    // Closing
    doc.fontSize(10).font('Helvetica').text(closingStatement);
    doc.moveDown(1.5);

    // Signature area (space for handwritten signature)
    doc.moveTo(40, doc.y).lineTo(200, doc.y).stroke();
    doc.moveDown(0.3);
    doc.font('Helvetica').text(senderName);
    doc.text(senderTitle);

    // Place and date footer
    doc.moveDown(0.5);
    doc.fontSize(9).font('Helvetica').fillColor('#666666');
    doc.text(`Place: ${place}`, { align: 'left'});

    doc.end();

  } catch (error) {
    res.status(500).json({ error: error.message });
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
      <div class="letter-container">
        <!-- Professional Letterhead Banner -->
        <div class="letterhead-banner">
          <div class="letterhead-left">
            <img src="/apps/letter-generator/frontend/company-logo.jpg" alt="Company Logo" class="logo">
          </div>
          <div class="letterhead-center">
            <h1>${companyName}</h1>
            <p class="website">https://mcharvtechlabs.com/</p>
          </div>
          <div class="letterhead-right">
            <p class="address">${companyAddress}</p>
            <p class="contact">📞 ${companyPhone}</p>
            <p class="email">📧 ${companyEmail}</p>
          </div>
        </div>
        <div class="letterhead-divider"></div>
        
        <div class="letter-body">
          <div class="date">${date}</div>
          
          <div class="recipient">
            <strong>To:</strong><br>
            ${recipientName}<br>
            ${recipientAddress}
          </div>
          
          <div class="subject"><strong>Subject: ${subject}</strong></div>
          
          <div class="salutation">${salutation},</div>
          
          <div class="body">${body.replace(/\n/g, '<br>')}</div>
          
          <div class="closing">${closingStatement}</div>
          
          <div class="signature">
            ${senderName}<br>
            <em>${senderTitle}</em>
          </div>
          
          <div class="place"><strong>Place:</strong> ${place}</div>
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

✓ API Status: http://localhost:${PORT}/api/status
✓ Health Check: http://localhost:${PORT}/health
  `);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n✓ Server shutting down gracefully...');
  process.exit(0);
});
