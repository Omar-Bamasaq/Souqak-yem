import { asRecord } from './contracts.ts';
import { isPublicId } from './marketplace.ts';

export type OrderTransition = 'processing' | 'completed' | 'cancelled';
const text = (value: unknown) => typeof value === 'string' ? value : '';
const amount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;

export function decodeStoreOrder(value: unknown) {
  const record = asRecord(value);
  if (!isPublicId(record?._id) || typeof record.status !== 'string') throw new Error('Invalid store order');
  const buyer = asRecord(record.buyer);
  const payment = asRecord(record.storePaymentDetails);
  const shipping = asRecord(record.shippingDetails);
  return { id: record._id, status: record.status, total: amount(record.total ?? record.totalAmount),
    currency: text(record.currency), createdAt: text(record.createdAt),
    buyer: text(buyer?.name), phone: text(buyer?.phone),
    items: Array.isArray(record.items) ? record.items.flatMap((raw) => {
      const item = asRecord(raw);
      return item && typeof item.title === 'string' ? [{ title: item.title, quantity: amount(item.quantity),
        delivery: item.isAvailableForDelivery === true, total: amount(item.subtotal), currency: text(item.currency) }] : [];
    }) : [],
    payment: payment?.receiptImage ? { bank: text(payment.bankName), holder: text(payment.accountHolderName),
      account: text(payment.accountNumber), sentAt: text(payment.submittedAt) } : null,
    company: text(shipping?.company), tracking: text(shipping?.trackingNumber),
  };
}

export function decodeStoreOrders(value: unknown) {
  const data = asRecord(value);
  if (!Array.isArray(data?.orders) || typeof data.page !== 'number' || typeof data.pages !== 'number' ||
      typeof data.total !== 'number') throw new Error('Invalid store orders page');
  return { items: data.orders.map(decodeStoreOrder), page: data.page, pages: data.pages,
    total: data.total, unread: amount(data.newCount) ?? 0, notifications: data.notificationsEnabled === true };
}
