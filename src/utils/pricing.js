import { getMealPlanKey } from './mealPlans.js';

export const PROMO_CODES = {
  ASTANA10: { code: 'ASTANA10', discountPercent: 10, label: 'Скидка 10% по промокоду ASTANA10' },
  SUMMER2026: { code: 'SUMMER2026', discountPercent: 12, label: 'Летняя скидка 12%' },
  VIP15: { code: 'VIP15', discountPercent: 15, minTotal: 1500000, label: 'VIP-скидка 15% от 1 500 000 ₸' }
};

/**
 * Validate a promo code against an optional subtotal.
 * @param {string} rawCode
 * @param {number} subtotal
 */
export const validatePromoCode = (rawCode, subtotal = 0, promotions = PROMO_CODES) => {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { valid: false, reason: 'Введите промокод' };
  const promo = promotions[code];
  if (!promo || promo.active === false) return { valid: false, reason: 'Промокод не найден или отключён' };
  if (promo.minTotal && subtotal < promo.minTotal) {
    return {
      valid: false,
      reason: `Промокод ${code} действует от ${promo.minTotal.toLocaleString('ru-RU')} ₸`
    };
  }
  return { valid: true, promo };
};

/**
 * Parse an ISO date in UTC so estimates are stable across browser time zones.
 */
const parseDate = value => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date
    : null;
};

const dateKey = date => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
const addUtcDays = (date, days) => new Date(date.getTime() + days * 86400000);
const dayDifference = (first, second) => Math.round((first - second) / 86400000);
const dateDistance = (first, second) => Math.abs(dayDifference(first, second));

const LUNAR_NEW_YEAR_DATES = {
  2025: '2025-01-29',
  2026: '2026-02-17',
  2027: '2027-02-06',
  2028: '2028-01-26',
  2029: '2029-02-13',
  2030: '2030-02-03',
  2031: '2031-01-23',
  2032: '2032-02-11',
  2033: '2033-01-31',
  2034: '2034-02-19',
  2035: '2035-02-08'
};

const DIWALI_DATES = {
  2025: '2025-10-20',
  2026: '2026-11-08',
  2027: '2027-10-29',
  2028: '2028-10-17',
  2029: '2029-11-05',
  2030: '2030-10-26',
  2031: '2031-11-14',
  2032: '2032-11-02',
  2033: '2033-10-22',
  2034: '2034-11-10',
  2035: '2035-10-30'
};

const NYEPI_DATES = {
  2025: '2025-03-29',
  2026: '2026-03-19',
  2027: '2027-03-08',
  2028: '2028-03-26',
  2029: '2029-03-15',
  2030: '2030-03-05',
  2031: '2031-03-23',
  2032: '2032-03-12',
  2033: '2033-03-02',
  2034: '2034-03-21',
  2035: '2035-03-11'
};

const westernEaster = year => {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
};

const thanksgiving = year => {
  const firstDay = new Date(Date.UTC(year, 10, 1));
  const firstThursday = 1 + ((4 - firstDay.getUTCDay() + 7) % 7);
  return new Date(Date.UTC(year, 10, firstThursday + 21));
};

const islamicHoliday = date => {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'numeric',
      timeZone: 'UTC'
    }).formatToParts(date);
    const day = Number(parts.find(part => part.type === 'day')?.value);
    const month = Number(parts.find(part => part.type === 'month')?.value);
    if (month === 10 && day <= 3) return { label: 'Ораза айт / Ид аль-Фитр', rate: 0.16 };
    if (month === 12 && day >= 10 && day <= 13) return { label: 'Курбан айт / Ид аль-Адха', rate: 0.16 };
  } catch (error) {
    console.warn('[pricing] Islamic calendar is unavailable; lunar holiday uplift skipped', error);
  }
  return null;
};

export const getTravelHoliday = (value, country = '') => {
  const date = parseDate(value);
  if (!date) return null;
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const destination = String(country).toLowerCase();
  const newYearWindow = (month === 12 && day >= 20) || (month === 1 && day <= 5);
  if (newYearWindow) return { label: 'Рождество и Новый год', rate: 0.2 };
  if (/таиланд|thailand/.test(destination) && month === 4 && day >= 13 && day <= 15) {
    return { label: 'Сонгкран в Таиланде', rate: 0.12 };
  }
  if (/турц|turkey|türkiye/.test(destination) && month === 10 && day === 29) {
    return { label: 'День Республики в Турции', rate: 0.1 };
  }
  if (/оаэ|uae|emirates/.test(destination) && month === 12 && day >= 2 && day <= 3) {
    return { label: 'Национальный день ОАЭ', rate: 0.12 };
  }
  if (/егип|egypt/.test(destination) && month === 1 && day === 7) {
    return { label: 'Коптское Рождество', rate: 0.1 };
  }
  if (/бали|indonesia/.test(destination)) {
    const nyepi = parseDate(NYEPI_DATES[year]);
    if (nyepi && dateDistance(date, nyepi) <= 1) return { label: 'Ньепи на Бали', rate: 0.12 };
  }
  if (month === 3 && day >= 21 && day <= 23) return { label: 'Наурыз / Навруз', rate: 0.12 };
  if (month === 10 && day >= 1 && day <= 7) return { label: 'Золотая неделя в Китае', rate: 0.15 };

  const lunarNewYear = parseDate(LUNAR_NEW_YEAR_DATES[year]);
  if (lunarNewYear && dateDistance(date, lunarNewYear) <= 3) {
    return { label: 'Лунный Новый год', rate: 0.18 };
  }
  const diwali = parseDate(DIWALI_DATES[year]);
  if (diwali && dateDistance(date, diwali) <= 1) return { label: 'Дивали', rate: 0.13 };

  const easter = westernEaster(year);
  const daysFromEaster = dayDifference(date, easter);
  if (daysFromEaster >= -2 && daysFromEaster <= 1) return { label: 'Пасхальные выходные', rate: 0.12 };

  const thanksgivingDate = thanksgiving(year);
  const daysFromThanksgiving = dayDifference(date, thanksgivingDate);
  if (daysFromThanksgiving >= 0 && daysFromThanksgiving <= 3) {
    return { label: 'День благодарения и выходные', rate: 0.1 };
  }
  return islamicHoliday(date);
};

const getSeasonalRate = (country, month) => {
  const destination = String(country || '').toLowerCase();
  if (/турц|turkey|türkiye/.test(destination)) {
    if (month >= 6 && month <= 9) return 0.1;
    if (month === 5 || month === 10) return 0.04;
    if (month === 11 || month <= 3) return -0.07;
  }
  if (/оаэ|uae|emirates/.test(destination)) {
    if (month >= 11 || month <= 3) return 0.1;
    if (month >= 6 && month <= 8) return -0.08;
  }
  if (/егип|egypt/.test(destination)) {
    if (month >= 10 || month <= 4) return 0.08;
    if (month >= 6 && month <= 8) return -0.07;
  }
  if (/мальдив|maldives/.test(destination)) {
    if (month >= 12 || month <= 4) return 0.1;
    if (month >= 5 && month <= 10) return -0.06;
  }
  if (/таиланд|thailand|вьетнам|vietnam/.test(destination)) {
    if (month >= 11 || month <= 3) return 0.08;
    if (month >= 5 && month <= 10) return -0.06;
  }
  if (/бали|indonesia/.test(destination)) {
    if (month >= 4 && month <= 10) return 0.08;
    if (month >= 11 || month <= 3) return -0.05;
  }
  return 0;
};

const getEarlyBirdRate = days => {
  if (days >= 365) return 0.18;
  if (days >= 180) return 0.15;
  if (days >= 120) return 0.12;
  if (days >= 60) return 0.08;
  if (days >= 30) return 0.05;
  return 0;
};

const getLastMinuteRate = days => {
  if (days >= 0 && days <= 3) return 0.2;
  if (days <= 7 && days >= 0) return 0.15;
  if (days <= 14 && days >= 0) return 0.1;
  return 0;
};

const getMealPlanRate = key => {
  if (key === 'bb') return 0.05;
  if (key === 'hb') return 0.12;
  if (key === 'hb-plus') return 0.17;
  if (key === 'fb') return 0.2;
  if (key === 'fb-plus') return 0.25;
  if (key === 'ai') return 0.32;
  if (key === 'uai') return 0.4;
  return 0;
};

/**
 * Estimate a tour price. Demand adjustments and discounts are illustrative,
 * not live rates or inventory from a hotel, airline, or tour operator.
 */
export const calculateSmartTourPrice = ({
  basePrice = 0,
  nights = 7,
  adults = 2,
  children = 0,
  flightClass = 1,
  departureDate = '',
  bookingDate = new Date(),
  country = '',
  mealPlan = '',
  baseMealPlan = '',
  promoCode = '',
  promotions = PROMO_CODES
}) => {
  const safeNights = Math.max(1, Math.floor(Number(nights) || 7));
  const safeAdults = Math.max(1, Number(adults) || 1);
  const safeChildren = Math.max(0, Number(children) || 0);
  const safeClass = Math.max(1, Number(flightClass) || 1);
  const safeBasePrice = Math.max(0, Number(basePrice) || 0);
  const effectivePax = safeAdults + safeChildren * 0.65;
  const subtotal = Math.round(safeBasePrice * (safeNights / 7) * effectivePax * safeClass);
  const departure = parseDate(departureDate);
  const bookedAt = parseDate(bookingDate) || parseDate(dateKey(new Date()));
  const daysToDeparture = departure && bookedAt ? dayDifference(departure, bookedAt) : null;

  let totalSeasonalRate = 0;
  let totalHolidayRate = 0;
  let totalWeekendRate = 0;
  const holidayLabels = new Set();
  if (departure) {
    for (let offset = 0; offset < safeNights; offset += 1) {
      const night = addUtcDays(departure, offset);
      const holiday = getTravelHoliday(dateKey(night), country);
      const seasonalRate = getSeasonalRate(country, night.getUTCMonth() + 1);
      const weekendRate = night.getUTCDay() === 5 || night.getUTCDay() === 6 ? 0.05 : 0;
      totalSeasonalRate += seasonalRate;
      totalHolidayRate += holiday?.rate || 0;
      totalWeekendRate += weekendRate;
      if (holiday) holidayLabels.add(holiday.label);
    }
  }
  const seasonalRate = totalSeasonalRate / safeNights;
  const holidayRate = totalHolidayRate / safeNights;
  const weekendRate = totalWeekendRate / safeNights;
  const mealKey = getMealPlanKey(mealPlan);
  const baseMealRate = getMealPlanRate(getMealPlanKey(baseMealPlan));
  const mealRate = mealPlan && mealKey !== 'hotel-rate'
    ? getMealPlanRate(mealKey) - baseMealRate
    : 0;
  const seasonalAdjustment = Math.round(subtotal * seasonalRate);
  const holidayAdjustment = Math.round(subtotal * holidayRate);
  const weekendAdjustment = Math.round(subtotal * weekendRate);
  const mealSupplement = Math.round(subtotal * mealRate);
  const adjustedSubtotal = Math.max(0, subtotal + seasonalAdjustment + holidayAdjustment + weekendAdjustment + mealSupplement);

  const lastMinuteRate = daysToDeparture == null ? 0 : getLastMinuteRate(daysToDeparture);
  const earlyBirdRate = daysToDeparture == null || lastMinuteRate ? 0 : getEarlyBirdRate(daysToDeparture);
  const lastMinuteDiscount = Math.round(adjustedSubtotal * lastMinuteRate);
  const earlyBirdDiscount = Math.round(adjustedSubtotal * earlyBirdRate);
  const afterDateDiscount = Math.max(0, adjustedSubtotal - lastMinuteDiscount - earlyBirdDiscount);
  const promoCheck = promoCode ? validatePromoCode(promoCode, afterDateDiscount, promotions) : { valid: false };
  const promoDiscount = promoCheck.valid
    ? Math.round(afterDateDiscount * (promoCheck.promo.discountPercent / 100))
    : 0;
  const total = Math.max(0, afterDateDiscount - promoDiscount);

  return {
    subtotal,
    seasonalAdjustment,
    seasonalRate,
    holidayAdjustment,
    holidayRate,
    holidayLabel: [...holidayLabels].join(', '),
    weekendAdjustment,
    mealSupplement,
    mealRate,
    lastMinuteDiscount,
    lastMinuteRate,
    earlyBirdDiscount,
    earlyBirdRate,
    daysToDeparture,
    promoDiscount,
    promoApplied: promoCheck.valid ? promoCheck.promo : null,
    promoError: promoCode && !promoCheck.valid ? promoCheck.reason : '',
    total
  };
};

// Legacy helper kept for backward compatibility
export const calculatePrice = ({ hotel, room, nights, adults, childrenCount, flightClass }) => {
  if (!hotel || !room) return 0;
  const result = calculateSmartTourPrice({
    basePrice: hotel.price + room.priceExtra,
    nights,
    adults,
    children: childrenCount,
    flightClass
  });
  return result.total;
};
