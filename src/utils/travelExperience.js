import { calculateSmartTourPrice } from './pricing';

export const TRAVEL_ALERTS_KEY = 'at_price_alerts';
export const TRAVEL_LOYALTY_KEY = 'at_loyalty';
export const TRAVEL_GIFT_CERTS_KEY = 'at_gift_certificates';

export const loadJSON = (key, fallback) => {
  if (typeof window === 'undefined') return fallback;
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
};

export const saveJSON = (key, value) => {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(key, JSON.stringify(value));
  }
};

export const formatDateKey = date => {
  const value = new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
};

export const getDemoPriceCalendar = (hotel, nights = 7, startDate = new Date(), mealPlan = '') => {
  const base = Number(hotel?.price) || 0;

  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(startDate);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + index);
    const dateKey = formatDateKey(date);
    const quote = calculateSmartTourPrice({
      basePrice: base,
      nights,
      adults: 1,
      children: 0,
      country: hotel?.country || '',
      mealPlan,
      baseMealPlan: hotel?.meal || '',
      departureDate: dateKey
    });
    return {
      date: dateKey,
      label: date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }),
      price: quote.total,
      holidayLabel: quote.holidayLabel,
      lastMinuteDiscount: quote.lastMinuteDiscount,
      earlyBirdDiscount: quote.earlyBirdDiscount,
      seasonalAdjustment: quote.seasonalAdjustment
    };
  });
};

export const createGiftCertificate = (value, recipient = '') => {
  const code = `AT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  return {
    code,
    value: Math.max(10000, Number(value) || 10000),
    recipient: String(recipient || '').trim(),
    status: 'active',
    createdAt: new Date().toISOString()
  };
};
