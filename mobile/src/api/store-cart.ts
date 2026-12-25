import { asRecord } from './contracts.ts';
import { isPublicId } from './marketplace.ts';

export function decodeStoreCart(value: unknown) {
  const cart = asRecord(value);
  if (!Array.isArray(cart?.items) || typeof cart.total !== 'number' || !Number.isFinite(cart.total)) {
    throw new Error('Invalid store cart');
  }
  const decode = (raw: unknown, unavailable: boolean) => {
    const item = asRecord(raw);
    if (!isPublicId(item?.productId) || typeof item.quantity !== 'number' ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1) throw new Error('Invalid cart item');
    return { id: item.productId, quantity: item.quantity, unavailable,
      title: typeof item.title === 'string' ? item.title : '',
      subtotal: typeof item.subtotal === 'number' && Number.isFinite(item.subtotal) ? item.subtotal : null };
  };
  return { total: cart.total, currency: typeof cart.currency === 'string' ? cart.currency : '',
    items: [...cart.items.map((item) => decode(item, false)),
      ...(Array.isArray(cart.blockedItems) ? cart.blockedItems.map((item) => decode(item, true)) : [])] };
}
