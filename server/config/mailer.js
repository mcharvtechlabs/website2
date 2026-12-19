import "dotenv/config";
import nodemailer from "nodemailer";

const requiredEnvironmentVariables = [
  "SMTP_USER",
  "SMTP_PASS"
];

for (const variableName of requiredEnvironmentVariables) {
  if (!process.env[variableName]) {
    console.warn(`Missing email environment variable: ${variableName}`);
  }
}

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.hostinger.com",
  port: Number(process.env.SMTP_PORT || 465),
  secure: String(process.env.SMTP_SECURE || "true") === "true",
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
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
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
    html,
    attachments
  });
}

export default transporter;