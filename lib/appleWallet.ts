import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PKPass } from "passkit-generator";
import type { CustomerCard, LoyaltyCard, Member, MembershipProgram } from "./types";
import { renderStampStrip } from "./stampStrip";
import { squareLogo } from "./logo";
import { memberStatus, visitsRemaining, MEMBER_STATUS_LABEL } from "./membership";

// Apple Wallet pass generation. Phase A: issuance only (a static .pkpass the
// customer adds to their iPhone). Live updates (PassKit web service + APNs) come
// in Phase B. Gated behind env vars, mirroring the Google Wallet helper.

export function appleConfigured(): boolean {
  return !!(
    process.env.APPLE_PASS_TYPE_ID &&
    process.env.APPLE_TEAM_ID &&
    process.env.APPLE_SIGNER_CERT &&
    process.env.APPLE_SIGNER_KEY &&
    process.env.APPLE_WWDR
  );
}

function fromBase64(v: string | undefined, label: string): Buffer {
  if (!v || !v.trim()) throw new Error(`${label} no está configurado.`);
  return Buffer.from(v.trim(), "base64");
}

// Deterministic per-pass authentication token (no DB storage needed). The
// PassKit web service verifies the "Authorization: ApplePass <token>" header
// by recomputing this from the serial number.
export function passAuthToken(serialNumber: string): string {
  const secret = process.env.APPLE_AUTH_SECRET || "";
  return crypto.createHmac("sha256", secret).update(serialNumber).digest("base64url");
}

export function verifyApplePassAuth(authHeader: string | null, serialNumber: string): boolean {
  if (!authHeader || !process.env.APPLE_AUTH_SECRET) return false;
  const m = authHeader.match(/^ApplePass\s+(.+)$/i);
  if (!m) return false;
  const provided = Buffer.from(m[1].trim());
  const expected = Buffer.from(passAuthToken(serialNumber));
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

// Signed link for the public .pkpass download. The download used to be keyed by the
// card id alone — the same id every referral link carries (?ref=), so anyone a casero
// invited could pull that casero's live pass, redeemable barcode included. Only the
// enrollment response mints this, so only the person who enrolled gets a working link.
// Null when APPLE_AUTH_SECRET is unset: fail closed rather than sign with an empty key.
function passDownloadToken(customerCardId: string): string | null {
  const secret = process.env.APPLE_AUTH_SECRET;
  if (!secret) return null;
  return crypto.createHmac("sha256", secret).update(`download:${customerCardId}`).digest("base64url");
}

export function passDownloadUrl(customerCardId: string): string | null {
  const token = passDownloadToken(customerCardId);
  return token ? `/api/wallet/apple/pass/${customerCardId}?t=${token}` : null;
}

export function verifyPassDownloadToken(customerCardId: string, token: string | null): boolean {
  const expected = passDownloadToken(customerCardId);
  if (!expected || !token) return false;
  const provided = Buffer.from(token);
  const want = Buffer.from(expected);
  return provided.length === want.length && crypto.timingSafeEqual(provided, want);
}

// Apple wants colors as rgb() strings, not hex.
function hexToRgb(hex: string): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgb(${r},${g},${b})`;
}

let defaultIcon: Buffer | null = null;
function img(name: string): Buffer {
  return fs.readFileSync(path.join(process.cwd(), "public", name));
}

function formatVisit(ts?: number): string {
  if (!ts) return "—";
  try {
    // Pinned to Bolivia time so the logged hour is correct (pass is built on a UTC server).
    return new Date(ts).toLocaleString("es-ES", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/La_Paz",
    });
  } catch {
    return new Date(ts).toISOString().slice(0, 16).replace("T", " ");
  }
}

export async function buildPkpass(
  customer: CustomerCard,
  card: LoyaltyCard,
  description?: string,
  broadcastMessage?: string,
  hideBranding?: boolean,
  shopLocation?: { lat: number; lng: number } | null
): Promise<Buffer> {
  // Render the stamp grid as a strip image (big circles, up to 2 rows).
  const filled = Math.min(customer.currentStamps, card.totalSlots);
  const textColor = card.textColor || "#FFFFFF";
  const [strip1x, strip2x, strip3x] = await Promise.all([
    renderStampStrip(filled, card.totalSlots, textColor, 1, card.stampShape),
    renderStampStrip(filled, card.totalSlots, textColor, 2, card.stampShape),
    renderStampStrip(filled, card.totalSlots, textColor, 3, card.stampShape),
  ]);

  // Logo (the card's own, already resolved to the business logo upstream if unset),
  // shown top-left instead of the business name. The pass + notification icon is a
  // square version of it on the card color; falls back to the default SoyCasero mark.
  const logoBuf = card.logoPng ? Buffer.from(card.logoPng, "base64") : null;
  if (!defaultIcon) defaultIcon = img("icon.png");
  const iconBuf = logoBuf ? await squareLogo(logoBuf, card.cardColor || "#E53935", 256) : defaultIcon;

  // Only wire up live updates when we have an HTTPS base URL + an auth secret.
  // (Apple requires an https webServiceURL; localhost passes stay static.)
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "";
  const updatable = !!process.env.APPLE_AUTH_SECRET && baseUrl.startsWith("https://");

  const pass = new PKPass(
    {
      // No business logo image yet → the pass shows the business name (logoText)
      // instead of the SoyCasero logo. icon.png is required by Apple (used in
      // notifications / the pass list), not shown on the pass face.
      "icon.png": iconBuf,
      "icon@2x.png": iconBuf,
      ...(logoBuf ? { "logo.png": logoBuf, "logo@2x.png": logoBuf } : {}),
      "strip.png": strip1x,
      "strip@2x.png": strip2x,
      "strip@3x.png": strip3x,
    },
    {
      wwdr: fromBase64(process.env.APPLE_WWDR, "APPLE_WWDR"),
      signerCert: fromBase64(process.env.APPLE_SIGNER_CERT, "APPLE_SIGNER_CERT"),
      signerKey: fromBase64(process.env.APPLE_SIGNER_KEY, "APPLE_SIGNER_KEY"),
      signerKeyPassphrase: process.env.APPLE_KEY_PASSPHRASE || undefined,
    },
    {
      passTypeIdentifier: process.env.APPLE_PASS_TYPE_ID!,
      teamIdentifier: process.env.APPLE_TEAM_ID!,
      organizationName: card.businessName || "SoyCasero",
      description: `Tarjeta de ${card.businessName}`,
      serialNumber: customer.id,
      // Group passes by business so different businesses don't stack together.
      // (Apple documents this key for event/boarding passes; for store cards it
      // may be ignored — see notes. Harmless if so.)
      groupingIdentifier: card.businessId,
      // When the program is deactivated, Apple greys the pass out as void.
      voided: card.isActive === false,
      ...(logoBuf ? {} : { logoText: card.businessName }),
      foregroundColor: hexToRgb(card.textColor || "#FFFFFF"),
      labelColor: hexToRgb(card.textColor || "#FFFFFF"),
      backgroundColor: hexToRgb(card.cardColor || "#E53935"),
      ...(updatable
        ? { webServiceURL: `${baseUrl}/api/wallet/apple`, authenticationToken: passAuthToken(customer.id) }
        : {}),
    }
  );

  pass.type = "storeCard";
  // Near the shop, iPhones show the pass on the lock screen with this line (a quiet
  // suggestion, not a buzz). Apple's advice: say why it matters to THIS holder, not
  // the business name (the pass already shows it). Not for a voided pass.
  if (shopLocation && card.isActive !== false) {
    const left = card.totalSlots - Math.min(customer.currentStamps, card.totalSlots);
    const relevantText = left <= 0 ? "¡Tu premio te espera! Pídelo hoy 🎁" : left === 1 ? "Te falta 1 sello para tu premio" : `Te faltan ${left} sellos para tu premio`;
    pass.setLocations({ latitude: shopLocation.lat, longitude: shopLocation.lng, relevantText });
  }
  pass.headerFields.push({
    key: "count",
    label: "SELLOS",
    value: `${Math.min(customer.currentStamps, card.totalSlots)}/${card.totalSlots}`,
    // The lock-screen notification text comes from the "activity" field below
    // (its value is the event-specific message), not from this count field.
  });
  pass.secondaryFields.push({ key: "lastVisit", label: "ÚLTIMA VISITA", value: formatVisit(customer.lastStampDate) });
  pass.auxiliaryFields.push({ key: "code", label: "TU CÓDIGO", value: customer.cardCode });
  // Pass details (the back of the pass). "Sellos acumulados" is the lifetime
  // total across completed cards (each redemption clears a full card of totalSlots).
  const totalStamps = (customer.rewardsRedeemed || 0) * card.totalSlots + customer.currentStamps;
  pass.backFields.push({ key: "reward", label: "Recompensa", value: card.rewardDescription });
  // Latest stamp/complete/redeem message. Apple fires a lock-screen notification
  // when a field's value changes AND that field carries a changeMessage — so the
  // changeMessage is attached unless the event set lastEventNotify: false. Every
  // loyalty event notifies (sellos included — Apple has no cap, unlike Google).
  // Apple only fires when the value actually changes: the default sello text
  // carries the count, so consecutive sellos always differ.
  // Undefined on older docs, which predate the flag — treat those as notifying.
  if (customer.lastEvent) {
    const notify = customer.lastEventNotify !== false;
    pass.backFields.push({ key: "activity", label: "Actividad", value: customer.lastEvent, ...(notify ? { changeMessage: "%@" } : {}) });
  }
  // Rendered (with a changeMessage) only after the device registers, so adding the
  // pass fires a one-time welcome notification — see the registration endpoint.
  if (card.welcomeMessage && customer.welcomeNotified) {
    pass.backFields.push({ key: "welcome", label: "Bienvenida", value: card.welcomeMessage, changeMessage: "%@" });
  }
  if (description) {
    pass.backFields.push({ key: "about", label: "Sobre el negocio", value: description });
  }
  // Latest broadcast — its changeMessage turns a new message into a lock-screen
  // notification when the pass refreshes (see /api/business/broadcast).
  if (broadcastMessage) {
    pass.backFields.push({ key: "news", label: "Novedades", value: broadcastMessage, changeMessage: "%@" });
  }
  pass.backFields.push({ key: "status", label: "Estado", value: card.isActive === false ? "Inactivo" : "Activo" });
  if (card.isActive === false) {
    // Apple's own "expired" banner on a voided pass is system text we can't
    // reword, so we show the Spanish message here where we control it.
    pass.backFields.push({ key: "ended", label: "Aviso", value: "Esta promoción ha terminado." });
  }
  pass.backFields.push({ key: "totalStamps", label: "Sellos acumulados", value: String(totalStamps) });
  pass.backFields.push({ key: "redeemed", label: "Recompensas canjeadas", value: String(customer.rewardsRedeemed || 0) });
  pass.backFields.push({ key: "lastStamp", label: "Último sello", value: formatVisit(customer.lastStampDate) });
  pass.backFields.push({ key: "created", label: "Casero desde", value: formatVisit(customer.createdAt) });
  pass.backFields.push({ key: "business", label: "Negocio", value: card.businessName });
  // Referral link — share it and earn a stamp when a friend joins.
  // Opens a share screen (QR + share buttons), not the raw join link, so the
  // customer can easily pass their referral link to friends. Owners can turn
  // the program off per card (referralsEnabled: false).
  if (card.referralsEnabled !== false) {
    pass.backFields.push({
      key: "referral",
      label: "Invita y gana un sello",
      value: `${process.env.NEXT_PUBLIC_BASE_URL || "https://www.soycasero.com"}/share/${customer.id}`,
    });
  }
  pass.backFields.push({ key: "passId", label: "Identificador", value: customer.id });
  pass.backFields.push({ key: "cardId", label: "ID de tarjeta", value: card.id });
  // White-label plans (Negocio) drop the SoyCasero credit + barcode caption.
  if (!hideBranding) {
    pass.backFields.push({ key: "poweredBy", label: "Acerca de", value: "Desarrollado por SoyCasero.com" });
  }
  pass.setBarcodes({
    format: card.barcodeType === "qr" ? "PKBarcodeFormatQR" : "PKBarcodeFormatPDF417",
    message: customer.cardCode,
    altText: hideBranding ? `Código ${customer.cardCode}` : "Desarrollado por soycasero.com",
    messageEncoding: "iso-8859-1",
  });

  return pass.getAsBuffer();
}

// ---------- Membership (VIP / club) pass — Apple "generic" style ----------
export async function buildMembershipPkpass(member: Member, program: MembershipProgram, hideBranding?: boolean): Promise<Buffer> {
  const textColor = program.textColor || "#FFFFFF";
  const logoBuf = program.logoPng ? Buffer.from(program.logoPng, "base64") : null;
  if (!defaultIcon) defaultIcon = img("icon.png");
  const iconBuf = logoBuf ? await squareLogo(logoBuf, program.cardColor || "#1f2937", 256) : defaultIcon;

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "";
  const updatable = !!process.env.APPLE_AUTH_SECRET && baseUrl.startsWith("https://");

  const status = memberStatus(member);
  const remaining = visitsRemaining(member);
  // Grey the pass when the membership has lapsed by date or the program is gone.
  const voided = status === "expired" || program.isActive === false || !!program.deletedAt;

  const pass = new PKPass(
    {
      "icon.png": iconBuf,
      "icon@2x.png": iconBuf,
      ...(logoBuf ? { "logo.png": logoBuf, "logo@2x.png": logoBuf } : {}),
    },
    {
      wwdr: fromBase64(process.env.APPLE_WWDR, "APPLE_WWDR"),
      signerCert: fromBase64(process.env.APPLE_SIGNER_CERT, "APPLE_SIGNER_CERT"),
      signerKey: fromBase64(process.env.APPLE_SIGNER_KEY, "APPLE_SIGNER_KEY"),
      signerKeyPassphrase: process.env.APPLE_KEY_PASSPHRASE || undefined,
    },
    {
      passTypeIdentifier: process.env.APPLE_PASS_TYPE_ID!,
      teamIdentifier: process.env.APPLE_TEAM_ID!,
      organizationName: program.name || "SoyCasero",
      description: `Membresía de ${program.name}`,
      serialNumber: member.id,
      groupingIdentifier: program.businessId,
      voided,
      ...(logoBuf ? {} : { logoText: program.name }),
      foregroundColor: hexToRgb(textColor),
      labelColor: hexToRgb(textColor),
      backgroundColor: hexToRgb(program.cardColor || "#1f2937"),
      ...(updatable ? { webServiceURL: `${baseUrl}/api/wallet/apple`, authenticationToken: passAuthToken(member.id) } : {}),
    }
  );

  pass.type = "generic";
  pass.primaryFields.push({ key: "member", label: "SOCIO", value: member.memberName || "—" });
  pass.secondaryFields.push({ key: "status", label: "ESTADO", value: MEMBER_STATUS_LABEL[status] });
  pass.secondaryFields.push({ key: "expires", label: "VENCE", value: member.expiresAt != null ? formatVisit(member.expiresAt) : "Sin vencimiento" });
  if (program.tracksVisits) {
    pass.auxiliaryFields.push({ key: "visits", label: "VISITAS RESTANTES", value: remaining != null ? String(remaining) : "∞" });
  }

  if (program.description) pass.backFields.push({ key: "benefits", label: "Beneficios", value: program.description });
  // Notification driver (same pattern as loyalty): the changeMessage is attached
  // only when the event warrants a buzz — a routine check-in updates silently.
  if (member.lastEvent) {
    const notify = member.lastEventNotify !== false;
    pass.backFields.push({ key: "activity", label: "Actividad", value: member.lastEvent, ...(notify ? { changeMessage: "%@" } : {}) });
  }
  if (program.welcomeMessage && member.welcomeNotified) pass.backFields.push({ key: "welcome", label: "Bienvenida", value: program.welcomeMessage, changeMessage: "%@" });
  pass.backFields.push({ key: "code", label: "Tu código", value: member.memberCode });
  pass.backFields.push({ key: "statusBack", label: "Estado", value: MEMBER_STATUS_LABEL[status] });
  pass.backFields.push({ key: "expiresBack", label: "Vence", value: member.expiresAt != null ? formatVisit(member.expiresAt) : "Sin vencimiento" });
  if (program.tracksVisits) pass.backFields.push({ key: "visitsBack", label: "Visitas restantes", value: remaining != null ? String(remaining) : "Ilimitado" });
  pass.backFields.push({ key: "since", label: "Socio desde", value: formatVisit(member.createdAt) });
  pass.backFields.push({ key: "business", label: "Negocio", value: program.name });
  pass.backFields.push({ key: "memberId", label: "Identificador", value: member.id });
  if (!hideBranding) pass.backFields.push({ key: "poweredBy", label: "Acerca de", value: "Desarrollado por SoyCasero.com" });

  pass.setBarcodes({
    format: "PKBarcodeFormatPDF417",
    message: member.memberCode,
    altText: `Código ${member.memberCode}`,
    messageEncoding: "iso-8859-1",
  });

  return pass.getAsBuffer();
}
