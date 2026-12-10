# Service Bill Generator

A professional service bill generator application for MCHARV TECHLABS that allows you to create, customize, and download professional service bills as PDFs, with email delivery support.

## Features

✨ **Core Features:**
- ✅ Professional service bill template with company branding
- ✅ Employee/Client details management
- ✅ Dynamic service items with quantity and rates
- ✅ GST/Tax calculation
- ✅ Amount in words conversion (Indian Rupees)
- ✅ Bank details integration
- ✅ PDF download capability
- ✅ Email sending with PDF attachment
- ✅ Real-time preview
- ✅ Responsive design

## Application Structure

```
apps/service-bill-generator/
├── backend/
│   ├── server.js          # Express server with PDF generation and email APIs
│   └── package.json       # Backend dependencies
└── frontend/
    ├── index.html         # Main HTML with tabs and forms
    ├── styles.css         # Responsive styling
    └── script.js          # Frontend logic and bill generation
```

## Installation & Setup

### 1. Backend Setup

Navigate to the backend directory:
```bash
cd apps/service-bill-generator/backend
npm install
```

### 2. Environment Configuration

Create a `.env` file in the backend directory with email configuration:

```env
# Email Configuration
EMAIL_SERVICE=gmail
EMAIL_USER=your-email@gmail.com
EMAIL_PASSWORD=your-app-password

# OR use custom SMTP:
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@example.com
SMTP_PASSWORD=your-password

PORT=4003
NODE_ENV=development
```

**Note:** For Gmail, use an [App Password](https://support.google.com/accounts/answer/185833) instead of your regular password.

### 3. Start the Backend Server

```bash
npm start
# or for development with auto-reload
npm run dev
```

The server will run on `http://localhost:4003`

## Usage

### 1. Access the Application

- **From Dashboard:** Go to Admin Dashboard → Service Bill Generator
- **Direct URL:** `http://localhost:3000/apps/service-bill-generator/`

### 2. Fill in Details

#### Company Details Tab
- Company name, email, phone
- Company address
- GST/Tax ID
- Bank account information
- Website URL

#### Bill Details Tab
- Bill number and date
- Service period
- Due date
- Recipient (Employee/Client) details
- Recipient company information

#### Services Tab
- Add multiple service descriptions
- Set quantity and rate for each service
- Apply GST/Tax rate
- System automatically calculates totals

#### Preview Tab
- View professional bill preview
- Download as PDF
- All changes update in real-time

#### Send Bill Tab
- Enter recipient email(s)
- Add CC and BCC emails
- Send bill via email with PDF attachment

### 3. Download PDF

Click **"📥 Download PDF"** in the Preview tab to download the bill as a PDF file.

### 4. Send via Email

1. Go to **"✉️ Send Bill"** tab
2. Enter recipient email(s) - multiple emails separated by commas
3. (Optional) Add CC and BCC emails
4. Click **"📧 Send Service Bill"**

The system will generate a PDF and send it via email with a professional message.

## API Endpoints

### 1. Health Check
**GET** `/api/health`
```json
{ "status": "Service Bill Generator Server is running" }
```

### 2. Generate PDF
**POST** `/api/generate-pdf`
```json
{
  "billHTML": "<html>...</html>"
}
```
Returns: PDF file (application/pdf)

### 3. Send Bill via Email
**POST** `/api/send-bill`
```json
{
  "billHTML": "<html>...</html>",
  "emailTo": ["email1@example.com", "email2@example.com"],
  "emailCC": ["cc@example.com"],
  "emailBCC": ["bcc@example.com"],
  "recipientName": "John Doe",
  "billNumber": "BILL-2024-001",
  "companyName": "MCHARV TECHLABS",
  "grandTotal": "₹1,98,000.00",
  "amountInWords": "One Lakh Ninety Eight Thousand Rupees",
  "servicePeriod": "Jan 2024 - Jan 2024"
}
```
Returns: JSON response with success/error message

## Customization

### Change Default Company Details

Edit the `billData` object in `frontend/script.js`:

```javascript
let billData = {
    companyName: 'YOUR COMPANY NAME',
    companyAddress: 'Your address',
    companyEmail: 'your-email@example.com',
    companyPhone: 'Your phone',
    companyGST: 'Your GST ID',
    // ... other details
};
```

### Modify Invoice Template

Edit the `generateBill()` function in `frontend/script.js` to customize the bill layout and styling.

### Change Currency

Update currency symbol in `frontend/script.js`:
```javascript
billData.currency = 'INR'; // or any other currency
```

### Customize Color Scheme

Edit `frontend/styles.css`:
```css
/* Change primary color */
background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
```

## Troubleshooting

### PDF Download Not Working
- Ensure backend server is running on port 4003
- Check browser console for CORS errors
- Verify Puppeteer is installed: `npm list puppeteer`

### Email Not Sending
- Verify `.env` file credentials are correct
- Check email service configuration (Gmail requires App Password)
- Ensure SMTP host/port is accessible
- Check browser console for error messages
- Verify recipient email format

### Bill Preview Not Updating
- Ensure JavaScript is enabled in browser
- Try refreshing the page
- Check browser console for JavaScript errors

## Browser Compatibility

- Chrome/Chromium 90+
- Firefox 88+
- Safari 14+
- Edge 90+

## Security Notes

- ⚠️ Never commit `.env` file with credentials
- Store sensitive data in environment variables
- Use HTTPS in production
- Implement proper authentication/authorization
- Validate all user inputs before processing
- Use secure email protocols (TLS/SSL)

## Dependencies

**Backend:**
- express: Web framework
- puppeteer: PDF generation
- nodemailer: Email sending
- cors: Cross-origin resource sharing
- body-parser: Request parsing
- dotenv: Environment variables

**Frontend:**
- Vanilla HTML5/CSS3
- JavaScript (ES6+)
- Fetch API for HTTP requests

## Future Enhancements

🚀 Potential improvements:
- [ ] Multiple bill templates
- [ ] Recurring bills
- [ ] Bill history/archive
- [ ] Digital signature support
- [ ] Multi-currency support
- [ ] Bulk bill generation
- [ ] Integration with payment gateways
- [ ] Bill analytics and reporting
- [ ] Dark/Light theme toggle
- [ ] Localization (multiple languages)

## Support

For issues or questions, please contact:
- Email: info@mcharvtechlabs.com
- Phone: +44 7775000667
- Website: https://mcharvtechlabs.com

## License

MIT License - © 2024 MCHARV TECHLABS PRIVATE LIMITED

---

**Last Updated:** July 2024
**Version:** 1.0.0
