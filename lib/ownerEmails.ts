import "server-only";
import { SITE, esc, emailLayout } from "./email";
import type { NudgeStage } from "./ownerEmailRules";

// Owner emails: nudges for owners stuck at a step, and the weekly summary.
// Who gets what is decided in lib/ownerEmailRules.ts; this only renders.

type Rendered = { subject: string; html: string; text: string };

const FOOTER_NOTE = `Recibes estos correos porque tienes una cuenta en SoyCasero. Puedes desactivarlos en <a href="${SITE}/account" style="color:#7f8c8d;">Mi cuenta</a>.`;
const FOOTER_TEXT = `Recibes estos correos porque tienes una cuenta en SoyCasero. Puedes desactivarlos en ${SITE}/account`;

function hello(ownerName?: string): string {
  const first = (ownerName || "").trim().split(/\s+/)[0];
  return first ? `Hola, ${first}` : "Hola";
}

const p = (html: string) => `<p style="margin:0 0 14px;">${html}</p>`;
const h1 = (t: string) => `<h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;font-weight:800;color:#2c3e50;">${esc(t)}</h1>`;
const tip = (html: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f9fa;border:1px solid #e9ecef;border-radius:14px;margin:6px 0 0;"><tr><td style="padding:14px 16px;font-size:15px;">${html}</td></tr></table>`;

// Copy for each nudge: [subject, heading, paragraphs, optional tip, cta label].
const NUDGES: Record<`${NudgeStage}-d${number}`, { subject: string; heading: string; body: string[]; tip?: string; cta: string }> = {
  "noCard-d1": {
    subject: "Tu tarjeta de sellos está a 2 minutos",
    heading: "Tu tarjeta está a 2 minutos",
    body: [
      "Creaste tu cuenta en SoyCasero, pero todavía no tienes tu tarjeta de sellos.",
      "Elige tus colores y la recompensa, y listo: tus caseros la guardan en su celular (Apple o Google Wallet) sin descargar ninguna app.",
    ],
    cta: "Crear mi tarjeta",
  },
  "noCard-d3": {
    subject: "¿Qué premio les darás a tus caseros?",
    heading: "¿Qué premio darás?",
    body: ["Lo más difícil de la tarjeta es elegir la recompensa. Algunas ideas que funcionan:"],
    tip: "☕ «Tu 10.º café, gratis»<br>✂️ «Tu 6.º corte, gratis»<br>🍕 «Una pizza gratis al completar 8 sellos»<br>🎁 «Un postre de regalo al llegar a 5»",
    cta: "Crear mi tarjeta",
  },
  "noCard-d7": {
    subject: "¿Te ayudamos a armar tu tarjeta?",
    heading: "¿Te ayudamos?",
    body: [
      "Vimos que tu tarjeta de sellos todavía no está lista.",
      "Responde a este correo con tu logo y la recompensa que quieres dar, y te ayudamos a dejarla lista.",
    ],
    cta: "Crear mi tarjeta",
  },
  "noClients-d1": {
    subject: "Imprime tu cartel y ponlo en el mostrador",
    heading: "¡Tu tarjeta está lista!",
    body: [
      "El siguiente paso: que tus caseros la vean. Descarga tu cartel desde tu panel (ya viene con tu QR y tu premio), imprímelo y ponlo junto a la caja.",
      "Tus caseros lo escanean, escriben su nombre y la tarjeta queda en su celular, con el primer sello de regalo.",
    ],
    cta: "Descargar mi cartel",
  },
  "noClients-d3": {
    subject: "Qué decirle a tu primer casero",
    heading: "Tu primer casero",
    body: ["Lo que mejor funciona es ofrecerla al momento de cobrar. Por ejemplo:"],
    tip: "«¿Quieres tu tarjeta de sellos? Escanea este QR: es gratis, se guarda en tu celular y ya te regalo el primer sello.»",
    cta: "Ver mi QR",
  },
  "noClients-d7": {
    subject: "¿Necesitas ayuda para arrancar?",
    heading: "¿Te ayudamos a arrancar?",
    body: [
      "Tu tarjeta está lista, pero todavía no tiene caseros.",
      "Responde a este correo y cuéntanos cómo es tu negocio: te damos ideas para conseguir tus primeros clientes.",
    ],
    cta: "Ir a mi panel",
  },
};

export function renderNudge(key: string, opts: { ownerName?: string; businessName: string }): Rendered | null {
  const n = NUDGES[key as keyof typeof NUDGES];
  if (!n) return null;
  const greet = `${hello(opts.ownerName)}:`;
  const bodyHtml = [h1(n.heading), p(esc(greet)), ...n.body.map((t) => p(esc(t))), n.tip ? tip(n.tip) : ""].join("\n");
  const html = emailLayout({ subject: n.subject, preheader: n.body[0], bodyHtml, cta: { label: n.cta, href: `${SITE}/dashboard` }, footerNote: FOOTER_NOTE });
  const text = [n.heading, "", greet, "", ...n.body, ...(n.tip ? ["", n.tip.replace(/<br>/g, "\n")] : []), "", `${n.cta}: ${SITE}/dashboard`, "", FOOTER_TEXT].join("\n");
  return { subject: n.subject, html, text };
}

export interface WeeklyStats {
  businessName: string;
  ownerName?: string;
  stamps7: number;
  newClients7: number;
  rewards7: number;
  reminders7: number;
  nearReward: number; // 1 stamp away right now
  inactive30: number; // no visit in 30+ days
  paid: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function renderWeeklySummary(s: WeeklyStats): Rendered {
  const biz = s.businessName || "tu negocio";
  const subject = s.stamps7 > 0 ? `Tu semana en ${biz}: ${plural(s.stamps7, "sello", "sellos")}` : `Tu semana en ${biz}`;
  const preheader =
    s.stamps7 > 0
      ? `${plural(s.newClients7, "casero nuevo", "caseros nuevos")} y ${plural(s.rewards7, "premio canjeado", "premios canjeados")}.`
      : "Tus caseros te esperan: así va tu tarjeta.";

  // Left cells pad only on the right and right cells only on the left, so the grid lines up with the card's edges.
  const cell = (value: number, label: string, side: "l" | "r") =>
    `<td width="50%" style="padding:${side === "l" ? "6px 6px 6px 0" : "6px 0 6px 6px"};"><div style="background:#f8f9fa;border:1px solid #e9ecef;border-radius:14px;padding:12px 14px;"><div style="font-size:26px;font-weight:800;color:#2c3e50;line-height:1.1;">${value}</div><div style="font-size:13px;color:#7f8c8d;">${esc(label)}</div></div></td>`;
  const grid = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 10px;"><tr>${cell(s.stamps7, "Sellos", "l")}${cell(
    s.newClients7,
    "Caseros nuevos",
    "r"
  )}</tr><tr>${cell(s.rewards7, "Premios canjeados", "l")}${cell(s.reminders7, "Recordatorios enviados", "r")}</tr></table>`;

  const tips: string[] = [];
  if (s.nearReward > 0) tips.push(`🎯 <strong>${plural(s.nearReward, "casero está", "caseros están")} a 1 sello de su premio.</strong> ${s.nearReward === 1 ? "Cuando vuelva, ¡felicítalo!" : "Cuando vuelvan, ¡felicítalos!"}`);
  if (s.inactive30 > 0) {
    tips.push(
      `💤 <strong>${plural(s.inactive30, "casero lleva", "caseros llevan")} más de 30 días sin venir.</strong> ${
        s.paid ? "Envíales una promoción desde tu panel para que vuelvan." : "Con el plan Café puedes enviarles una promoción para que vuelvan."
      }`
    );
  }
  if (s.stamps7 === 0) tips.push("Esta semana no se dieron sellos. ¿Tu QR sigue a la vista en el mostrador?");

  const bodyHtml = [
    h1("Tu semana en SoyCasero"),
    p(`${esc(hello(s.ownerName))}. Así le fue a <strong>${esc(biz)}</strong> en los últimos 7 días:`),
    grid,
    ...tips.map((t) => tip(t)),
  ].join("\n");
  const html = emailLayout({ subject, preheader, bodyHtml, cta: { label: "Ver mi panel", href: `${SITE}/dashboard` }, footerNote: FOOTER_NOTE });
  const text = [
    `Tu semana en ${biz}`,
    "",
    `Sellos: ${s.stamps7}`,
    `Caseros nuevos: ${s.newClients7}`,
    `Premios canjeados: ${s.rewards7}`,
    `Recordatorios enviados: ${s.reminders7}`,
    ...tips.map((t) => `\n${t.replace(/<[^>]+>/g, "")}`),
    "",
    `Ver mi panel: ${SITE}/dashboard`,
    "",
    FOOTER_TEXT,
  ].join("\n");
  return { subject, html, text };
}
