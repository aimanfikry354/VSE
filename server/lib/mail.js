// Email through any SMTP account (e.g. Gmail with an app password), configured in server/.env:
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
// Without them, emails are skipped and the website notification bell still works.
// Sending never blocks or breaks the request that triggered it: failures are only logged.
import nodemailer from "nodemailer";

let transporter = null;

export function mailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// A short, plain branded email. `lines` are paragraphs of plain text; `action` ({ label, url }) adds a button
// (and the link itself, for mail apps that hide buttons).
export function sendMail({ to, subject, heading, lines, action, footer }) {
  if (!mailConfigured() || !to) return;
  const actionText = action ? ["", `${action.label}: ${action.url}`] : [];
  const text = [heading, "", ...lines, ...actionText, "", footer || "VSE Sport Centre · Parit Raja · Mon – Sat, 11 AM – 7 PM"].join("\n");
  const button = action
    ? `<p style="margin:18px 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#2f4858;color:#fff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px">${escapeHtml(action.label)}</a></p>
    <p style="margin:0 0 10px;font-size:12px;color:#6b7280;word-break:break-all">Or open this link: ${escapeHtml(action.url)}</p>`
    : "";
  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;color:#1f2937">
  <div style="background:#2f4858;color:#fff;padding:16px 20px;border-radius:12px 12px 0 0;font-weight:700">VSE Sport Centre</div>
  <div style="border:1px solid #e5e7eb;border-top:none;padding:20px;border-radius:0 0 12px 12px">
    <h2 style="margin:0 0 12px;font-size:18px">${escapeHtml(heading)}</h2>
    ${lines.map((l) => `<p style="margin:0 0 10px;line-height:1.6">${escapeHtml(l)}</p>`).join("")}
    ${button}
    <p style="margin:16px 0 0;font-size:12px;color:#6b7280">${escapeHtml(footer || "VSE Sport Centre · Parit Raja · Mon – Sat, 11 AM – 7 PM")}</p>
  </div>
</div>`;
  getTransporter()
    .sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html })
    .catch((err) => console.warn(`✗ Email to ${to} failed: ${err.message}`));
}
