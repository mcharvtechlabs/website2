const express = require('express');
const cors = require('cors');
const PDFDocument = require('pdfkit');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Serve static files from frontend directory
app.use(express.static(path.join(__dirname, '../frontend')));

// API endpoint to generate letter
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

    // Create PDF
    const doc = new PDFDocument({
      margin: 50
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="letter.pdf"');

    doc.pipe(res);

    // Company Header
    doc.fontSize(14).font('Helvetica-Bold').text(companyName, { align: 'left' });
    doc.fontSize(10).font('Helvetica').text(companyAddress);
    doc.text(`Email: ${companyEmail}`);
    doc.text(`Phone: ${companyPhone}`);
    doc.moveDown();

    // Date
    doc.fontSize(10).text(`Date: ${date}`);
    doc.moveDown();

    // Recipient Address (To:)
    doc.fontSize(10).font('Helvetica-Bold').text('To:');
    doc.font('Helvetica').text(recipientName);
    doc.text(recipientAddress);
    doc.moveDown();

    // Subject
    doc.fontSize(10).font('Helvetica-Bold').text(`Subject: ${subject}`);
    doc.moveDown();

    // Salutation
    doc.fontSize(10).font('Helvetica').text(`${salutation},`);
    doc.moveDown();

    // Body
    doc.fontSize(10).text(body, {
      align: 'justify',
      lineGap: 5
    });
    doc.moveDown();

    // Closing
    doc.fontSize(10).text(closingStatement);
    doc.moveDown();

    // Signature area
    doc.moveDown();
    doc.text(senderName);
    doc.text(senderTitle);

    // Place
    doc.moveDown();
    doc.fontSize(9).text(`Place: ${place}`);

    doc.end();

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API endpoint to preview letter (returns HTML)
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

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .letter-container { max-width: 8.5in; margin: 0 auto; padding: 1in; background: white; box-shadow: 0 0 10px rgba(0,0,0,0.1); }
          .header { margin-bottom: 30px; border-bottom: 2px solid #d4af37; padding-bottom: 20px; }
          .company-name { font-size: 18px; font-weight: bold; color: #1a3a52; }
          .company-info { font-size: 11px; color: #666; margin-top: 5px; }
          .date { font-size: 11px; margin-bottom: 20px; }
          .recipient { font-size: 11px; margin-bottom: 20px; }
          .subject { font-weight: bold; font-size: 11px; margin-bottom: 15px; }
          .salutation { font-size: 11px; margin-bottom: 15px; }
          .body { font-size: 11px; text-align: justify; margin-bottom: 20px; line-height: 1.8; }
          .closing { font-size: 11px; margin-bottom: 30px; }
          .signature { font-size: 11px; }
          .place { font-size: 10px; color: #666; margin-top: 15px; }
          @media print { .letter-container { box-shadow: none; } }
        </style>
      </head>
      <body>
        <div class="letter-container">
          <div class="header">
            <div class="company-name">${companyName}</div>
            <div class="company-info">
              ${companyAddress}<br>
              Email: ${companyEmail}<br>
              Phone: ${companyPhone}
            </div>
          </div>
          
          <div class="date">${date}</div>
          
          <div class="recipient">
            <strong>To:</strong><br>
            ${recipientName}<br>
            ${recipientAddress}
          </div>
          
          <div class="subject">Subject: ${subject}</div>
          
          <div class="salutation">${salutation},</div>
          
          <div class="body">${body.replace(/\n/g, '<br>')}</div>
          
          <div class="closing">${closingStatement}</div>
          
          <div class="signature">
            ${senderName}<br>
            ${senderTitle}
          </div>
          
          <div class="place">Place: ${place}</div>
        </div>
      </body>
      </html>
    `;

    res.setHeader('Content-Type', 'text/html');
    res.send(html);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 3006;
app.listen(PORT, () => {
  console.log(`Letter Generator API running on port ${PORT}`);
});
