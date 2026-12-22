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
  deliver({ to, subject, text, html }).catch(() => {}); // already logged; never breaks the request
}

// Logs a failure and returns the promise (so a caller that must know can await it, see sendCodeMail)
function deliver({ to, subject, text, html }) {
  return getTransporter()
    .sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html })
    .catch((err) => {
      console.warn(`✗ Email to ${to} failed: ${err.message}`);
      throw err;
    });
}

// "Confirm your identity" email: the 6-digit code in one box per digit (tables, so every mail app draws it the same).
// `reason` says what the code is for; `minutes` is how long it works.
export function codeMailHtml({ name, code, reason, minutes }) {
  const box = (d) =>
    `<td style="width:40px;height:52px;background:#ffffff;border-radius:6px;text-align:center;vertical-align:middle;font:600 26px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#111827">${escapeHtml(d)}</td>`;
  const gap = '<td style="width:8px"></td>';
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:8px;color:#1f2937">
  <h1 style="margin:16px 0 18px;font-size:26px;font-weight:500;color:#111827">Confirm your identity</h1>
  <div style="background:#eef1f6;border-radius:16px;padding:22px 24px">
    <p style="margin:0 0 14px;font-size:15px;color:#374151">Code Requested</p>
    <table role="presentation" cellspacing="0" cellpadding="0" style="border-collapse:separate"><tr>${[...code].map(box).join(gap)}</tr></table>
  </div>
  <p style="margin:18px 4px 6px;line-height:1.6">Hi ${escapeHtml(name)}, ${escapeHtml(reason)}</p>
  <p style="margin:0 4px 6px;line-height:1.6;font-size:14px;color:#4b5563">The code works once, for ${minutes} minutes. If this wasn't you, ignore this email and nothing changes.</p>
  <p style="margin:18px 4px 0;font-size:12px;color:#6b7280">VSE Sport Centre · Parit Raja · Mon – Sat, 11 AM – 7 PM</p>
</div>`;
}

// Returns the send's promise: a code the customer never receives is useless, so the routes await it and report a failure
export function sendCodeMail({ to, name, code, reason, minutes }) {
  if (!mailConfigured() || !to) return Promise.resolve();
  const text = ["Confirm your identity", "", `Code requested: ${code}`, "", `Hi ${name}, ${reason}`, `The code works once, for ${minutes} minutes. If this wasn't you, ignore this email.`, "", "VSE Sport Centre · Parit Raja"].join("\n");
  return deliver({ to, subject: `${code} is your verification code · VSE Sport Centre`, text, html: codeMailHtml({ name, code, reason, minutes }) });
}
