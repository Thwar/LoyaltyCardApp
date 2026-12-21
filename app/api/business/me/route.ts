import { NextResponse } from "next/server";
import { authenticate } from "@/lib/serverAuth";
import { adminDb } from "@/lib/firebaseAdmin";
import { COLLECTIONS, type Business, type CustomerCard } from "@/lib/types";
import { getBusinessForUser, getLoyaltyCardsByBusiness } from "@/lib/serverData";
import { walletConfigured } from "@/lib/googleWallet";
import { effectivePlan } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Everything the dashboard needs in one call: business, its card, recent customers.
export async function GET(req: Request) {
  try {
    const session = await authenticate(req);
    if (!session.ok) return NextResponse.json({ error: session.reason }, { status: session.status });

    // Resolve the business for the owner OR a cajero (cashier) login.
    const resolved = await getBusinessForUser(session.uid);
    if (!resolved) return NextResponse.json({ business: null, walletConfigured: walletConfigured() });
    const { business, role } = resolved;
    const staffName = resolved.staff?.name;

    // Cards and customers are independent reads: fetched together.
    // Customers are unbounded on purpose. There is no orderBy here, so a .limit()
    // returned an arbitrary slice by document id (auto-ids are random) — the dashboard
    // list, the client count and every analytics tile were silently computed from a sample.
    const [cards, snap] = await Promise.all([
      getLoyaltyCardsByBusiness(business.id),
      adminDb().collection(COLLECTIONS.CUSTOMER_CARDS).where("businessId", "==", business.id).get(),
    ]);
    const card = cards[0] ?? null; // primary card (current UI); cards[] is the multi-card foundation
    const liveCardIds = new Set(cards.map((c) => c.id)); // excludes soft-deleted cards
    // Contact (email/phone) is for the OWNER only, and only on a paid plan with the
    // customer's marketing consent. Cajeros never see contact. Stripped server-side.
    const showContact = role === "owner" && effectivePlan(business).paid;
    const customers: CustomerCard[] = snap.docs
      .map((d) => {
        const c: CustomerCard = { id: d.id, ...(d.data() as Omit<CustomerCard, "id">) };
        if (!(showContact && c.marketingConsent === true)) {
          delete c.customerEmail;
          delete c.customerPhone;
          delete c.birthday;
        }
        return c;
      })
      .filter((c) => liveCardIds.has(c.loyaltyCardId)); // hide memberships of deleted cards
    customers.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    // Cajeros get a slim business object (no owner email/phone, broadcast history, etc.).
    const businessOut: Business =
      role === "cajero"
        ? ({ id: business.id, name: business.name, ownerId: "", plan: business.plan, planExpiresAt: business.planExpiresAt ?? null } as Business)
        : business;

    return NextResponse.json({
      role,
      staffName,
      business: businessOut,
      card,
      cards,
      customers,
      count: new Set(customers.map((c) => c.customerId || c.id)).size, // distinct clients, not memberships
      walletConfigured: walletConfigured(),
    });
  } catch (e: unknown) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error del servidor" }, { status: 500 });
  }
}
