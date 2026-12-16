import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { adminDb } from "@/lib/firebaseAdmin";
import { getMember } from "@/lib/serverData";
import { updateMember } from "@/lib/memberActions";
import { COLLECTIONS } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// God mode: manage any business's VIP member (renew, reset visits, deactivate).
// Same body and behavior as the owner's /api/membership/member PATCH.
export async function PATCH(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin.ok) return admin.res;
  try {
    const body = await req.json().catch(() => ({}));
    const member = await getMember(String(body.memberId || ""));
    if (!member) return NextResponse.json({ error: "Socio no encontrado." }, { status: 404 });
    console.log(`[admin] ${admin.email} updating member ${member.id} (business ${member.businessId})`, JSON.stringify(body));
    return NextResponse.json({ member: await updateMember(member, body) });
  } catch (e: unknown) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error del servidor" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const admin = await requireAdmin(req);
  if (!admin.ok) return admin.res;
  const body = await req.json().catch(() => ({}));
  const member = await getMember(String(body.memberId || ""));
  if (!member) return NextResponse.json({ error: "Socio no encontrado." }, { status: 404 });
  console.log(`[admin] ${admin.email} deleting member ${member.id} (business ${member.businessId})`);
  await adminDb().collection(COLLECTIONS.MEMBERS).doc(member.id).delete();
  return NextResponse.json({ ok: true });
}
