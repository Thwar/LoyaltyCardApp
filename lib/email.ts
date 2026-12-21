import "server-only";

// Shared email plumbing: sending through Resend
// (https://resend.com/docs/api-reference/emails/send-email) and the branded layout.
// Needs RESEND_API_KEY and a sender on a domain verified in Resend; EMAIL_FROM
// overrides the sender.

export const SITE = "https://www.soycasero.com";
export const SUPPORT = "admin@soycasero.com";
const FROM = process.env.EMAIL_FROM || `SoyCasero <${SUPPORT}>`;
export const FONT = `'Baloo Bhaijaan 2','Baloo',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif`;
const FACEBOOK = "https://www.facebook.com/SoyCasero";
const INSTAGRAM = "https://www.instagram.com/soycasero.bo/";
// "Síguenos" line for the bottom of every email.
export const SOCIAL_HTML = `Síguenos en <a href="${FACEBOOK}" style="color:#e53935;text-decoration:none;">Facebook</a> · <a href="${INSTAGRAM}" style="color:#e53935;text-decoration:none;">Instagram</a>`;
export const SOCIAL_TEXT = `Síguenos: Facebook ${FACEBOOK} · Instagram ${INSTAGRAM}`;

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// Sends one email. Returns the Resend message id; throws with Resend's message on failure.
export async function sendEmail(opts: { to: string; subject: string; html: string; text: string }): Promise<string> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY no está configurada.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [opts.to], reply_to: SUPPORT, subject: opts.subject, html: opts.html, text: opts.text }),
  });
  const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok || !json.id) throw new Error(json.message || `Resend respondió ${res.status}.`);
  return json.id;
}

// The branded shell (logo, white card, red button, footer) used by the owner emails.
// `bodyHtml` is trusted markup built by the caller with esc() on any user text.
export function emailLayout(opts: { subject: string; preheader: string; bodyHtml: string; cta: { label: string; href: string }; footerNote?: string }): string {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(opts.subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Baloo+Bhaijaan+2:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>@media (max-width:520px){.shell{padding:16px 10px !important}.card{padding:24px 18px !important}}</style></head>
<body style="margin:0;padding:0;background:#f8f9fa;font-family:${FONT};">
<div style="display:none;max-height:0;overflow:hidden;">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f9fa;"><tr><td class="shell" align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
<tr><td align="center" style="padding:0 0 22px;"><img src="${SITE}/logo-rojo.png" alt="SoyCasero" height="44" style="display:block;height:44px;width:auto;border:0;"></td></tr>
<tr><td class="card" style="background:#ffffff;border:1px solid #e9ecef;border-radius:18px;padding:30px 26px;box-shadow:0 8px 24px rgba(0,0,0,0.1);color:#2c3e50;font-family:${FONT};font-size:16px;line-height:1.5;">
${opts.bodyHtml}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td align="center" style="background:#e53935;border-radius:14px;">
<a href="${opts.cta.href}" style="display:block;padding:15px 18px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;font-family:${FONT};">${esc(opts.cta.label)} →</a>
</td></tr></table>
</td></tr>
<tr><td align="center" style="padding:22px 10px 0;font-size:13px;line-height:1.5;color:#7f8c8d;font-family:${FONT};">¿Dudas? Responde a este correo o escríbenos a <a href="mailto:${SUPPORT}" style="color:#e53935;text-decoration:none;">${SUPPORT}</a><br>— El equipo de SoyCasero<br><br>${SOCIAL_HTML}${
    opts.footerNote ? `<br><br><span style="font-size:12px;">${opts.footerNote}</span>` : ""
  }</td></tr>
</table></td></tr></table>
</body></html>`;
}
