import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { COLLECTIONS, type Business, type CustomerCard } from "@/lib/types";
import { getLoyaltyCardsByBusiness } from "@/lib/serverData";
import { effectivePlan } from "@/lib/plans";
import { walletConfigured, syncLoyaltyObject } from "@/lib/googleWallet";
import { appleConfigured } from "@/lib/appleWallet";
import { sendApplePassPush } from "@/lib/apns";
import { NOTIF_DEFAULTS, renderNotif } from "@/lib/notifications";
import { DAY, pickReminder, type ReminderKind } from "@/lib/reminderRules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Only businesses that stamped someone recently send reminders, so customers of an
// abandoned shop never get "come back!" from a place that no longer uses SoyCasero.
const LIVE_WINDOW_DAYS = 30;

// Daily automatic reminders (Vercel cron, see vercel.json). Vercel sends
// "Authorization: Bearer $CRON_SECRET"; without the secret configured nothing runs.
// ?dryRun=1 lists who would get what, without writing or notifying anyone.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  const dryRun = new URL(req.url).searchParams.get("dryRun") === "1";
  const db = adminDb();
  const now = Date.now();

  const recent = await db
    .collection(COLLECTIONS.STAMPS)
    .where("timestamp", ">=", now - LIVE_WINDOW_DAYS * DAY)
    .select("businessId")
    .get();
  const liveIds = [...new Set(recent.docs.map((d) => d.get("businessId") as string))];

  const planned: { businessId: string; business: string; cardCode: string; kind: ReminderKind; idleDays: number; message: string }[] = [];
  let sent = 0;
  let failed = 0;

  for (const businessId of liveIds) {
    const bizDoc = await db.collection(COLLECTIONS.BUSINESSES).doc(businessId).get();
    if (!bizDoc.exists) continue;
    const business = { id: bizDoc.id, ...(bizDoc.data() as Omit<Business, "id">) };
    const plan = effectivePlan(business);

    const cards = (await getLoyaltyCardsByBusiness(businessId)).filter((c) => c.isActive !== false && c.autoReminders !== false);
    if (!cards.length) continue;
    const cardMap = new Map(cards.map((c) => [c.id, { ...c, logoPng: c.logoPng || business.logoPng }]));

    const custSnap = await db.collection(COLLECTIONS.CUSTOMER_CARDS).where("businessId", "==", businessId).get();
    const due = custSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerCard, "id">) }))
      .map((c) => {
        const card = cardMap.get(c.loyaltyCardId);
        return { c, card, kind: card ? pickReminder(c, card, now) : null };
      })
      .filter((x) => x.card && x.kind);
    if (!due.length) continue;

    // Apple devices holding these passes (only those can be pushed).
    const tokensBySerial = new Map<string, string[]>();
    const ids = due.map((x) => x.c.id);
    for (let i = 0; i < ids.length; i += 30) {
      const regs = await db.collection(COLLECTIONS.APPLE_REGISTRATIONS).where("serialNumber", "in", ids.slice(i, i + 30)).get();
      for (const r of regs.docs) {
        const { serialNumber, pushToken } = r.data() as { serialNumber: string; pushToken: string };
        tokensBySerial.set(serialNumber, [...(tokensBySerial.get(serialNumber) || []), pushToken]);
      }
    }

    for (const { c, card, kind } of due) {
      const tokens = tokensBySerial.get(c.id) || [];
      if (!tokens.length && !c.googleObjectId) continue; // no wallet pass to notify
      const template =
        kind === "almost"
          ? (plan.paid && card!.almostMessage) || NOTIF_DEFAULTS.almost
          : kind === "comeBack"
            ? NOTIF_DEFAULTS.comeBack
            : (plan.paid && card!.missYouMessage) || NOTIF_DEFAULTS.missYou;
      const message = renderNotif(template, c.currentStamps || 0, card!.totalSlots);
      const lastVisit = Math.max(c.lastStampDate || 0, c.createdAt || 0);
      planned.push({ businessId, business: business.name, cardCode: c.cardCode, kind: kind!, idleDays: Math.floor((now - lastVisit) / DAY), message });
      if (dryRun) continue;

      try {
        const update = { lastEvent: message, lastEventNotify: true, appleUpdatedTag: now, lastReminderAt: now, lastReminderKind: kind! };
        await db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(c.id).update(update);
        if (appleConfigured() && tokens.length) await sendApplePassPush(tokens);
        if (walletConfigured() && c.googleObjectId) {
          await syncLoyaltyObject({ ...c, ...update }, card!, message, business.description, plan.removeBranding, true);
        }
        sent++;
      } catch (e) {
        failed++;
        console.error("[reminders]", c.id, e);
      }
    }
  }

  console.log(`[reminders] ${dryRun ? "dry run" : "sent"}: ${planned.length} planned, ${sent} sent, ${failed} failed, ${liveIds.length} live businesses`);
  return NextResponse.json({ dryRun, liveBusinesses: liveIds.length, planned: planned.length, sent, failed, reminders: planned });
}
