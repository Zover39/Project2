export const MEAL_TYPES = [
  'Без питания (RO / EP)',
  'Завтрак (BB)',
  'Полупансион: завтрак и ужин (HB)',
  'Полупансион + напитки (HB+)',
  'Полный пансион: три приёма пищи (FB)',
  'Полный пансион + напитки (FB+)',
  'Всё включено (AI)',
  'Ультра всё включено (UAI)',
  'Питание по тарифу отеля'
];

const DEMO_MEAL_PLANS_BY_COUNTRY = {
  'ОАЭ': [MEAL_TYPES[0], MEAL_TYPES[1], MEAL_TYPES[2], MEAL_TYPES[4], MEAL_TYPES[6]],
  'Турция': MEAL_TYPES.slice(0, 8),
  'Таиланд': [MEAL_TYPES[0], MEAL_TYPES[1], MEAL_TYPES[2], MEAL_TYPES[4]],
  'Египет': [MEAL_TYPES[0], MEAL_TYPES[1], MEAL_TYPES[2], MEAL_TYPES[4], MEAL_TYPES[6], MEAL_TYPES[7]],
  'Мальдивы': [MEAL_TYPES[1], MEAL_TYPES[2], MEAL_TYPES[4], MEAL_TYPES[6], MEAL_TYPES[7]],
  'Вьетнам': [MEAL_TYPES[0], MEAL_TYPES[1], MEAL_TYPES[2], MEAL_TYPES[4]],
  'Бали': [MEAL_TYPES[0], MEAL_TYPES[1], MEAL_TYPES[2], MEAL_TYPES[4]]
};

export const getMealPlanKey = value => {
  const text = String(value || '').toLowerCase().replace(/[–—]/g, '-');
  if (/\b(uai)\b|ultra|ультра/.test(text)) return 'uai';
  if (/\b(ai)\b|all[\s-]*inclusive|всё включено|все включено/.test(text)) return 'ai';
  if (/full[\s-]*board|полный пансион|\bfb\b/.test(text)) return /plus|\+|напитк/.test(text) ? 'fb-plus' : 'fb';
  if (/half[\s-]*board|полупансион|\bhb\b/.test(text)) return /plus|\+|напитк/.test(text) ? 'hb-plus' : 'hb';
  if (/breakfast|завтрак|\bbb\b/.test(text)) return 'bb';
  if (/room[\s-]*only|без питания|\bro\b|\bep\b/.test(text)) return 'ro';
  if (/тариф|уточнить|выбранн/.test(text)) return 'hotel-rate';
  return text.trim();
};

export const mealPlansMatch = (hotel, selectedMeal) => {
  if (!selectedMeal || selectedMeal === 'ALL') return true;
  const selectedKey = getMealPlanKey(selectedMeal);
  const availablePlans = [
    ...(Array.isArray(hotel?.demoMealPlans) ? hotel.demoMealPlans : getDemoMealPlans(hotel?.country)),
    ...(Array.isArray(hotel?.mealPlans) ? hotel.mealPlans : []),
    hotel?.meal
  ];
  return availablePlans.some(plan => getMealPlanKey(plan) === selectedKey);
};

export const getCanonicalMealPlan = value => {
  const key = getMealPlanKey(value);
  return MEAL_TYPES.find(plan => getMealPlanKey(plan) === key) || value;
};

export const getDemoMealPlans = country => (
  DEMO_MEAL_PLANS_BY_COUNTRY[country] || [MEAL_TYPES[0], MEAL_TYPES[1], MEAL_TYPES[2]]
);

const TOUR_SERVICE_SETS = [
  ['Wi-Fi в номере и общих зонах', 'Уборка номера по графику', 'Трансфер из аэропорта — опция', 'Хранение багажа'],
  ['Wi-Fi в общих зонах', 'Уборка по запросу', 'Круглосуточная стойка — проверить', 'Прачечная — опция'],
  ['Wi-Fi в номере — проверить покрытие', 'Ежедневная уборка — уточнить', 'Детские удобства — опция', 'Трансфер — опция'],
  ['Wi-Fi в номере и лобби', 'Смена полотенец по графику', 'Завтрак в номер — опция', 'Ранний заезд — по запросу']
];

export const getDemoTourServices = hotel => {
  const seed = [...String(hotel?.id || hotel?.name || 'hotel')]
    .reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return TOUR_SERVICE_SETS[seed % TOUR_SERVICE_SETS.length];
};
