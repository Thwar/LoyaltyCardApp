import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { adminDb, adminAuth } from "@/lib/firebaseAdmin";
import { COLLECTIONS, type Business, type CustomerCard, type LoyaltyCard, type Member } from "@/lib/types";
import { effectivePlan, getPlan } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function count(coll: string): Promise<number> {
  try {
    const s = await adminDb().collection(coll).count().get();
    return s.data().count;
  } catch {
    return 0;
  }
}

// God-mode overview: system-wide totals + every business with its plan + stats.
export async function GET(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin.ok) return admin.res;

  const db = adminDb();
  // Activity window: stamps + visits logged in the last 30 days (single-field
  // range on timestamp, so no composite index needed).
  const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const [bizSnap, cardSnap, custSnap, memberSnap, recentStamps, recentVisits, stamps, rewards, appleRegs, visits] = await Promise.all([
    // Only the fields used below: skips every logo (~85KB of base64 per business and card).
    db.collection(COLLECTIONS.BUSINESSES).select("name", "ownerId", "ownerEmail", "createdAt", "plan", "planExpiresAt").get(),
    db.collection(COLLECTIONS.LOYALTY_CARDS).select("businessId", "totalSlots").get(),
    db.collection(COLLECTIONS.CUSTOMER_CARDS).select("businessId", "customerId", "loyaltyCardId", "lastStampDate", "createdAt", "rewardsRedeemed", "currentStamps").get(),
    db.collection(COLLECTIONS.MEMBERS).select("businessId", "lastVisitDate", "createdAt").get(),
    db.collection(COLLECTIONS.STAMPS).where("timestamp", ">=", since).select("businessId").get(),
    db.collection(COLLECTIONS.VISITS).where("timestamp", ">=", since).select("businessId").get(),
    count(COLLECTIONS.STAMPS),
    count(COLLECTIONS.REWARDS),
    count(COLLECTIONS.APPLE_REGISTRATIONS),
    count(COLLECTIONS.VISITS),
  ]);

  const cards = cardSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LoyaltyCard, "id">) }));
  const custs = custSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerCard, "id">) }));
  const members = memberSnap.docs.map((d) => d.data() as Omit<Member, "id">);
  const tally = (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => {
    const m = new Map<string, number>();
    for (const d of docs) {
      const b = d.get("businessId") as string;
      m.set(b, (m.get(b) || 0) + 1);
    }
    return m;
  };
  const stamps30ByBiz = tally(recentStamps.docs);
  const visits30ByBiz = tally(recentVisits.docs);
  const slotsByCard = new Map(cards.map((c) => [c.id, c.totalSlots || 0]));
  const clientKey = (c: CustomerCard) => c.customerId || c.id;

  // Owner emails (prefer the stored value; fall back to the auth record).
  const ownerEmails = await Promise.all(
    bizSnap.docs.map(async (d) => {
      const b = d.data() as Omit<Business, "id">;
      if (b.ownerEmail) return b.ownerEmail;
      try {
        return (await adminAuth().getUser(b.ownerId)).email || null;
      } catch {
        return null;
      }
    })
  );

  // Grouped once by business (instead of filtering every list for every business).
  const byBiz = <T extends { businessId: string }>(items: T[]) => {
    const m = new Map<string, T[]>();
    for (const it of items) {
      const list = m.get(it.businessId);
      if (list) list.push(it);
      else m.set(it.businessId, [it]);
    }
    return m;
  };
  const custsByBiz = byBiz(custs);
  const membersByBiz = byBiz(members);
  const cardsByBiz = byBiz(cards);

  const businesses = bizSnap.docs
    .map((d, i) => {
      const b = { id: d.id, ...(d.data() as Omit<Business, "id">) };
      const bizCusts = custsByBiz.get(b.id) || [];
      const bizMembers = membersByBiz.get(b.id) || [];
      const base = getPlan(b.plan);
      const eff = effectivePlan(b);
      // Latest sign of life: a stamp, a visit, or a new client/member joining.
      const lastActivityAt =
        Math.max(
          0,
          ...bizCusts.map((c) => Math.max(c.lastStampDate || 0, c.createdAt || 0)),
          ...bizMembers.map((m) => Math.max(m.lastVisitDate || 0, m.createdAt || 0))
        ) || null;
      return {
        id: b.id,
        name: b.name,
        ownerEmail: ownerEmails[i],
        createdAt: b.createdAt ?? null,
        plan: eff.id,
        planLabel: eff.label,
        storedPlan: base.id,
        planExpiresAt: b.planExpiresAt ?? null,
        expired: base.paid && eff.id === "gratis",
        lastActivityAt,
        stats: {
          stamps30d: stamps30ByBiz.get(b.id) || 0,
          visits30d: visits30ByBiz.get(b.id) || 0,
          vipMembers: bizMembers.length,
          clients: new Set(bizCusts.map(clientKey)).size,
          cards: (cardsByBiz.get(b.id) || []).length,
          memberships: bizCusts.length,
          redemptions: bizCusts.reduce((s, c) => s + (c.rewardsRedeemed || 0), 0),
          stampsGiven: bizCusts.reduce(
            (s, c) => s + (c.rewardsRedeemed || 0) * (slotsByCard.get(c.loyaltyCardId) || 0) + (c.currentStamps || 0),
            0
          ),
        },
      };
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return NextResponse.json({
    totals: {
      businesses: bizSnap.size,
      paid: businesses.filter((b) => b.plan !== "gratis").length,
      active30d: businesses.filter((b) => (b.lastActivityAt || 0) >= since).length,
      vipMembers: memberSnap.size,
      visits,
      clients: new Set(custs.map(clientKey)).size,
      memberships: custSnap.size,
      cards: cardSnap.size,
      stamps,
      rewards,
      appleRegistrations: appleRegs,
    },
    businesses,
  });
}
