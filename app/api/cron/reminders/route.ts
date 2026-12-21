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
import { birthdayGiftDue, birthdayMessage, birthdayStamps, laPazToday } from "@/lib/birthdayRules";

type Kind = ReminderKind | "birthday";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Only businesses that stamped someone recently send reminders, so customers of an
// abandoned shop never get "come back!" from a place that no longer uses SoyCasero.
const LIVE_WINDOW_DAYS = 30;

// Daily automatic reminders and birthday gifts (Vercel cron, see vercel.json). Vercel sends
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

  const planned: { businessId: string; business: string; cardCode: string; kind: Kind; idleDays: number; message: string }[] = [];
  let sent = 0;
  let failed = 0;

  for (const businessId of liveIds) {
    const bizDoc = await db.collection(COLLECTIONS.BUSINESSES).doc(businessId).get();
    if (!bizDoc.exists) continue;
    const business = { id: bizDoc.id, ...(bizDoc.data() as Omit<Business, "id">) };
    const plan = effectivePlan(business);

    // Cards with reminders off still give birthday gifts (and vice versa): each is decided per customer below.
    const cards = (await getLoyaltyCardsByBusiness(businessId)).filter((c) => c.isActive !== false && (c.autoReminders !== false || c.birthdayGift !== false));
    if (!cards.length) continue;
    const cardMap = new Map(cards.map((c) => [c.id, { ...c, logoPng: c.logoPng || business.logoPng }]));

    const custSnap = await db.collection(COLLECTIONS.CUSTOMER_CARDS).where("businessId", "==", businessId).get();
    const due = custSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerCard, "id">) }))
      .map((c) => {
        const card = cardMap.get(c.loyaltyCardId);
        // A birthday replaces that day's reminder: one notification a day is plenty.
        const kind: Kind | null = !card ? null : birthdayGiftDue(c, card, now) ? "birthday" : pickReminder(c, card, now);
        return { c, card, kind };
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
      const lastVisit = Math.max(c.lastStampDate || 0, c.createdAt || 0);
      const idleDays = Math.floor((now - lastVisit) / DAY);

      if (kind === "birthday") {
        const current = c.currentStamps || 0;
        const preview = Math.min(birthdayStamps(card!), Math.max(0, card!.totalSlots - current));
        planned.push({ businessId, business: business.name, cardCode: c.cardCode, kind, idleDays, message: birthdayMessage(preview, current + preview, card!.totalSlots) });
        if (dryRun) continue;
        try {
          // In a transaction: a stamp at the counter at the same moment can't overfill
          // the card, and a second run the same day can't give the gift twice.
          const ref = db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(c.id);
          const update = await db.runTransaction(async (t) => {
            const d = (await t.get(ref)).data() as CustomerCard | undefined;
            const year = laPazToday(now).year;
            if (!d || d.lastBirthdayGiftYear === year) return null;
            const stamps = Number(d.currentStamps || 0);
            const added = Math.min(birthdayStamps(card!), Math.max(0, card!.totalSlots - stamps));
            const message = birthdayMessage(added, stamps + added, card!.totalSlots);
            // lastStampDate stays put: a gift isn't a visit, so "te extrañamos" still counts from the real one.
            const u = { currentStamps: stamps + added, lastBirthdayGiftYear: year, lastEvent: message, lastEventNotify: true, appleUpdatedTag: now };
            t.update(ref, u);
            return u;
          });
          if (!update) continue;
          if (appleConfigured() && tokens.length) await sendApplePassPush(tokens);
          if (walletConfigured() && c.googleObjectId) {
            await syncLoyaltyObject({ ...c, ...update }, card!, update.lastEvent, business.description, plan.removeBranding, true);
          }
          sent++;
        } catch (e) {
          failed++;
          console.error("[reminders] birthday", c.id, e);
        }
        continue;
      }

      const template =
        kind === "almost"
          ? (plan.paid && card!.almostMessage) || NOTIF_DEFAULTS.almost
          : kind === "comeBack"
            ? NOTIF_DEFAULTS.comeBack
            : (plan.paid && card!.missYouMessage) || NOTIF_DEFAULTS.missYou;
      const message = renderNotif(template, c.currentStamps || 0, card!.totalSlots);
      planned.push({ businessId, business: business.name, cardCode: c.cardCode, kind: kind!, idleDays, message });
      if (dryRun) continue;

      try {
        const update = { lastEvent: message, lastEventNotify: true, appleUpdatedTag: now, lastReminderAt: now, lastReminderKind: kind as ReminderKind };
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
