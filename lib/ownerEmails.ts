import "server-only";
import { SITE, SOCIAL_TEXT, esc, emailLayout } from "./email";
import { WHATSAPP_DISPLAY, whatsappLink } from "./whatsapp";
import type { NudgeStage } from "./ownerEmailRules";

// Owner emails: nudges for owners stuck at a step, and the weekly summary.
// Who gets what is decided in lib/ownerEmailRules.ts; this only renders.

type Rendered = { subject: string; html: string; text: string };

const FOOTER_NOTE = `Recibes estos correos porque tienes una cuenta en SoyCasero. Puedes desactivarlos en <a href="${SITE}/account" style="color:#7f8c8d;">Mi cuenta</a>.`;
const FOOTER_TEXT = `${SOCIAL_TEXT}\n\nRecibes estos correos porque tienes una cuenta en SoyCasero. Puedes desactivarlos en ${SITE}/account`;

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
    cta: "Ver mi cartel",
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

// ---------- Welcome email: sent once, right after an owner signs up ----------

const RED = "#e53935";
const SETUP_HELP_TEXT = "Hola, acabo de crear mi cuenta en SoyCasero y quiero asesoramiento para empezar.";
const h2 = (t: string) => `<h2 style="margin:4px 0 6px;font-size:21px;line-height:1.25;font-weight:800;color:#2c3e50;">${t}</h2>`;
const kicker = (t: string) => `<div style="margin:30px 0 0;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:${RED};">${t}</div>`;
// A centered picture; `w` is its display width in px (files are 2x for sharp screens).
const pic = (src: string, alt: string, w: number, caption?: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0 4px;"><tr><td align="center">` +
  `<img src="${src}" alt="${esc(alt)}" width="${w}" style="display:block;width:${w}px;max-width:100%;height:auto;border:0;">` +
  (caption ? `<div style="font-size:13px;color:#7f8c8d;margin-top:8px;">${caption}</div>` : "") +
  `</td></tr></table>`;
const step = (n: number, title: string, body: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;"><tr>` +
  `<td valign="top" width="48"><div style="width:36px;height:36px;border-radius:18px;background:${RED};color:#ffffff;font-weight:800;font-size:18px;line-height:36px;text-align:center;">${n}</div></td>` +
  `<td valign="top"><div style="font-size:18px;font-weight:800;line-height:1.3;color:#2c3e50;">${title}</div><div style="font-size:15px;line-height:1.5;color:#4a5a6a;margin-top:2px;">${body}</div></td>` +
  `</tr></table>`;
// Left cells pad only on the right and right cells only on the left, so the grid lines up with the card's edges.
const feature = (icon: string, title: string, body: string, side: "l" | "r") =>
  `<td width="50%" valign="top" style="padding:${side === "l" ? "6px 6px 6px 0" : "6px 0 6px 6px"};"><div style="background:#f8f9fa;border:1px solid #e9ecef;border-radius:14px;padding:14px 14px 12px;">` +
  `<div style="font-size:26px;line-height:1;">${icon}</div><div style="font-size:15px;font-weight:800;margin-top:8px;color:#2c3e50;">${title}</div>` +
  `<div style="font-size:13px;line-height:1.45;color:#5d6d7e;margin-top:2px;">${body}</div></div></td>`;
const plan = (name: string, price: string, body: string, highlight = false) =>
  `<tr><td style="padding:5px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:${highlight ? `2px solid ${RED}` : "1px solid #e9ecef"};border-radius:14px;"><tr>` +
  `<td valign="middle" width="120" style="padding:12px 14px;"><div style="font-size:16px;font-weight:800;color:#2c3e50;">${name}</div><div style="font-size:15px;font-weight:700;color:${RED};">${price}</div></td>` +
  `<td valign="middle" style="padding:12px 14px 12px 0;font-size:14px;line-height:1.45;color:#4a5a6a;">${body}</td></tr></table></td></tr>`;

// imgBase: where the pictures are served (public/email/*); a local path for previews.
export function renderWelcome(opts: { ownerName?: string; businessName?: string }, imgBase = `${SITE}/email`): Rendered {
  const subject = "¡Bienvenido a SoyCasero! Así conviertes clientes en caseros";
  const greet = `¡${hello(opts.ownerName)}! 👋`;
  const biz = opts.businessName ? ` para <strong>${esc(opts.businessName)}</strong>` : "";
  const img = (f: string) => `${imgBase}/${f}`;

  const bodyHtml = [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${RED};border-radius:16px;margin:0 0 22px;"><tr><td align="center" style="padding:26px 20px 0;">` +
      `<div style="font-size:26px;font-weight:800;line-height:1.15;color:#ffffff;">¡Bienvenido a SoyCasero! 🎉</div>` +
      `<div style="font-size:16px;line-height:1.4;color:#ffffff;opacity:.92;margin:8px 0 18px;">Tu tarjeta de sellos digital, en el celular de tus clientes.</div>` +
      `<img src="${img("bienvenida-telefono.png")}" alt="Tarjetas de sellos en el celular" width="220" style="display:block;width:220px;max-width:100%;height:auto;border:0;">` +
      `</td></tr></table>`,
    p(esc(greet)),
    p(`Tu cuenta${biz} ya está lista. Con SoyCasero, tus clientes guardan una tarjeta de sellos en su celular, <strong>sin descargar ninguna app</strong>, y vuelven por su premio.`),
    p("Te mostramos cómo funciona:"),

    kicker("Cómo funciona"),
    h2("Listo en 3 pasos"),
    step(1, "Crea tu tarjeta", "Sube tu logo, elige tus colores, cuántos sellos y el premio. Toma 2 minutos."),
    pic(img("bienvenida-tarjeta.png"), "Ejemplo de tarjeta de sellos", 280, "Así la verán tus clientes en su Apple Wallet o Google Wallet."),
    step(2, "Pon tu cartel en el mostrador", "Descarga tu cartel en la pestaña <strong>Tarjetas</strong>: viene con tu QR y tu premio, 2 por hoja carta. Tu cliente lo escanea y la tarjeta queda en su celular, con el <strong>primer sello de regalo</strong>."),
    pic(img("bienvenida-cartel.png"), "Cartel para el mostrador", 260, "Tu cartel listo para imprimir."),
    step(3, "Suma sellos con un toque", "En <strong>Sumar sello</strong>, escanea el código de su tarjeta con la cámara de tu celular o escribe su número. El sello le aparece al instante."),

    kicker("Lo que SoyCasero hace por ti"),
    h2("Tú atiendes, nosotros les recordamos volver"),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;"><tr>` +
      feature("🔔", "Avisos al instante", "Bienvenida, nuevo sello y tarjeta completa llegan como notificación a su celular.", "l") +
      feature("⏰", "Recordatorios automáticos", "Si no vuelve, le recordamos su tarjeta. Tú no haces nada.", "r") +
      `</tr><tr>` +
      feature("🤝", "Programa de referidos", "Tus clientes invitan a sus amigos y ganan un sello.", "l") +
      feature("🎂", "Regalo de cumpleaños", "En su cumpleaños le sumamos sellos de regalo y le llega un saludo.", "r") +
      `</tr></table>`,
    pic(img("bienvenida-avisos.jpg"), "Notificaciones de SoyCasero en el celular", 300, "Así le llegan los avisos a tus clientes."),

    kicker("Recordatorio por ubicación"),
    h2("📍 Cuando pasa cerca, su tarjeta aparece"),
    p("Agrega la ubicación de tu local y, cuando un casero con <strong>iPhone</strong> pase cerca, su tarjeta aparecerá en la pantalla de bloqueo con un recordatorio como <strong>«Te faltan 2 sellos para tu premio»</strong>. Es la mejor invitación a entrar."),
    pic(img("bienvenida-ubicacion.jpg"), "Tarjeta de SoyCasero en la pantalla de bloqueo del iPhone", 220, "Imagen referencial: así aparece en el iPhone de tu casero."),
    p(`Actívalo en 1 minuto: en <a href="${SITE}/account" style="color:${RED};font-weight:700;text-decoration:none;">Mi cuenta → Ubicación del local</a>, usa tu ubicación actual o pega el enlace de Google Maps de tu local. Funciona en todos los planes.`),

    kicker("Tu panel"),
    h2("Conoce a tus caseros"),
    p("Mira cuántos caseros tienes, quién vuelve, quién se aleja y quién está a un sello de su premio. Y los lunes te enviamos un resumen de tu semana."),
    pic(img("bienvenida-panel.png"), "Panel de SoyCasero con estadísticas de caseros", 430, "Las analíticas avanzadas están en los planes Café y Negocio."),

    kicker("Planes"),
    h2("Empieza gratis, crece cuando quieras"),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;">` +
      plan("Gratis", "Bs 0", "1 tarjeta, hasta 50 caseros, recordatorios automáticos y referidos.") +
      plan("Café", "Bs 99/mes", "Caseros ilimitados, mensajes promocionales y analíticas avanzadas.", true) +
      plan("Negocio", "Bs 249/mes", "Hasta 3 tarjetas, mensajes por segmento, membresías VIP y cajeros.") +
      `</table>`,
    `<div style="font-size:13px;color:#7f8c8d;margin:0 0 6px;">Sin contratos. Los planes de pago se activan por WhatsApp.</div>`,

    kicker("Un consejo"),
    tip("💬 <strong>Ofrécela al cobrar.</strong> Lo que mejor funciona es decir:<br>«¿Quieres tu tarjeta de sellos? Escanea este QR: es gratis, se guarda en tu celular y ya te regalo el primer sello.»"),

    kicker("¿Te ayudamos?"),
    h2("Asesoramiento gratis"),
    p(`No tienes que hacerlo solo. Te ayudamos a elegir el premio, crear tu tarjeta y dejar tu cartel listo para el mostrador. Escríbenos por <a href="${whatsappLink(SETUP_HELP_TEXT)}" style="color:${RED};font-weight:700;text-decoration:none;">WhatsApp al ${WHATSAPP_DISPLAY}</a> o responde este correo.`),
  ].join("\n");

  const html = emailLayout({
    subject,
    preheader: "Tu cuenta está lista: crea tu tarjeta, pon tu cartel y suma sellos con un toque.",
    bodyHtml,
    cta: { label: "Crear mi tarjeta", href: `${SITE}/dashboard` },
    footerNote: FOOTER_NOTE,
  });
  const text = [
    "¡Bienvenido a SoyCasero!",
    "",
    `${greet}`,
    "",
    `Tu cuenta${opts.businessName ? ` para ${opts.businessName}` : ""} ya está lista. Con SoyCasero, tus clientes guardan una tarjeta de sellos en su celular, sin descargar ninguna app, y vuelven por su premio.`,
    "",
    "CÓMO FUNCIONA",
    "1. Crea tu tarjeta: tu logo, tus colores, cuántos sellos y el premio. Toma 2 minutos.",
    "2. Pon tu cartel en el mostrador: descárgalo en la pestaña Tarjetas. Tu cliente escanea el QR y recibe el primer sello de regalo.",
    "3. Suma sellos con un toque: en Sumar sello, escanea su código o escribe su número.",
    "",
    "LO QUE SOYCASERO HACE POR TI",
    "- Avisos al instante: bienvenida, nuevo sello y tarjeta completa.",
    "- Recordatorios automáticos si tu cliente no vuelve.",
    "- Programa de referidos: tus clientes invitan amigos y ganan un sello.",
    "- Regalo de cumpleaños: le sumamos sellos de regalo y le llega un saludo.",
    "",
    "RECORDATORIO POR UBICACIÓN",
    "Agrega la ubicación de tu local y, cuando un casero con iPhone pase cerca, su tarjeta aparecerá en la pantalla de bloqueo con un recordatorio como «Te faltan 2 sellos para tu premio».",
    `Actívalo en Mi cuenta → Ubicación del local: ${SITE}/account (todos los planes).`,
    "",
    "PLANES",
    "- Gratis (Bs 0): 1 tarjeta, hasta 50 caseros.",
    "- Café (Bs 99/mes): caseros ilimitados, mensajes promocionales, analíticas avanzadas.",
    "- Negocio (Bs 249/mes): hasta 3 tarjetas, mensajes por segmento, membresías VIP, cajeros.",
    "",
    "Consejo: ofrécela al cobrar. «¿Quieres tu tarjeta de sellos? Escanea este QR: es gratis, se guarda en tu celular y ya te regalo el primer sello.»",
    "",
    `ASESORAMIENTO GRATIS`,
    `No tienes que hacerlo solo: te ayudamos a elegir el premio, crear tu tarjeta y dejar tu cartel listo. Escríbenos por WhatsApp al ${WHATSAPP_DISPLAY} (${whatsappLink(SETUP_HELP_TEXT)}) o responde este correo.`,
    "",
    `Crear mi tarjeta: ${SITE}/dashboard`,
    "",
    FOOTER_TEXT,
  ].join("\n");
  return { subject, html, text };
}
