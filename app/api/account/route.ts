import { NextResponse } from "next/server";
import { authenticate } from "@/lib/serverAuth";
import { adminAuth } from "@/lib/firebaseAdmin";
import { getBusinessByOwner } from "@/lib/serverData";
import { closeBusiness } from "@/lib/closeBusiness";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Close the owner's account: the business is closed (passes voided, personal data
// scrubbed, see lib/closeBusiness.ts), then the owner's login is removed.
export async function DELETE(req: Request) {
  try {
    const session = await authenticate(req);
    if (!session.ok) return NextResponse.json({ error: session.reason }, { status: session.status });

    // Irreversible: require explicit confirmation in the body, not just the UI gate.
    const body = await req.json().catch(() => ({}));
    if (String(body?.confirm || "").trim().toUpperCase() !== "ELIMINAR") {
      return NextResponse.json({ error: "Confirmación requerida para eliminar la cuenta." }, { status: 400 });
    }

    const business = await getBusinessByOwner(session.uid);
    if (business) await closeBusiness(business.id);

    // Remove the owner's login last.
    try {
      await adminAuth().deleteUser(session.uid);
    } catch (e) {
      console.error("[account] deleteUser failed:", e);
    }

    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Error del servidor" }, { status: 500 });
  }
}
