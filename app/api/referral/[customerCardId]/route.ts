import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { COLLECTIONS, type CustomerCard } from "@/lib/types";
import { getLoyaltyCard } from "@/lib/serverData";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public: the referral share page (/share/[customerCardId]) reads the referrer's
// name + their card's business so it can build and display the referral link.
export async function GET(_req: Request, ctx: { params: Promise<{ customerCardId: string }> }) {
  try {
    const { customerCardId } = await ctx.params;
    const snap = await adminDb().collection(COLLECTIONS.CUSTOMER_CARDS).doc(customerCardId).get();
    if (!snap.exists) return NextResponse.json({ error: "Tarjeta no encontrada." }, { status: 404 });
    const c = snap.data() as CustomerCard;

    const card = await getLoyaltyCard(c.loyaltyCardId);
    if (!card) return NextResponse.json({ error: "Tarjeta no encontrada." }, { status: 404 });
    // Owner turned referrals off: a pass that hasn't refreshed yet can still open
    // this page, so say so rather than hand out a link that earns nothing.
    if (card.referralsEnabled === false) {
      return NextResponse.json({ referralsEnabled: false, businessName: card.businessName });
    }

    return NextResponse.json({
      // First name only: this id rides in every referral link the casero shares, so
      // anyone they invite can call this — and the share page only greets by it.
      customerName: (c.customerName || "").trim().split(/\s+/)[0] || "",
      businessName: card.businessName,
      cardId: card.id,
      rewardDescription: card.rewardDescription,
      referralCount: c.referralCount || 0,
    });
  } catch (e: unknown) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error del servidor" }, { status: 500 });
  }
}
