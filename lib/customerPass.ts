import "server-only";
import type { Business, CustomerCard, LoyaltyCard } from "./types";
import { effectivePlan } from "./plans";
import { getBusinessById, getLoyaltyCard } from "./serverData";
import { walletConfigured, syncLoyaltyObject } from "./googleWallet";
import { appleConfigured, buildPkpass } from "./appleWallet";
import { sendApplePassPush } from "./apns";
import { getPushTokens } from "./appleNotify";

// Everything a customer pass takes from its business, resolved in one place: the
// description, white-label, the shop location, and (passContext) the card with the
// business logo as its default.
export function businessPassInfo(business: Business | null | undefined) {
  return {
    description: business?.description,
    hideBranding: business ? effectivePlan(business).removeBranding : false,
    shopLocation: business?.shopLocation,
  };
}

export function passContext(card: LoyaltyCard, business: Business | null | undefined) {
  return { card: { ...card, logoPng: card.logoPng || business?.logoPng }, ...businessPassInfo(business) };
}

// After a customer card was written (stamp, reward, referral, reminder, birthday):
// update its Google pass and push its Apple pass, in parallel. `customer` is the card
// as it is NOW (after the write); the write itself already set lastEvent/appleUpdatedTag.
// `notify` buzzes the Android phone (Google allows 3 notifying messages per pass a day);
// iPhones read lastEventNotify from the card. `tokens` skips the Apple lookup when the
// caller already has them. Best-effort: never throws; returns false if a wallet failed.
export async function notifyCustomerPass(
  customer: CustomerCard,
  card: LoyaltyCard,
  business: Business | null | undefined,
  opts: { message?: string; notify: boolean; tokens?: string[] }
): Promise<boolean> {
  const ctx = passContext(card, business);
  const results = await Promise.allSettled([
    walletConfigured() && customer.googleObjectId
      ? syncLoyaltyObject(customer, ctx.card, opts.message, ctx.description, ctx.hideBranding, opts.notify)
      : null,
    appleConfigured() ? (async () => sendApplePassPush(opts.tokens ?? (await getPushTokens([customer.id]))))() : null,
  ]);
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  failed.forEach((r) => console.error("[pass notify]", customer.id, r.reason));
  return failed.length === 0;
}

// The signed .pkpass for a customer card (download link and Apple's re-fetch).
export async function buildCustomerPkpass(customer: CustomerCard): Promise<{ card: LoyaltyCard; buffer: Buffer } | null> {
  const [card, business] = await Promise.all([getLoyaltyCard(customer.loyaltyCardId), getBusinessById(customer.businessId)]);
  if (!card) return null;
  const ctx = passContext(card, business);
  const buffer = await buildPkpass(customer, ctx.card, ctx.description, customer.broadcastMessage, ctx.hideBranding, ctx.shopLocation);
  return { card, buffer };
}
