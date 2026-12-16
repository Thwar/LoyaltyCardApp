import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "./firebaseAdmin";
import { pushMemberPass } from "./membershipWallet";
import { COLLECTIONS, type Member, type MemberEvent } from "./types";

const DAY = 24 * 60 * 60 * 1000;

// Edit a member: extend/set expiry, change visit allowance, rename, or deactivate.
// Shared by the owner's dashboard and god mode, so both renew the same way
// (history entry + wallet notification). Caller has already authorized access.
export async function updateMember(member: Member, body: Record<string, unknown>): Promise<Member> {
  const now = Date.now();
  const update: Record<string, unknown> = { appleUpdatedTag: now };

  if (body.deactivate === true) {
    update.expiresAt = now; // immediately expired
  } else if (Number.isFinite(Number(body.addDays)) && Number(body.addDays) !== 0) {
    const base = Math.max(now, member.expiresAt ?? now);
    update.expiresAt = base + Math.round(Number(body.addDays)) * DAY;
  } else if (body.expiresAt === null || Number.isFinite(Number(body.expiresAt))) {
    update.expiresAt = body.expiresAt === null ? null : Math.round(Number(body.expiresAt));
  }

  if (body.visitLimit === null) update.visitLimit = null;
  else if (Number.isFinite(Number(body.visitLimit))) update.visitLimit = Math.max(0, Math.round(Number(body.visitLimit)));

  if (body.resetVisits === true) update.visitsUsed = 0; // renewal: clear the visit counter

  if (typeof body.name === "string" && body.name.trim()) update.memberName = body.name.trim().slice(0, 80);

  // A short message for the wallet notification, based on what changed.
  const msg = body.deactivate === true ? "Tu membresía fue desactivada." : body.resetVisits === true ? "¡Tus visitas se reiniciaron!" : update.expiresAt !== undefined ? "¡Tu membresía fue renovada!" : "";
  if (msg) {
    update.lastEvent = msg;
    update.lastEventNotify = true; // renewed / deactivated / visits reset
  }

  // Audit-log entries for what changed.
  const events: MemberEvent[] = [];
  if (body.deactivate === true) events.push({ t: now, kind: "deactivated" });
  else if (update.expiresAt !== undefined) events.push({ t: now, kind: "renewed", days: Number.isFinite(Number(body.addDays)) ? Math.round(Number(body.addDays)) : undefined, until: update.expiresAt as number | null });
  if (body.resetVisits === true) events.push({ t: now, kind: "reset" });
  if (events.length) update.history = FieldValue.arrayUnion(...events);

  await adminDb().collection(COLLECTIONS.MEMBERS).doc(member.id).update(update);
  const updated = { ...member, ...update, history: [...(member.history || []), ...events] } as Member;
  // Renewed / deactivated / visits reset — the member isn't watching, so notify.
  await pushMemberPass(updated, msg || undefined, !!msg); // best-effort pass refresh
  return updated;
}
