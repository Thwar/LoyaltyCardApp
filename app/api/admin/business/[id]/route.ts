import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { adminDb, adminAuth } from "@/lib/firebaseAdmin";
import { COLLECTIONS, type Business, type CustomerCard, type LoyaltyCard, type Member } from "@/lib/types";
import { effectivePlan, getPlan, type PlanId } from "@/lib/plans";
import { closeBusiness } from "@/lib/closeBusiness";
import { sendPlanActivatedEmail } from "@/lib/planEmail";
import { getMembershipProgramByBusiness } from "@/lib/serverData";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// GET — full detail for one business: its cards + clients.
export async function GET(req: Request, ctx: Ctx) {
  const admin = await requireAdmin(req);
  if (!admin.ok) return admin.res;
  const { id } = await ctx.params;

  const db = adminDb();
  const bizDoc = await db.collection(COLLECTIONS.BUSINESSES).doc(id).get();
  if (!bizDoc.exists) return NextResponse.json({ error: "Negocio no encontrado." }, { status: 404 });
  const business = { id, ...(bizDoc.data() as Omit<Business, "id">) };

  const [cardSnap, custSnap, program, memberSnap] = await Promise.all([
    db.collection(COLLECTIONS.LOYALTY_CARDS).where("businessId", "==", id).get(),
    db.collection(COLLECTIONS.CUSTOMER_CARDS).where("businessId", "==", id).get(),
    getMembershipProgramByBusiness(id),
    db.collection(COLLECTIONS.MEMBERS).where("businessId", "==", id).get(),
  ]);

  let ownerEmail = business.ownerEmail ?? null;
  if (!ownerEmail && business.ownerId) {
    try {
      ownerEmail = (await adminAuth().getUser(business.ownerId)).email ?? null;
    } catch {
      /* owner may have been removed */
    }
  }

  const cards = cardSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<LoyaltyCard, "id">) }))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const customers = custSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerCard, "id">) }))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  // VIP members of the business's current program (god mode can renew them).
  const members = memberSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Member, "id">) }))
    .filter((m) => !program || m.programId === program.id)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return NextResponse.json({
    business: { ...business, ownerEmail, effectivePlan: effectivePlan(business).id },
    cards,
    customers,
    program,
    members,
  });
}

// PATCH — set plan + expiration (god-mode billing-by-hand).
export async function PATCH(req: Request, ctx: Ctx) {
  const admin = await requireAdmin(req);
  if (!admin.ok) return admin.res;
  const { id } = await ctx.params;

  const body = await req.json().catch(() => ({}));

  // Reset ONLY the rate-limit timer (keep the message history): mark "now" so
  // broadcasts at/before it no longer count toward the daily limit.
  if (body?.resetBroadcastTimer === true) {
    const ref = adminDb().collection(COLLECTIONS.BUSINESSES).doc(id);
    if (!(await ref.get()).exists) return NextResponse.json({ error: "Negocio no encontrado." }, { status: 404 });
    await ref.update({ broadcastRateResetAt: Date.now() });
    return NextResponse.json({ ok: true, reset: "timer" });
  }
  // Clear the broadcast message history (the displayed log).
  if (body?.resetBroadcastHistory === true) {
    const ref = adminDb().collection(COLLECTIONS.BUSINESSES).doc(id);
    if (!(await ref.get()).exists) return NextResponse.json({ error: "Negocio no encontrado." }, { status: 404 });
    await ref.update({ broadcastHistory: [] });
    return NextResponse.json({ ok: true, reset: "history" });
  }

  const plan = String(body?.plan || "") as PlanId;
  if (!getPlan(plan) || !["gratis", "cafe", "negocio"].includes(plan)) {
    return NextResponse.json({ error: "Plan inválido." }, { status: 400 });
  }
  const rawExp = body?.planExpiresAt;
  const exp = rawExp == null || rawExp === "" ? null : Number(rawExp);
  // Free plans never carry an expiry; paid plans keep one only if it's a valid future-ish number.
  const planExpiresAt = plan === "gratis" ? null : Number.isFinite(exp) ? exp : null;

  const ref = adminDb().collection(COLLECTIONS.BUSINESSES).doc(id);
  if (!(await ref.get()).exists) return NextResponse.json({ error: "Negocio no encontrado." }, { status: 404 });
  await ref.update({ plan, planExpiresAt });

  // Optional "your plan is active" email to the owner. The plan is already saved;
  // a failed email is reported back, never undone.
  if (body?.notifyOwner === true && getPlan(plan).paid) {
    const biz = (await ref.get()).data() as Omit<Business, "id">;
    let to = biz.ownerEmail ?? null;
    if (!to && biz.ownerId) {
      try {
        to = (await adminAuth().getUser(biz.ownerId)).email ?? null;
      } catch {
        /* owner may have been removed */
      }
    }
    if (!to) return NextResponse.json({ ok: true, plan, planExpiresAt, emailError: "El dueño no tiene correo." });
    try {
      await sendPlanActivatedEmail({ to, businessName: biz.name, plan, planExpiresAt });
      return NextResponse.json({ ok: true, plan, planExpiresAt, emailedTo: to });
    } catch (e) {
      console.error("[admin plan] email:", e);
      return NextResponse.json({ ok: true, plan, planExpiresAt, emailError: e instanceof Error ? e.message : "No se pudo enviar el correo." });
    }
  }
  return NextResponse.json({ ok: true, plan, planExpiresAt });
}

// DELETE — remove a business, greying out customers' wallet passes the same way
// program-deactivation does. We first set the program(s) inactive and push so the
// passes rebuild as VOIDED; Apple needs the card record to keep serving that voided
// pass, so we KEEP the (now scrubbed) cards rather than nuke them. Then we scrub
// customer PII and delete the ledgers + the business record. Requires the business
// name typed back. Leaves the owner's Firebase Auth login intact (per the chosen scope).
export async function DELETE(req: Request, ctx: Ctx) {
  const admin = await requireAdmin(req);
  if (!admin.ok) return admin.res;
  const { id } = await ctx.params;

  const db = adminDb();
  const bizDoc = await db.collection(COLLECTIONS.BUSINESSES).doc(id).get();
  if (!bizDoc.exists) return NextResponse.json({ error: "Negocio no encontrado." }, { status: 404 });
  const business = bizDoc.data() as Omit<Business, "id">;

  const body = await req.json().catch(() => ({}));
  const confirm = String(body?.confirm || "").trim();
  if (confirm.toLowerCase() !== (business.name || "").trim().toLowerCase()) {
    return NextResponse.json(
      { error: `Para eliminar, escribe el nombre exacto del negocio: "${business.name}".` },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, ...(await closeBusiness(id)) });
}
