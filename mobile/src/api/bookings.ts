import { asRecord } from './contracts.ts';
import { isPublicId } from './marketplace.ts';

export function decodeBookings(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Invalid bookings');
  return value.map((raw) => {
    const item = asRecord(raw);
    if (!isPublicId(item?._id) || typeof item.name !== 'string') throw new Error('Invalid booking');
    const text = (value: unknown) => typeof value === 'string' ? value : '';
    return { id: item._id, name: item.name, type: text(item.type), status: text(item.status), note: text(item.note),
      location: text(item.location), reason: text(item.moderationReason),
      area: [asRecord(item.governorateId)?.name, asRecord(item.cityId)?.name].map(text).filter(Boolean).join(' · '),
      images: [item.mainImage, ...(Array.isArray(item.images) ? item.images : [])].map(text).filter(Boolean).slice(0, 5),
      point: typeof item.lat === 'number' && Math.abs(item.lat) <= 90 && typeof item.lng === 'number' && Math.abs(item.lng) <= 180
        ? `${item.lat},${item.lng}` : '',
      rating: typeof item.ratingAverage === 'number' ? item.ratingAverage : 0,
      count: typeof item.ratingCount === 'number' ? item.ratingCount : 0,
      contacts: Array.isArray(item.phones) ? item.phones.flatMap((rawContact) => {
        const contact = asRecord(rawContact);
        const rawPhone = text(contact?.number);
        if (!/^\+?[0-9 ()-]{6,30}$/.test(rawPhone)) return [];
        const phone = rawPhone.replace(/[^\d+]/g, '');
        return contact?.type === 'whatsapp' ? [{ label: 'واتساب', url: 'https://wa.me/' + phone.replace(/^\+|^00/, '') }]
          : contact?.type === 'phone' ? [{ label: 'اتصال', url: 'tel:' + phone }] : [];
      }) : [] };
  });
}

export function decodeBookingRatings(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Invalid booking ratings');
  return Object.fromEntries(value.flatMap((raw) => {
    const item = asRecord(raw);
    return isPublicId(item?.bookingServiceId) && typeof item.stars === 'number' ? [[item.bookingServiceId, item.stars]] : [];
  }));
}
