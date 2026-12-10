import { useMemo, useState } from 'react';
import HotelListingCard from './HotelListingCard';
import GuestSelector from './GuestSelector';
import { getPublishedReviews } from '../../utils/reviews';
import { calculateSmartTourPrice } from '../../utils/pricing';
import { getCanonicalMealPlan, mealPlansMatch, MEAL_TYPES } from '../../utils/mealPlans';

const addNightsToDate = (date, nights) => {
  if (!date) return '';
  const result = new Date(`${date}T00:00:00`);
  result.setDate(result.getDate() + nights);
  return `${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, '0')}-${String(result.getDate()).padStart(2, '0')}`;
};

export function TourFinder({ app }) {
  const {
    hotels, COUNTRIES, formatMoney, favorites, toggleFav, openHotel, compareIds,
    toggleCompare, adults, children, updateGuestCounts, checkInDate, setCheckInDate,
    setCheckOutDate, tourConfig, setTourConfig, togglePriceAlert, isPriceAlertEnabled,
    filterMeal, setFilterMeal
  } = app;
  const [country, setCountry] = useState('ALL');
  const [budget, setBudget] = useState(3000000);
  const [minimumStars, setMinimumStars] = useState(0);
  const [preferences, setPreferences] = useState([]);
  const guests = adults + children;
  const nights = tourConfig.nights || 7;
  const amenitiesText = hotel => Array.isArray(hotel.amenities) ? hotel.amenities.join(' ') : String(hotel.amenities || '');
  const preferenceOptions = [
    { id: 'beach', label: 'Пляж', matches: hotel => /пляж|побереж|лагун/i.test(`${hotel.beach || ''} ${amenitiesText(hotel)}`) },
    { id: 'pool', label: 'Бассейн', matches: hotel => /бассейн|аквапарк/i.test(amenitiesText(hotel)) },
    { id: 'family', label: 'Для семьи', matches: hotel => /дет|семь|аквапарк|family/i.test(amenitiesText(hotel)) },
    { id: 'all-inclusive', label: 'Всё включено', matches: hotel => mealPlansMatch(hotel, MEAL_TYPES[6]) || mealPlansMatch(hotel, MEAL_TYPES[7]) },
    { id: 'rating', label: 'Высокий рейтинг', matches: hotel => Number(hotel.rating) >= 4.5 }
  ];

  const results = useMemo(() => hotels
    .filter(hotel => hotel.status !== 'archived')
    .filter(hotel => country === 'ALL' || hotel.country === country)
    .filter(hotel => !minimumStars || hotel.stars >= minimumStars)
    .filter(hotel => filterMeal === 'ALL' || mealPlansMatch(hotel, filterMeal))
    .map(hotel => ({
      hotel,
      price: calculateSmartTourPrice({
        basePrice: hotel.price,
        nights,
        adults,
        children,
        flightClass: tourConfig.class || 1,
        departureDate: checkInDate,
        country: hotel.country,
        mealPlan: filterMeal === 'ALL' ? '' : filterMeal,
        baseMealPlan: hotel.meal
      })
    }))
    .filter(item => item.price.total <= budget)
    .map(hotel => {
      const { hotel: item, price } = hotel;
      const total = price.total;
      const matched = preferenceOptions.filter(option => preferences.includes(option.id) && option.matches(item));
      const missed = preferenceOptions.filter(option => preferences.includes(option.id) && !option.matches(item));
      const budgetFit = budget > 0 ? Math.max(0, Math.round(10 * (1 - total / budget))) : 0;
      const score = Math.round((preferences.length ? matched.length / preferences.length * 90 : 60) + budgetFit);
      return { hotel: item, price, score: Math.min(100, score), total, matched, missed };
    })
    .sort((a, b) => b.score - a.score || a.total - b.total),
  [hotels, country, minimumStars, filterMeal, nights, guests, adults, children, budget, preferences, tourConfig.class, checkInDate]);

  return (
    <section className="space-y-6">
      <div className="rounded-3xl bg-gradient-to-r from-indigo-900 to-indigo-700 p-6 sm:p-8 text-white shadow-xl">
        <h2 className="text-2xl sm:text-3xl font-black">Подбор тура под ваш бюджет</h2>
        <p className="mt-2 text-sm text-indigo-200">Укажите параметры — стоимость рассчитывается для выбранных гостей и длительности. Доступность дат пока не проверяется.</p>
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="text-xs font-bold">Страна
            <select value={country} onChange={event => setCountry(event.target.value)} className="mt-1 w-full rounded-xl bg-white p-3 text-sm text-slate-900">
              <option value="ALL">Любая страна</option>
              {COUNTRIES.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold">Дата заезда
            <input type="date" min={new Date().toLocaleDateString('sv-SE')} value={checkInDate || ''} onChange={event => {
              const nextDate = event.target.value;
              setCheckInDate(nextDate);
              setCheckOutDate(addNightsToDate(nextDate, nights));
            }} className="mt-1 w-full rounded-xl bg-white p-3 text-sm text-slate-900" />
          </label>
          <label className="text-xs font-bold">Длительность
            <select value={nights} onChange={event => {
              const nextNights = Number(event.target.value);
              setTourConfig(config => ({ ...config, nights: nextNights }));
              if (checkInDate) setCheckOutDate(addNightsToDate(checkInDate, nextNights));
            }} className="mt-1 w-full rounded-xl bg-white p-3 text-sm text-slate-900">
              {[3, 5, 7, 10, 14].map(value => <option key={value} value={value}>{value} ночей</option>)}
            </select>
          </label>
          <div className="rounded-xl bg-white p-3 text-slate-900">
            <p className="mb-2 text-xs font-bold">Количество гостей</p>
            <GuestSelector adults={adults} children={children} onChange={updateGuestCounts} />
          </div>
          <label className="text-xs font-bold">Минимум звёзд
            <select value={minimumStars} onChange={event => setMinimumStars(Number(event.target.value))} className="mt-1 w-full rounded-xl bg-white p-3 text-sm text-slate-900">
              <option value={0}>Любой рейтинг</option>
              {[3, 4, 5].map(value => <option key={value} value={value}>{value}+ звёзд</option>)}
            </select>
          </label>
          <label className="text-xs font-bold">Питание
            <select value={getCanonicalMealPlan(filterMeal)} onChange={event => setFilterMeal(event.target.value)} className="mt-1 w-full rounded-xl bg-white p-3 text-sm text-slate-900">
              <option value="ALL">Любой вариант</option>
              {MEAL_TYPES.map(meal => <option key={meal} value={meal}>{meal}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold">Бюджет: {formatMoney(budget)} ₸
            <input type="range" min="200000" max="50000000" step="500000" value={budget} onChange={event => setBudget(Number(event.target.value))} className="mt-3 w-full accent-indigo-300" />
          </label>
        </div>
        <div className="mt-5 border-t border-white/15 pt-4">
          <p className="mb-2 text-xs font-bold">Что важно? Выберите приоритеты для ранжирования</p>
          <div className="flex flex-wrap gap-2">
            {preferenceOptions.map(option => {
              const selected = preferences.includes(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setPreferences(current => selected ? current.filter(item => item !== option.id) : [...current, option.id])}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${selected ? 'border-white bg-white text-indigo-900' : 'border-white/30 bg-white/10 text-white hover:bg-white/20'}`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-bold text-lg">Подходящих вариантов: {results.length}</h3>
        {checkInDate && <p className="text-sm text-slate-500">Планируемый заезд: {new Date(`${checkInDate}T00:00:00`).toLocaleDateString('ru-RU')}</p>}
      </div>
      {results.length ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {results.map(({ hotel, price, score, total, matched, missed }) => (
            <div key={hotel.id} className="space-y-2">
              <HotelListingCard
                hotel={hotel}
                priceEstimate={price}
                pricingNights={nights}
                pricingGuests={guests}
                isFavorite={favorites.includes(hotel.id)}
                onToggleFavorite={toggleFav}
                onSelect={selectedHotel => openHotel(selectedHotel, {
                  adults,
                  children,
                  nights,
                  departureDate: checkInDate,
                  mealPlan: filterMeal === 'ALL' ? undefined : filterMeal
                })}
                isCompared={compareIds.includes(hotel.id)}
                onToggleCompare={toggleCompare}
                isWatching={isPriceAlertEnabled(hotel.id)}
                onToggleWatch={togglePriceAlert}
              />
              <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-indigo-700 dark:text-indigo-300">Совпадение: {score}%</span>
                  <span className="font-semibold">{formatMoney(total)} ₸ · ориентир на {guests} гостей</span>
                </div>
                <p className="mt-1 text-slate-500">
                  Демо-состав: {formatMoney(price.subtotal)} ₸
                  {price.mealSupplement !== 0 && ` · питание ${price.mealSupplement > 0 ? '+' : '−'}${formatMoney(Math.abs(price.mealSupplement))} ₸`}
                  {price.seasonalAdjustment !== 0 && ` · сезон ${price.seasonalAdjustment > 0 ? '+' : '−'}${formatMoney(Math.abs(price.seasonalAdjustment))} ₸`}
                  {price.holidayAdjustment > 0 && ` · праздник +${formatMoney(price.holidayAdjustment)} ₸`}
                  {price.weekendAdjustment > 0 && ` · выходные +${formatMoney(price.weekendAdjustment)} ₸`}
                  {price.lastMinuteDiscount > 0 && ` · горящий тур −${formatMoney(price.lastMinuteDiscount)} ₸`}
                  {price.earlyBirdDiscount > 0 && ` · раннее бронирование −${formatMoney(price.earlyBirdDiscount)} ₸`}
                  {price.promoDiscount > 0 && ` · промокод −${formatMoney(price.promoDiscount)} ₸`}
                </p>
                {matched.length > 0 && <p className="mt-1 text-emerald-700 dark:text-emerald-300">Подходит: {matched.map(item => item.label).join(', ')}</p>}
                {missed.length > 0 && <p className="mt-1 text-amber-700 dark:text-amber-300">Проверьте: нет явного совпадения по «{missed.map(item => item.label).join('», «')}»</p>}
                {preferences.length === 0 && <p className="mt-1 text-slate-500">Выберите приоритеты выше — подбор объяснит, что совпало и что стоит проверить.</p>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-2xl bg-white dark:bg-slate-900 p-8 text-center text-slate-500">Нет вариантов в выбранном бюджете. Попробуйте увеличить бюджет или изменить параметры.</p>
      )}
    </section>
  );
}

export function HotelComparison({ app }) {
  const { comparedHotels, clearCompare, openHotel, formatMoney, setActiveTab, tourConfig, adults, children, checkInDate, filterMeal } = app;
  const guestCount = adults + children;
  const nights = tourConfig.nights || 7;
  const priceFor = hotel => calculateSmartTourPrice({
    basePrice: hotel.price,
    nights,
    adults,
    children,
    flightClass: tourConfig.class || 1,
    departureDate: checkInDate || '',
    country: hotel.country,
    mealPlan: filterMeal === 'ALL' ? '' : filterMeal,
    baseMealPlan: hotel.meal
  });
  const rows = [
    ['Страна и город', hotel => `${hotel.country}, ${hotel.city}`],
    ['Категория', hotel => `${hotel.stars} звёзд`],
    ['Рейтинг гостей', hotel => hotel.rating != null && getPublishedReviews(hotel.reviews).length ? `${hotel.rating} / 5` : 'Пока нет оценок'],
    ['Питание', hotel => hotel.meal],
    ['Пляж', hotel => hotel.beach],
    ['Праздничная/сезонная корректировка', hotel => `${formatMoney(priceFor(hotel).seasonalAdjustment + priceFor(hotel).holidayAdjustment)} ₸`],
    ['Скидка за горящую дату', hotel => `−${formatMoney(priceFor(hotel).lastMinuteDiscount)} ₸`],
    ['База демо-расчёта', hotel => `${formatMoney(priceFor(hotel).subtotal)} ₸`],
    ['Скидка за раннее планирование', hotel => `−${formatMoney(priceFor(hotel).earlyBirdDiscount)} ₸`],
    ['Итоговый демо-ориентир', hotel => `${formatMoney(priceFor(hotel).total)} ₸`],
    ['Ориентир на гостя за ночь', hotel => `${formatMoney(priceFor(hotel).total / Math.max(1, guestCount * nights))} ₸`]
  ];

  return (
    <section className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black">Сравнение отелей</h2>
          <p className="text-sm text-slate-500 mt-1">Выбрано {comparedHotels.length} из 3. Список привязан к активному демо-профилю в этом браузере.</p>
          <p className="text-xs text-slate-500">Расчёт для {guestCount} гостей и {nights} ночей показывает только демо-базу и встроенные скидки. Перелёт, наличие и тариф не подключены.</p>
        </div>
        {comparedHotels.length > 0 && <button onClick={clearCompare} className="rounded-xl border px-4 py-2 text-sm font-bold">Очистить сравнение</button>}
      </div>
      {comparedHotels.length < 2 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <p className="font-bold">Добавьте минимум два отеля для сравнения</p>
          <p className="mt-2 text-sm text-slate-500">Нажмите «Сравнить» на карточках в каталоге или в подборщике.</p>
          <button onClick={() => setActiveTab('catalog')} className="mt-5 rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white">Открыть каталог</button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr>
                <th scope="col" className="w-36 p-4 text-slate-500">Параметр</th>
                {comparedHotels.map(hotel => (
                  <th scope="col" key={hotel.id} className="min-w-48 p-4 align-top">
                    <button onClick={() => openHotel(hotel)} className="text-left font-black text-indigo-600 hover:underline">{hotel.name}</button>
                    <img src={hotel.image} alt={hotel.name} className="mt-3 h-32 w-full rounded-xl object-cover" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, value]) => (
                <tr key={label} className="border-t border-slate-100 dark:border-slate-800">
                  <th scope="row" className="p-4 font-semibold text-slate-500">{label}</th>
                  {comparedHotels.map(hotel => <td key={hotel.id} className="p-4 font-semibold">{value(hotel)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
