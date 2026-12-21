import { adminDb } from "@/lib/firebaseAdmin";
import { COLLECTIONS } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { deviceLibraryIdentifier: string; passTypeIdentifier: string };

// Apple polls this to learn which of a device's passes changed since `tag`.
export async function GET(req: Request, ctx: { params: Promise<Params> }) {
  const { deviceLibraryIdentifier, passTypeIdentifier } = await ctx.params;
  const since = Number(new URL(req.url).searchParams.get("passesUpdatedSince") || 0);

  const regs = await adminDb()
    .collection(COLLECTIONS.APPLE_REGISTRATIONS)
    .where("deviceLibraryIdentifier", "==", deviceLibraryIdentifier)
    .where("passTypeIdentifier", "==", passTypeIdentifier)
    .get();
  if (regs.empty) return new Response(null, { status: 204 });

  // The serial is a loyalty card OR a membership: read all of the device's serials as
  // customer cards in one batched call (only the tag), then the misses as members.
  // Apple calls this after every push, so this replaced 1-2 sequential reads per pass.
  const db = adminDb();
  const serials = [...new Set(regs.docs.map((r) => r.data().serialNumber as string))];
  const tagOnly = { fieldMask: ["appleUpdatedTag"] };
  const cardSnaps = await db.getAll(...serials.map((s) => db.collection(COLLECTIONS.CUSTOMER_CARDS).doc(s)), tagOnly);
  const missing = cardSnaps.filter((d) => !d.exists).map((d) => d.id);
  const memberSnaps = missing.length ? await db.getAll(...missing.map((s) => db.collection(COLLECTIONS.MEMBERS).doc(s)), tagOnly) : [];

  const serialNumbers: string[] = [];
  let maxTag = since;
  for (const d of [...cardSnaps, ...memberSnaps]) {
    if (!d.exists) continue;
    const tag = Number(d.get("appleUpdatedTag") || 0);
    if (tag > since) {
      serialNumbers.push(d.id);
      if (tag > maxTag) maxTag = tag;
    }
  }
  if (!serialNumbers.length) return new Response(null, { status: 204 });
  return Response.json({ lastUpdated: String(maxTag), serialNumbers });
}
