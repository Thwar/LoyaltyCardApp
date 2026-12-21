import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { COLLECTIONS, type Business, type CustomerCard, type LoyaltyCard } from "@/lib/types";
import { effectivePlan } from "@/lib/plans";
import { sendEmail } from "@/lib/email";
import { renderNudge, renderWeeklySummary, type WeeklyStats } from "@/lib/ownerEmails";
import { renderPlanExpiringEmail } from "@/lib/planEmail";
import { DAY, SUMMARY_ACTIVE_DAYS, isMondayLaPaz, pickNudge, pickPlanWarning, wantsWeeklySummary } from "@/lib/ownerEmailRules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// One old business stores createdAt as a Firestore Timestamp; everything else is ms.
function toMs(v: unknown): number | undefined {
  if (typeof v === "number") return v;
  if (v && typeof (v as { toMillis?: () => number }).toMillis === "function") return (v as { toMillis: () => number }).toMillis();
  return undefined;
}

// Daily owner emails (Vercel cron, see vercel.json): nudges for owners stuck at a
// step, the weekly summary on Mondays, and paid-plan expiry warnings. Same auth as the reminders cron.
// ?dryRun=1 lists what would be sent without sending; &weekly=1 also computes the
// weekly summaries on a day that isn't Monday (for checking them).
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  const url = new URL(req.url);
  const dryRun = url.searchParams.get("dryRun") === "1";
  const now = Date.now();
  const weeklyDay = isMondayLaPaz(now) || (dryRun && url.searchParams.get("weekly") === "1");
  const since7 = now - 7 * DAY;
  const db = adminDb();

  const [bizSnap, cardSnap, custSnap, stampSnap, rewardSnap] = await Promise.all([
    db.collection(COLLECTIONS.BUSINESSES).get(),
    db.collection(COLLECTIONS.LOYALTY_CARDS).select("businessId", "createdAt", "deletedAt", "totalSlots").get(),
    db.collection(COLLECTIONS.CUSTOMER_CARDS).select("businessId", "customerId", "loyaltyCardId", "createdAt", "currentStamps", "lastStampDate", "lastReminderAt").get(),
    db.collection(COLLECTIONS.STAMPS).where("timestamp", ">=", now - SUMMARY_ACTIVE_DAYS * DAY).select("businessId", "timestamp").get(),
    db.collection(COLLECTIONS.REWARDS).where("claimedAt", ">=", since7).select("businessId").get(),
  ]);

  const group = <T,>(items: T[], key: (t: T) => string) => {
    const m = new Map<string, T[]>();
    for (const it of items) m.set(key(it), [...(m.get(key(it)) || []), it]);
    return m;
  };
  type CardRow = Pick<LoyaltyCard, "businessId" | "createdAt" | "deletedAt" | "totalSlots"> & { id: string };
  type CustRow = Pick<CustomerCard, "businessId" | "customerId" | "loyaltyCardId" | "createdAt" | "currentStamps" | "lastStampDate" | "lastReminderAt">;
  const cards = cardSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CardRow, "id">) })).filter((c) => !c.deletedAt);
  const cardsByBiz = group(cards, (c) => c.businessId);
  const slotsByCard = new Map(cards.map((c) => [c.id, c.totalSlots || 0]));
  const custsByBiz = group(custSnap.docs.map((d) => d.data() as CustRow), (c) => c.businessId);
  const stampsByBiz = group(stampSnap.docs.map((d) => d.data() as { businessId: string; timestamp: number }), (s) => s.businessId);
  const rewardsByBiz = group(rewardSnap.docs.map((d) => d.data() as { businessId: string }), (r) => r.businessId);

  const planned: { businessId: string; business: string; kind: string; subject: string; stats?: WeeklyStats }[] = [];
  let sent = 0;
  let failed = 0;
  let noEmail = 0;

  for (const doc of bizSnap.docs) {
    const b = { id: doc.id, ...(doc.data() as Omit<Business, "id">) };
    // The plan warning goes out even with owner emails turned off: it's about a plan they paid for.
    const warning = pickPlanWarning({ paid: effectivePlan(b).paid, planExpiresAt: b.planExpiresAt, sent: b.planWarningsSent }, now);
    const bizCards = cardsByBiz.get(b.id) || [];
    const custs = custsByBiz.get(b.id) || [];
    const stamps = stampsByBiz.get(b.id) || [];
    const clientCount = new Set(custs.map((c) => c.customerId)).size;
    const firstCardAt = bizCards.length ? Math.min(...bizCards.map((c) => c.createdAt || now)) : null;

    const nudge = b.ownerEmailsOff ? null : pickNudge({ createdAt: toMs(b.createdAt), firstCardAt, hasCard: bizCards.length > 0, clientCount, sent: b.ownerNudgesSent }, now);
    const weekly =
      !b.ownerEmailsOff &&
      weeklyDay &&
      wantsWeeklySummary({ clientCount, lastStampAt: stamps.length ? Math.max(...stamps.map((s) => s.timestamp)) : null, lastWeeklySummaryAt: b.lastWeeklySummaryAt }, now);
    if (!nudge && !weekly && !warning) continue;

    // Up to two emails for one business: the plan warning, and a nudge or the weekly summary.
    const outgoing: { kind: string; email: { subject: string; html: string; text: string }; update: Record<string, unknown> }[] = [];
    if (warning) {
      outgoing.push({
        kind: `plan-${warning.daysLeft}d`,
        email: renderPlanExpiringEmail({ businessName: b.name, plan: b.plan!, planExpiresAt: b.planExpiresAt!, daysLeft: warning.daysLeft }),
        update: { planWarningsSent: FieldValue.arrayUnion(warning.key) },
      });
    }

    let stats: WeeklyStats | undefined;
    let email: { subject: string; html: string; text: string } | null = null;
    if (nudge) {
      email = renderNudge(nudge.key, { ownerName: b.ownerName, businessName: b.name });
    } else if (weekly) {
      const live = custs.filter((c) => slotsByCard.has(c.loyaltyCardId));
      stats = {
        businessName: b.name,
        ownerName: b.ownerName,
        stamps7: stamps.filter((s) => s.timestamp >= since7).length,
        newClients7: new Set(custs.filter((c) => (c.createdAt || 0) >= since7).map((c) => c.customerId)).size,
        rewards7: (rewardsByBiz.get(b.id) || []).length,
        reminders7: custs.filter((c) => (c.lastReminderAt || 0) >= since7).length,
        nearReward: live.filter((c) => {
          const slots = slotsByCard.get(c.loyaltyCardId)!;
          return slots > 1 && (c.currentStamps || 0) === slots - 1;
        }).length,
        inactive30: live.filter((c) => Math.max(c.lastStampDate || 0, c.createdAt || 0) < now - 30 * DAY).length,
        paid: effectivePlan(b).paid,
      };
      email = renderWeeklySummary(stats);
    }
    if (email) outgoing.push({ kind: nudge ? nudge.key : "weekly", email, update: nudge ? { ownerNudgesSent: FieldValue.arrayUnion(nudge.key) } : { lastWeeklySummaryAt: now } });
    if (!outgoing.length) continue;

    let to = b.ownerEmail || null;
    if (!to && b.ownerId) {
      try {
        to = (await adminAuth().getUser(b.ownerId)).email ?? null;
      } catch {
        /* owner may have been removed */
      }
    }
    if (!to) {
      noEmail++;
      continue;
    }

    for (const o of outgoing) {
      planned.push({ businessId: b.id, business: b.name, kind: o.kind, subject: o.email.subject, ...(stats && o.kind === "weekly" ? { stats } : {}) });
      if (dryRun) continue;
      try {
        await sendEmail({ to, ...o.email });
        await doc.ref.update(o.update);
        sent++;
      } catch (e) {
        failed++;
        console.error("[owner-emails]", b.id, o.kind, e);
      }
    }
  }

  console.log(`[owner-emails] ${dryRun ? "dry run" : "sent"}: ${planned.length} planned, ${sent} sent, ${failed} failed, ${noEmail} without email, weeklyDay=${weeklyDay}`);
  return NextResponse.json({ dryRun, weeklyDay, planned: planned.length, sent, failed, noEmail, emails: planned });
}
