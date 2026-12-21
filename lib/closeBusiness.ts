import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb, adminAuth } from "./firebaseAdmin";
import { COLLECTIONS, type Member } from "./types";
import { notifyAllCustomerPasses } from "./appleNotify";
import { syncAllGooglePasses } from "./googleNotify";
import { pushMemberPass } from "./membershipWallet";

// Closing a business, from the owner's own "delete my account" or from god mode.
// One copy on purpose: this is the privacy-critical path, and the two used to drift
// (a new personal field scrubbed in one and forgotten in the other).
//
// Customers' wallet passes are VOIDED (greyed out) rather than orphaned: the programs
// are deactivated and personal data scrubbed, but the (now voided) customer cards,
// loyalty cards and members stay so Apple can keep serving the greyed pass. Ledgers,
// cashier logins and the business record are removed. The owner's login is the
// caller's to remove.

// Wipes a customer's personal data from their card. The card itself stays.
const customerPiiScrub = () => ({ customerName: "", customerEmail: "", customerPhone: "", birthday: FieldValue.delete() });
const memberPiiScrub = { memberName: "", memberEmail: "", memberPhone: "" };

// Delete every doc in `coll` where `field == value`, in batches of 400.
async function deleteWhere(coll: string, field: string, value: string): Promise<number> {
  const snap = await adminDb().collection(coll).where(field, "==", value).select().get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = adminDb().batch();
    snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  return snap.size;
}

async function updateAll(refs: FirebaseFirestore.DocumentReference[], data: FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>): Promise<void> {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = adminDb().batch();
    refs.slice(i, i + 400).forEach((ref) => batch.update(ref, data));
    await batch.commit();
  }
}

export async function closeBusiness(businessId: string) {
  const db = adminDb();

  // 1. Deactivate the program(s) so the passes rebuild as voided (greyed out).
  const cards = await db.collection(COLLECTIONS.LOYALTY_CARDS).where("businessId", "==", businessId).select().get();
  await Promise.all(cards.docs.map((d) => d.ref.update({ isActive: false })));

  // 2. Scrub customer PII, but KEEP the (now voided) cards so the greyed pass keeps serving.
  const custs = await db.collection(COLLECTIONS.CUSTOMER_CARDS).where("businessId", "==", businessId).select().get();
  await updateAll(custs.docs.map((d) => d.ref), customerPiiScrub());

  // 3. Push the grey-out to both wallets (best-effort, never blocks the close).
  await Promise.all([
    notifyAllCustomerPasses(businessId).catch((e) => console.error("[close business] apple push:", e)),
    syncAllGooglePasses(businessId).catch((e) => console.error("[close business] google sync:", e)),
  ]);

  // 4. Same treatment for memberships. Programs are soft-deleted FIRST: pushMemberPass
  //    re-reads the program, and the pass builder only voids on isActive===false / deletedAt.
  const programs = await db.collection(COLLECTIONS.MEMBERSHIP_PROGRAMS).where("businessId", "==", businessId).select().get();
  await Promise.all(programs.docs.map((d) => d.ref.update({ isActive: false, deletedAt: Date.now() })));

  const members = await db.collection(COLLECTIONS.MEMBERS).where("businessId", "==", businessId).get();
  const now = Date.now();
  await updateAll(members.docs.map((d) => d.ref), { ...memberPiiScrub, appleUpdatedTag: now });
  await Promise.all(
    members.docs.map((d) => pushMemberPass({ id: d.id, ...(d.data() as Omit<Member, "id">), ...memberPiiScrub, appleUpdatedTag: now }).catch(() => {}))
  );

  // 5. Remove the ledgers.
  const [stamps, rewards, visits] = await Promise.all([
    deleteWhere(COLLECTIONS.STAMPS, "businessId", businessId),
    deleteWhere(COLLECTIONS.REWARDS, "businessId", businessId),
    deleteWhere(COLLECTIONS.VISITS, "businessId", businessId),
  ]);

  // 6. Cashier logins would otherwise keep authenticating after the business is gone.
  const staff = await db.collection(COLLECTIONS.STAFF).where("businessId", "==", businessId).select().get();
  for (const d of staff.docs) {
    try {
      await adminAuth().deleteUser(d.id);
    } catch (e) {
      console.error("[close business] staff deleteUser:", d.id, e);
    }
    await d.ref.delete();
  }

  await db.collection(COLLECTIONS.BUSINESSES).doc(businessId).delete();

  return {
    deactivatedCards: cards.size,
    voidedCustomers: custs.size,
    voidedMembers: members.size,
    removedStaff: staff.size,
    deleted: { stamps, rewards, visits },
  };
}
