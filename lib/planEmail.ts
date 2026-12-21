import "server-only";
import { PLANS, getPlan, type PlanId } from "./plans";
import { SITE, SUPPORT, SOCIAL_HTML, SOCIAL_TEXT, esc, sendEmail, emailLayout } from "./email";
import { whatsappLink } from "./contact";

// "Your paid plan is active" email to a business owner (sent via lib/email.ts).

// Same pill colors as .plan-cafe / .plan-negocio in globals.css.
const BADGE: Record<PlanId, { bg: string; fg: string }> = {
  gratis: { bg: "#eceff1", fg: "#546e7a" },
  cafe: { bg: "#ffe0b2", fg: "#e65100" },
  negocio: { bg: "#d1c4e9", fg: "#4527a0" },
};

function fmtDate(ts: number): string {
  return new Date(ts).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "America/La_Paz" });
}

// What the plan includes, from the plan's own limits (so the email follows lib/plans.ts).
function features(planId: PlanId): { strong: string; rest?: string }[] {
  const p = getPlan(planId);
  const out: { strong: string; rest?: string }[] = [];
  if (p.maxClients === null) out.push({ strong: "Clientes ilimitados", rest: `(antes: ${PLANS.gratis.maxClients})` });
  out.push({ strong: p.maxCards === 1 ? "1 tarjeta de sellos" : `${p.maxCards} tarjetas de sellos` });
  if (p.broadcastsPerDay > 0) out.push({ strong: `Hasta ${p.broadcastsPerDay} notificaciones al día`, rest: "a las tarjetas de tus clientes" });
  if (p.segments) out.push({ strong: "Notificaciones por segmento", rest: "de clientes" });
  if (p.maxCashiers > 0) out.push({ strong: `Hasta ${p.maxCashiers} cajeros`, rest: "que solo pueden sellar" });
  if (p.maxMemberships > 0) out.push({ strong: p.maxMemberships === 1 ? "1 programa de membresía VIP" : `${p.maxMemberships} programas de membresía VIP` });
  if (p.removeBranding) out.push({ strong: "Pases sin la marca SoyCasero" });
  return out;
}

export function renderPlanActivatedEmail(opts: { businessName: string; plan: PlanId; planExpiresAt: number | null }) {
  const p = getPlan(opts.plan);
  const badge = BADGE[p.id];
  const name = esc(opts.businessName || "tu negocio");
  const until = opts.planExpiresAt ? fmtDate(opts.planExpiresAt) : null;
  const emoji = p.id === "cafe" ? " ☕" : "";
  const list = features(p.id);

  const subject = `Tu plan ${p.label} está activo${emoji}`;
  const preheader = `${list.map((f) => f.strong).slice(0, 2).join(" y ")}. ${until ? `Vigente hasta el ${until}.` : "Sin fecha de vencimiento."}`;

  const check = `<span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:999px;background:#fdecea;color:#e53935;font-weight:800;font-size:13px;text-align:center;">✓</span>`;
  const rows = list
    .map(
      (f) =>
        `<tr><td width="30" valign="top" style="padding:6px 0;">${check}</td><td style="padding:6px 0;font-size:16px;line-height:1.4;"><strong>${esc(f.strong)}</strong>${
          f.rest ? ` <span style="color:#7f8c8d;">${esc(f.rest)}</span>` : ""
        }</td></tr>`
    )
    .join("");
  const upsell =
    p.id === "negocio"
      ? ""
      : `<p style="margin:24px 0 0;padding-top:20px;border-top:1px solid #e9ecef;font-size:14px;line-height:1.5;color:#7f8c8d;">¿Quieres más tarjetas, cajeros, membresías VIP o quitar la marca SoyCasero de tus pases? Pregúntanos por el plan <span style="display:inline-block;background:${BADGE.negocio.bg};color:${BADGE.negocio.fg};font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.4px;padding:1px 8px;border-radius:999px;vertical-align:1px;">Negocio</span>.</p>`;
  const font = `'Baloo Bhaijaan 2','Baloo',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif`;

  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Baloo+Bhaijaan+2:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>@media (max-width:520px){.shell{padding:16px 10px !important}.card{padding:24px 18px !important}}</style></head>
<body style="margin:0;padding:0;background:#f8f9fa;font-family:${font};">
<div style="display:none;max-height:0;overflow:hidden;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f9fa;"><tr><td class="shell" align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
<tr><td align="center" style="padding:0 0 22px;"><img src="${SITE}/logo-rojo.png" alt="SoyCasero" height="44" style="display:block;height:44px;width:auto;border:0;"></td></tr>
<tr><td class="card" style="background:#ffffff;border:1px solid #e9ecef;border-radius:18px;padding:30px 26px;box-shadow:0 8px 24px rgba(0,0,0,0.1);color:#2c3e50;font-family:${font};">
<span style="display:inline-block;background:${badge.bg};color:${badge.fg};font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.4px;padding:3px 10px;border-radius:999px;">Plan ${esc(p.label)}</span>
<h1 style="margin:14px 0 8px;font-size:26px;line-height:1.15;font-weight:800;color:#2c3e50;">¡Tu plan ${esc(p.label)} está activo!${emoji}</h1>
<p style="margin:0 0 22px;font-size:16px;line-height:1.5;color:#2c3e50;">Hola, <strong>${name}</strong>. Ya puedes usar todo lo que incluye tu nuevo plan. No tienes que hacer nada: los cambios ya están en tu panel.</p>
<p style="margin:0 0 10px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.4px;color:#7f8c8d;">Tu plan incluye</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;">${rows}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f9fa;border:1px solid #e9ecef;border-radius:14px;margin:0 0 24px;"><tr><td style="padding:14px 16px;">
<span style="display:block;font-size:13px;color:#7f8c8d;">${until ? "Vigente hasta" : "Vigencia"}</span>
<span style="display:block;font-size:20px;font-weight:800;color:#2c3e50;">${until ?? "Sin fecha de vencimiento"}</span>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:#e53935;border-radius:14px;">
<a href="${SITE}/dashboard" style="display:block;padding:15px 18px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;font-family:${font};">Ir a mi panel →</a>
</td></tr></table>
${upsell}
</td></tr>
<tr><td align="center" style="padding:22px 10px 0;font-size:13px;line-height:1.5;color:#7f8c8d;font-family:${font};">¿Dudas? Responde a este correo o escríbenos a <a href="mailto:${SUPPORT}" style="color:#e53935;text-decoration:none;">${SUPPORT}</a><br>— El equipo de SoyCasero<br><br>${SOCIAL_HTML}</td></tr>
</table></td></tr></table>
</body></html>`;

  const text = [
    `¡Tu plan ${p.label} está activo!`,
    "",
    `Hola, ${opts.businessName || "tu negocio"}. Ya puedes usar todo lo que incluye tu nuevo plan. No tienes que hacer nada: los cambios ya están en tu panel.`,
    "",
    "Tu plan incluye:",
    ...list.map((f) => `- ${f.strong}${f.rest ? ` ${f.rest}` : ""}`),
    "",
    until ? `Vigente hasta: ${until}` : "Vigencia: sin fecha de vencimiento",
    "",
    `Ir a mi panel: ${SITE}/dashboard`,
    "",
    `¿Dudas? Responde a este correo o escríbenos a ${SUPPORT}.`,
    "— El equipo de SoyCasero",
    "",
    SOCIAL_TEXT,
  ].join("\n");

  return { subject, html, text };
}

// Sends the email. Returns the Resend message id; throws with Resend's message on failure.
export async function sendPlanActivatedEmail(opts: { to: string; businessName: string; plan: PlanId; planExpiresAt: number | null }): Promise<string> {
  return sendEmail({ to: opts.to, ...renderPlanActivatedEmail(opts) });
}

// "Your plan ends in N days" warning (owner-emails cron, see pickPlanWarning). Sent even to
// owners who turned the other owner emails off: it's about a plan they paid for.
export function renderPlanExpiringEmail(opts: { businessName: string; plan: PlanId; planExpiresAt: number; daysLeft: number }) {
  const p = getPlan(opts.plan);
  const name = opts.businessName || "tu negocio";
  const when = opts.daysLeft <= 0 ? "hoy" : opts.daysLeft === 1 ? "mañana" : `en ${opts.daysLeft} días`;
  const date = fmtDate(opts.planExpiresAt);
  // Only what the free plan lacks (Gratis has 1 card too).
  const free = new Set(features("gratis").map((f) => f.strong));
  const lose = features(p.id).map((f) => f.strong).filter((f) => !free.has(f));
  const renew = whatsappLink(`Hola, quiero renovar el plan ${p.label} de SoyCasero para ${name}.`);

  const subject = `Tu plan ${p.label} vence ${when}`;
  const preheader = `Vence el ${date}. Renuévalo por WhatsApp y sigue con todo igual.`;
  const bodyHtml = [
    `<h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;font-weight:800;color:#2c3e50;">⏰ ${esc(subject)}</h1>`,
    `<p style="margin:0 0 14px;">Hola, <strong>${esc(name)}</strong>. Tu plan <strong>${esc(p.label)}</strong> vence el <strong>${esc(date)}</strong>.</p>`,
    `<p style="margin:0 0 14px;">Para renovarlo, escríbenos por WhatsApp y lo activamos por ti. Pagas en bolivianos, sin tarjeta de crédito.</p>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f9fa;border:1px solid #e9ecef;border-radius:14px;margin:6px 0 0;"><tr><td style="padding:14px 16px;font-size:15px;">` +
      `Si no lo renuevas, tu cuenta pasa al plan Gratis. <strong>Tus clientes y sus sellos se quedan</strong>, pero dejas de tener:` +
      `<ul style="margin:8px 0 0;padding-left:20px;">${lose.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></td></tr></table>`,
  ].join("\n");
  const html = emailLayout({ subject, preheader, bodyHtml, cta: { label: "Renovar por WhatsApp", href: renew } });
  const text = [
    `${subject}`,
    "",
    `Hola, ${name}. Tu plan ${p.label} vence el ${date}.`,
    "",
    "Para renovarlo, escríbenos por WhatsApp y lo activamos por ti. Pagas en bolivianos, sin tarjeta de crédito.",
    "",
    "Si no lo renuevas, tu cuenta pasa al plan Gratis. Tus clientes y sus sellos se quedan, pero dejas de tener:",
    ...lose.map((f) => `- ${f}`),
    "",
    `Renovar por WhatsApp: ${renew}`,
    "",
    `¿Dudas? Responde a este correo o escríbenos a ${SUPPORT}.`,
    "— El equipo de SoyCasero",
    "",
    SOCIAL_TEXT,
  ].join("\n");
  return { subject, html, text };
}
