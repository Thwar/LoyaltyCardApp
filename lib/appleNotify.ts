import "server-only";
import { adminDb } from "./firebaseAdmin";
import { COLLECTIONS } from "./types";
import { appleConfigured } from "./appleWallet";
import { sendApplePassPush } from "./apns";

// Push tokens of the devices holding these passes (customer cards or members: the
// serial is the doc id). Firestore "in" takes 30 values, so the lookups run in
// parallel chunks of 30 instead of one after another.
export async function getPushTokens(serials: string[]): Promise<string[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < serials.length; i += 30) chunks.push(serials.slice(i, i + 30));
  const snaps = await Promise.all(
    chunks.map((ids) => adminDb().collection(COLLECTIONS.APPLE_REGISTRATIONS).where("serialNumber", "in", ids).get())
  );
  return snaps.flatMap((s) => s.docs.map((r) => r.data().pushToken as string)).filter(Boolean);
}

// "Your pass changed" push to every device holding one of these passes. The caller
// has already bumped each pass's appleUpdatedTag, so the device re-fetches it.
export async function pushApplePasses(serials: string[]): Promise<void> {
  if (!appleConfigured() || !serials.length) return;
  await sendApplePassPush(await getPushTokens(serials));
}

// Bump every customer pass for a business and push so Apple Wallet re-fetches
// the rebuilt pass. Used after a card edit, a deactivation, or account deletion.
// Fine for prototype customer counts; move to a queue at scale.
export async function notifyAllCustomerPasses(businessId: string): Promise<void> {
  if (!appleConfigured()) return;
  try {
    const custSnap = await adminDb().collection(COLLECTIONS.CUSTOMER_CARDS).where("businessId", "==", businessId).select().get();
    if (custSnap.empty) return;

    const now = Date.now();
    for (let i = 0; i < custSnap.docs.length; i += 400) {
      const batch = adminDb().batch();
      custSnap.docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { appleUpdatedTag: now }));
      await batch.commit();
    }
    await pushApplePasses(custSnap.docs.map((d) => d.id));
  } catch (e) {
    console.error("[apple notify] error:", e);
  }
}
