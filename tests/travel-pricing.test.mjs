import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateSmartTourPrice, getTravelHoliday } from '../src/utils/pricing.js';

test('meal plans change only the modeled difference from the hotel base plan', () => {
  const base = {
    basePrice: 1000000,
    nights: 7,
    adults: 1,
    country: 'ОАЭ',
    baseMealPlan: 'Без питания (RO)'
  };
  const noMeals = calculateSmartTourPrice({ ...base, mealPlan: 'Без питания (RO)' });
  const allInclusive = calculateSmartTourPrice({ ...base, mealPlan: 'Всё включено (AI)' });

  assert.equal(noMeals.mealSupplement, 0);
  assert.equal(allInclusive.mealSupplement, 320000);
  assert.ok(allInclusive.total > noMeals.total);
});

test('holiday and seasonal demand are itemized in the travel estimate', () => {
  const quote = calculateSmartTourPrice({
    basePrice: 1000000,
    nights: 1,
    adults: 1,
    country: 'ОАЭ',
    departureDate: '2026-03-21',
    bookingDate: '2026-03-01'
  });

  assert.equal(quote.holidayLabel, 'Наурыз / Навруз');
  assert.equal(quote.holidayAdjustment, Math.round(1000000 / 7 * 0.12));
  assert.ok(quote.seasonalAdjustment > 0);
});

test('booking far ahead earns a larger discount and nearby departures get a hot-deal discount', () => {
  const farAhead = calculateSmartTourPrice({
    basePrice: 1000000,
    nights: 7,
    adults: 1,
    departureDate: '2027-06-15',
    bookingDate: '2026-01-01'
  });
  const lastMinute = calculateSmartTourPrice({
    basePrice: 1000000,
    nights: 7,
    adults: 1,
    departureDate: '2026-06-10',
    bookingDate: '2026-06-01'
  });

  assert.equal(farAhead.earlyBirdRate, 0.18);
  assert.equal(farAhead.lastMinuteDiscount, 0);
  assert.equal(lastMinute.lastMinuteRate, 0.1);
  assert.equal(lastMinute.earlyBirdDiscount, 0);
});

test('international lunar holidays use the runtime Umm al-Qura calendar', () => {
  assert.equal(getTravelHoliday('2026-03-20')?.label, 'Ораза айт / Ид аль-Фитр');
  assert.equal(getTravelHoliday('2026-04-14', 'Таиланд')?.label, 'Сонгкран в Таиланде');
  assert.equal(getTravelHoliday('not-a-date'), null);
});
