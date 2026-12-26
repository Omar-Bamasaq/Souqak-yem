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
      unitPrice: typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) ? item.unitPrice : null,
      subtotal: typeof item.subtotal === 'number' && Number.isFinite(item.subtotal) ? item.subtotal : null };
  };
  const store = asRecord(cart.store);
  const accounts = Array.isArray(cart.bankAccounts) ? cart.bankAccounts.flatMap((raw) => {
    const account = asRecord(raw);
    if (!isPublicId(account?._id)) return [];
    const string = (value: unknown) => typeof value === 'string' ? value : '';
    return [{ id: account._id, bank: string(account.bankName), holder: string(account.accountHolderName),
      number: string(account.accountNumber), currency: string(account.currency) }];
  }) : [];
  const whatsapp = cart.whatsappOrderingEnabled === true && Array.isArray(store?.whatsapp)
    ? [...new Set(store.whatsapp.flatMap((raw) => {
      const value = asRecord(raw)?.value ?? raw;
      if (typeof value !== 'string') return [];
      const number = value.replace(/\D/g, '').replace(/^00/, '');
      return /^\d{8,15}$/.test(number) ? [number] : [];
    }))] : [];
  return { total: cart.total, currency: typeof cart.currency === 'string' ? cart.currency : '',
    checkoutId: isPublicId(cart.checkoutId) && cart.ordersEnabled === true ? cart.checkoutId : null,
    storeId: isPublicId(cart.storeProfileId) ? cart.storeProfileId : '',
    accounts, whatsapp, storeName: typeof store?.storeName === 'string' ? store.storeName : '',
    storeSlug: typeof store?.slug === 'string' ? store.slug : '',
    items: [...cart.items.map((item) => decode(item, false)),
      ...(Array.isArray(cart.blockedItems) ? cart.blockedItems.map((item) => decode(item, true)) : [])] };
}

export function decodeCartOrder(value: unknown) {
  const order = asRecord(value);
  if (!isPublicId(order?._id) || typeof order.total !== 'number' || !Number.isFinite(order.total) ||
      typeof order.currency !== 'string') throw new Error('Invalid checkout result');
  return { id: order._id, total: order.total, currency: order.currency };
}
