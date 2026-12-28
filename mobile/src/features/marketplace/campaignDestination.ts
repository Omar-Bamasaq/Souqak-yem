import type { Href } from "expo-router";

const routes = new Map<string, Href>([
  ['/account', '/account'],
  ['/secure-deal-explanation', '/refund-escrow'], ['/seller/store/create', '/market/register-store'],
  ['/family-production/register', '/market/register-store?type=family-production'], ['/wallet-services', '/market/digital-services'],
  ['/seller/verification', '/market/seller-verification'], ['/seller/subscriptions', '/market/subscriptions'],
  ['/wallet', '/market/wallet'], ['/referrals', '/market/referrals'], ['/auctions', '/market/auctions'],
  ['/quote-requests', '/market/quotes'], ['/partners', '/partners'], ['/how-it-works', '/how-it-works'], ['/refund-escrow', '/refund-escrow'],
]);
export function campaignDestination(path: unknown): Href | undefined {
  return typeof path === 'string' ? routes.get(path) : undefined;
}
