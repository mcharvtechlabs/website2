import "dotenv/config";
import nodemailer from "nodemailer";

// Accept both naming styles used in this project's environments
const smtpUser = process.env.SMTP_USER || process.env.EMAIL_USER;
const smtpPass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD || process.env.EMAIL_PASSWORD;

if (!smtpUser) console.warn("Missing email environment variable: SMTP_USER");
if (!smtpPass) console.warn("Missing email environment variable: SMTP_PASS (or SMTP_PASSWORD)");

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.hostinger.com",
  port: Number(process.env.SMTP_PORT || 465),
  secure: String(process.env.SMTP_SECURE || "true") === "true",
  auth: {
    user: smtpUser,
    pass: smtpPass
  }
});

export async function verifyMailer() {
  await transporter.verify();
  console.log("Hostinger SMTP connection verified");
}

export async function sendEmail({
  to,
  subject,
  text = "",
  html = "",
  attachments = []
}) {
  if (!to) {
    throw new Error("Email recipient is required");
  }

  if (!subject) {
    throw new Error("Email subject is required");
  }

  return transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.EMAIL_FROM || smtpUser,
    to,
    subject,
    text,
    html,
    attachments
  });
}

export default transporter;