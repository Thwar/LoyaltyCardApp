import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "./firebaseAdmin";
import { COLLECTIONS, type CustomerCard, type LoyaltyCard } from "./types";
import { getBusinessById } from "./serverData";
import { notifyCustomerPass } from "./customerPass";

// Give the referrer one stamp — called when the customer THEY referred earns their
// first real (business-added) stamp. This is what prevents bogus-email farming:
// a fake signup that never visits never triggers a payout. Best-effort.
export async function awardReferralStamp(referrerId: string, card: LoyaltyCard, referredClientId: string) {
  const cardsCol = adminDb().collection(COLLECTIONS.CUSTOMER_CARDS);
  const snap = await cardsCol.doc(referrerId).get();
  if (!snap.exists) return;
  const ref = snap.data() as CustomerCard;
  // Must be a real customer of THIS card, and not the same person.
  if (ref.businessId !== card.businessId || ref.loyaltyCardId !== card.id || ref.customerId === referredClientId) return;
  const current = Number(ref.currentStamps || 0);
  if (current >= card.totalSlots) return; // card already complete

  const next = Math.min(current + 1, card.totalSlots);
  const referralMessage = "🎉 ¡Ganaste un sello por invitar a un amigo!";
  await snap.ref.update({
    currentStamps: next,
    lastStampDate: Date.now(),
    referralCount: FieldValue.increment(1),
    appleUpdatedTag: Date.now(),
    // Without these the Apple pass gained a stamp with no explanation — the Google
    // message below was the only notice, so iPhone referrers were told nothing.
    // Worth a buzz on both: the referrer isn't at the counter to see it happen.
    lastEvent: referralMessage,
    lastEventNotify: true,
  });

  const business = await getBusinessById(card.businessId);
  await notifyCustomerPass({ ...ref, id: snap.id, currentStamps: next }, card, business, { message: referralMessage, notify: true });
}
