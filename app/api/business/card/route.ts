import { NextResponse } from "next/server";
import sharp from "sharp";
import { authenticate } from "@/lib/serverAuth";
import { adminDb } from "@/lib/firebaseAdmin";
import { COLLECTIONS, type StampShape } from "@/lib/types";
import { STAMP_SHAPE_IDS } from "@/lib/stampShapes";
import { CARD_DEFAULTS } from "@/lib/theme";
import { getBusinessByOwner, getLoyaltyCard, getLoyaltyCardsByBusiness } from "@/lib/serverData";
import { effectivePlan } from "@/lib/plans";
import { notifyAllCustomerPasses } from "@/lib/appleNotify";
import { syncAllGooglePasses } from "@/lib/googleNotify";
import { MISS_YOU_CHOICES, DEFAULT_MISS_YOU_DAYS } from "@/lib/reminderRules";
import { BIRTHDAY_STAMP_CHOICES, DEFAULT_BIRTHDAY_STAMPS } from "@/lib/birthdayRules";
import { COOLDOWN_CHOICES } from "@/lib/theme";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Create or update the business's single stamp card (POC keeps it to one card).
export async function POST(req: Request) {
  try {
    const session = await authenticate(req);
    if (!session.ok) return NextResponse.json({ error: session.reason }, { status: session.status });

    const business = await getBusinessByOwner(session.uid);
    if (!business) return NextResponse.json({ error: "Primero crea tu negocio." }, { status: 400 });

    const body = await req.json().catch(() => ({}));
    const cardId = typeof body.cardId === "string" ? body.cardId : ""; // present = edit that card; absent = create
    const totalSlots = Math.round(Number(body.totalSlots));
    const rewardDescription = String(body.rewardDescription || "").trim().slice(0, 120);
    const welcomeMessage = String(body.welcomeMessage || "").trim().slice(0, 240);
    const hexOk = (s: string) => /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(s);
    const cardColorRaw = String(body.cardColor || "#E53935").trim();
    const textColorRaw = String(body.textColor || "#FFFFFF").trim();
    const cardColor = hexOk(cardColorRaw) ? cardColorRaw : "#E53935";
    const textColor = hexOk(textColorRaw) ? textColorRaw : "#FFFFFF";

    const paid = effectivePlan(business).paid;

    // Custom stamp shapes/icons are a paid feature; free plans are forced to circle.
    const shapeRaw = String(body.stampShape || "circle") as StampShape;
    const stampShape = paid && STAMP_SHAPE_IDS.includes(shapeRaw) ? shapeRaw : "circle";

    // Scannable code on the pass: barras (PDF417, default) or QR. All plans.
    const barcodeType = body.barcodeType === "qr" ? "qr" : "pdf417";

    // Custom notification templates are paid-only; free plans store none (defaults apply).
    const notif = (v: unknown) => (paid ? String(v || "").trim().slice(0, 180) : "");
    const stampMessage = notif(body.stampMessage);
    const completeMessage = notif(body.completeMessage);
    const redeemMessage = notif(body.redeemMessage);
    const almostMessage = notif(body.almostMessage);
    const missYouMessage = notif(body.missYouMessage);

    // Automatic reminders (all plans) + stamp cooldown (all plans), clamped to the offered choices.
    const autoReminders = body.autoReminders !== false;
    const missYouDays = MISS_YOU_CHOICES.includes(Number(body.missYouDays)) ? Number(body.missYouDays) : DEFAULT_MISS_YOU_DAYS;
    const stampCooldownHours = COOLDOWN_CHOICES.includes(Number(body.stampCooldownHours)) ? Number(body.stampCooldownHours) : 0;
    // "Invita y gana un sello" (all plans). On unless explicitly turned off.
    const referralsEnabled = body.referralsEnabled !== false;
    // Birthday gift (all plans). On unless explicitly turned off; 1-3 stamps.
    const birthdayGift = body.birthdayGift !== false;
    const birthdayStamps = BIRTHDAY_STAMP_CHOICES.includes(Number(body.birthdayStamps)) ? Number(body.birthdayStamps) : DEFAULT_BIRTHDAY_STAMPS;

    if (!Number.isFinite(totalSlots) || totalSlots < CARD_DEFAULTS.MIN_SLOTS || totalSlots > CARD_DEFAULTS.MAX_SLOTS) {
      return NextResponse.json(
        { error: `Los sellos deben estar entre ${CARD_DEFAULTS.MIN_SLOTS} y ${CARD_DEFAULTS.MAX_SLOTS}.` },
        { status: 400 }
      );
    }
    if (!rewardDescription) return NextResponse.json({ error: "Describe la recompensa." }, { status: 400 });

    // Optional logo: a small PNG kept as base64 on the card. "" clears it.
    let logoPng = "";
    if (typeof body.logo === "string" && body.logo.startsWith("data:image/")) {
      const b64 = body.logo.split(",")[1] || "";
      if (b64.length > 0 && b64.length < 2_000_000) {
        try {
          const out = await sharp(Buffer.from(b64, "base64"))
            .resize({ width: 480, height: 150, fit: "inside", withoutEnlargement: true })
            .png()
            .toBuffer();
          logoPng = out.toString("base64");
        } catch {
          logoPng = "";
        }
      }
    }

    const fields = {
      businessId: business.id,
      businessName: business.name,
      totalSlots,
      rewardDescription,
      welcomeMessage,
      stampMessage,
      completeMessage,
      redeemMessage,
      almostMessage,
      missYouMessage,
      autoReminders,
      missYouDays,
      stampCooldownHours,
      referralsEnabled,
      birthdayGift,
      birthdayStamps,
      cardColor,
      textColor,
      stampShape,
      barcodeType,
      logoPng,
    };

    if (cardId) {
      // Edit a specific card. Don't touch isActive here — that's the deactivate flow.
      const existing = await getLoyaltyCard(cardId);
      if (!existing || existing.businessId !== business.id) {
        return NextResponse.json({ error: "Tarjeta no encontrada." }, { status: 404 });
      }
      await adminDb().collection(COLLECTIONS.LOYALTY_CARDS).doc(cardId).update(fields);
      await notifyAllCustomerPasses(business.id); // Apple: push the change to current customers' passes
      await syncAllGooglePasses(business.id, cardId); // Google: PATCH the class + each customer object
      return NextResponse.json({ card: { ...existing, ...fields } });
    }

    // Create a new card — enforce the plan's card limit.
    const cards = await getLoyaltyCardsByBusiness(business.id);
    const max = effectivePlan(business).maxCards;
    if (cards.length >= max) {
      return NextResponse.json(
        { error: `Tu plan permite ${max} tarjeta(s). Mejora tu plan para crear más.` },
        { status: 403 }
      );
    }
    const ref = await adminDb()
      .collection(COLLECTIONS.LOYALTY_CARDS)
      .add({ ...fields, isActive: true, createdAt: Date.now() });
    return NextResponse.json({ card: { id: ref.id, ...fields, isActive: true } });
  } catch (e: unknown) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error del servidor" }, { status: 500 });
  }
}
