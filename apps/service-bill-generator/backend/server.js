const express = require('express');
const nodemailer = require('nodemailer');
const cors = require('cors');
const bodyParser = require('body-parser');
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors());
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));

// Email Configuration
let transporter;

function initializeEmailTransport() {
  const emailConfig = {
    service: process.env.EMAIL_SERVICE || 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD
    }
  };

  // Support for custom SMTP servers
  if (process.env.SMTP_HOST) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      connectionTimeout: 10000,
      socketTimeout: 10000,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD
      }
    });
  } else {
    transporter = nodemailer.createTransport(emailConfig);
  }
}

// Initialize on startup
initializeEmailTransport();

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'Service Bill Generator Server is running' });
});

// Generate Service Bill PDF
app.post('/api/generate-pdf', async (req, res) => {
  let browser;
  try {
    console.log('[API] POST /api/generate-pdf received');
    
    const { billHTML } = req.body;

    if (!billHTML) {
      return res.status(400).json({
        success: false,
        message: 'Missing billHTML'
      });
    }

    // Launch Puppeteer
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage'
      ]
    });

    const page = await browser.newPage();
    await page.setContent(billHTML, { waitUntil: 'networkidle0' });

    // Generate PDF
    const pdfBuffer = await page.pdf({
      format: 'A4',
      margin: { top: '0.5in', right: '0.5in', bottom: '0.5in', left: '0.5in' },
      printBackground: true
    });

    // Send PDF
    res.contentType('application/pdf');
    res.send(pdfBuffer);

  } catch (error) {
    console.error('Error generating PDF:', error);
    res.status(500).json({
      success: false,
      message: 'Error generating PDF: ' + error.message
    });
  } finally {
    if (browser) {
      await browser.close();
    }
  }
});

// Send Service Bill Email with PDF Attachment
app.post('/api/send-bill', async (req, res) => {
  let browser;
  try {
    console.log('[API] POST /api/send-bill received');
    
    const { billHTML, emailTo, emailCC, emailBCC, recipientName, billNumber, companyName, grandTotal, amountInWords, servicePeriod } = req.body;

    // Validate input
    if (!billHTML || !emailTo || emailTo.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: billHTML and emailTo'
      });
    }

    // Check if email is configured
    const hasEmailConfig = process.env.EMAIL_USER && process.env.EMAIL_PASSWORD;
    const hasSmtpConfig = process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD;
    
    if (!hasEmailConfig && !hasSmtpConfig) {
      return res.status(500).json({
        success: false,
        message: 'Email service not configured. Please set EMAIL_USER/EMAIL_PASSWORD or SMTP configuration in .env file.'
      });
    }

    // Generate PDF with Puppeteer
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage'
      ]
    });

    const page = await browser.newPage();
    await page.setContent(billHTML, { waitUntil: 'networkidle0' });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      margin: { top: '0.5in', right: '0.5in', bottom: '0.5in', left: '0.5in' },
      printBackground: true
    });

    // Send Email with PDF attachment
    const mailOptions = {
      from: process.env.EMAIL_USER || process.env.SMTP_USER,
      to: emailTo,
      cc: emailCC && emailCC.length > 0 ? emailCC : undefined,
      bcc: emailBCC && emailBCC.length > 0 ? emailBCC : undefined,
      subject: `Service Bill - ${billNumber} | ${companyName}`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #333;">
          <p>Dear ${recipientName},</p>
          <p>Please find attached your service bill for the period: <strong>${servicePeriod}</strong></p>
          <p><strong>Bill Details:</strong></p>
          <ul>
            <li>Bill Number: ${billNumber}</li>
            <li>Grand Total: ${grandTotal}</li>
            <li>Amount in Words: ${amountInWords}</li>
          </ul>
          <p>If you have any questions, please feel free to contact us.</p>
          <p>Best regards,<br/><strong>${companyName}</strong></p>
        </div>
      `,
      attachments: [
        {
          filename: `ServiceBill_${billNumber}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf'
        }
      ]
    };

    // Send the email
    await transporter.sendMail(mailOptions);

    res.json({
      success: true,
      message: 'Service bill sent successfully to ' + emailTo.join(', ')
    });

  } catch (error) {
    console.error('Error sending bill:', error);
    res.status(500).json({
      success: false,
      message: 'Error sending bill: ' + error.message
    });
  } finally {
    if (browser) {
      await browser.close();
    }
  }
});

// Start Server
const PORT = process.env.PORT || 4003;
app.listen(PORT, () => {
  console.log(`Service Bill Generator running on port ${PORT}`);
});
