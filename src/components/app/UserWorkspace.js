import { useState } from 'react';
import {
  Bot, CalendarDays, Download, Filter, Heart, MapPin, Search, Sparkles, X, Zap
} from 'lucide-react';
import CatalogWorkspace from './CatalogWorkspace';
import AccountWorkspace from './AccountWorkspace';
import HotelListingCard from './HotelListingCard';
import GuestSelector from './GuestSelector';
import { HotelComparison, TourFinder } from './HotelTools';
import SharedTripBoards from './SharedTripBoards';
import CountryFlightMap from './CountryFlightMap';
import TripPlanner from './TripPlanner';
import SupportWorkspace from './SupportWorkspace';
import { buildBookingsCsv, buildFavoritesCsv } from '../../utils/csv';
import { getCanonicalMealPlan } from '../../utils/mealPlans';

function LegacyUserWorkspace({ app }) {
  const today = new Date();
  const todayValue = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const {
    activeTab, hotels, tinderIndex, setTinderIndex, formatMoney, toggleFav,
    pushToast, search, setSearch, filterCountry,
    setFilterCountry, filterCity, setFilterCity, filterMeal, setFilterMeal,
    favoritesOnly, setFavoritesOnly,
    maxPrice, setMaxPrice, sortOrder, setSortOrder, resetFilters,
    quickFilters, setQuickFilters,
    destinationQuery, setDestinationQuery, checkInDate, setCheckInDate,
    checkOutDate, setCheckOutDate, adults, children, updateGuestCounts,
    appliedDestination, setAppliedDestination, handleCatalogSearch,
    COUNTRIES, CITIES, locationAliases, MEAL_TYPES, filteredCatalog, favoriteHotels,
    favorites, openHotel, clearFavorites, clearRecentlyViewed,
    favoriteNotes, updateFavoriteNote, recentlyViewedHotels,
    compareIds, toggleCompare, togglePriceAlert, isPriceAlertEnabled
  } = app;

  const [aiQuery, setAiQuery] = useState('');
  const [aiBudget, setAiBudget] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResults, setAiResults] = useState([]);

  const runAiRecommend = async () => {
    if (!aiQuery.trim() && !aiBudget) {
      pushToast('Опишите пожелания к отдыху или укажите бюджет');
      return;
    }
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai-recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: aiQuery,
          maxBudget: Number(aiBudget) || 0,
          hotels,
          favoriteHotelIds: favorites,
          recentlyViewedHotelIds: recentlyViewedHotels.map(hotel => hotel.id)
        })
      });
      if (res.ok) {
        const data = await res.json();
        setAiResults(data.recommendations || []);
        pushToast(`Подобрано вариантов: ${(data.recommendations || []).length}`);
      } else {
        pushToast('Ошибка при подборе туров');
      }
    } catch {
      pushToast('Не удалось связаться с сервером подбора');
    } finally {
      setAiLoading(false);
    }
  };

  const downloadCsv = (content, fileName) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadFavorites = () => {
    const date = new Date().toISOString().slice(0, 10);
    downloadCsv(buildFavoritesCsv(favoriteHotels, favoriteNotes), `astana-travel-favorites-${date}.csv`);
  };

  const downloadBookings = (userBookings, fileName) => {
    downloadCsv(buildBookingsCsv(userBookings), fileName);
  };

  return (
    <>
            {/* 1. КАТАЛОГ И ФИЛЬТРЫ */}
            {activeTab === 'catalog' && (
              <div className="space-y-6 animate-in fade-in duration-500">
                <section className="motion-hero relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-indigo-950 via-indigo-800 to-indigo-700 p-5 text-white shadow-2xl sm:p-8 lg:p-10">
                  <div aria-hidden="true" className="absolute -right-20 -top-32 h-96 w-96 rounded-full border border-white/10" />
                  <div aria-hidden="true" className="absolute -right-8 -top-16 h-64 w-64 rounded-full border border-amber-200/15" />
                  <div aria-hidden="true" className="absolute bottom-[-12rem] right-[12%] h-80 w-80 rounded-full bg-amber-300/10 blur-3xl" />
                  <div className="relative max-w-5xl">
                    <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-emerald-100">
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />Curated escapes from Astana
                    </p>
                    <h2 className="max-w-3xl text-3xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">Найдите место, которое станет вашим</h2>
                    <p className="mb-7 mt-4 max-w-2xl text-sm leading-7 text-emerald-50/75 sm:text-base">Выберите направление, даты и гостей — мы соберём удобный подбор для идеального отдыха.</p>

                    <form onSubmit={handleCatalogSearch} className="rounded-[1.35rem] border border-white/20 bg-white/95 p-2.5 text-slate-900 shadow-2xl backdrop-blur-xl sm:p-3">
                      <div className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-[1.4fr_1fr_1fr] md:divide-x md:divide-y-0">
                        <label className="flex min-w-0 items-center gap-3 px-3 py-3">
                          <MapPin className="h-5 w-5 shrink-0 text-indigo-600" aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">Направление</span>
                            <input
                              list="hotel-destinations"
                              value={destinationQuery}
                              onChange={event => setDestinationQuery(event.target.value)}
                              placeholder="Страна, город или отель"
                              aria-label="Страна, город или отель"
                              className="mt-1 w-full bg-transparent text-sm font-bold outline-none placeholder:font-normal placeholder:text-slate-400"
                            />
                            <datalist id="hotel-destinations">
                              {[...new Set([
                                ...COUNTRIES,
                                ...Object.values(CITIES).flat(),
                                ...hotels.map(hotel => hotel.name),
                                ...Object.values(locationAliases?.countries || {}).flat(),
                                ...Object.values(locationAliases?.cities || {}).flat()
                              ])].map(destination => <option key={destination} value={destination} />)}
                            </datalist>
                          </span>
                        </label>
                        <label className="flex items-center gap-3 px-3 py-3">
                          <CalendarDays className="h-5 w-5 shrink-0 text-indigo-600" aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">Заезд</span>
                            <input
                              type="date"
                              value={checkInDate}
                              min={todayValue}
                              onChange={event => setCheckInDate(event.target.value)}
                              aria-label="Дата заезда"
                              className="mt-1 w-full bg-transparent text-sm font-bold outline-none"
                            />
                          </span>
                        </label>
                        <label className="flex items-center gap-3 px-3 py-3">
                          <CalendarDays className="h-5 w-5 shrink-0 text-indigo-600" aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">Выезд</span>
                            <input
                              type="date"
                              value={checkOutDate}
                              min={checkInDate || todayValue}
                              onChange={event => setCheckOutDate(event.target.value)}
                              aria-label="Дата выезда"
                              className="mt-1 w-full bg-transparent text-sm font-bold outline-none"
                            />
                          </span>
                        </label>
                      </div>
                      <div className="mt-2 flex flex-col gap-3 border-t border-slate-100 px-2 pt-3 sm:flex-row sm:items-center sm:justify-between">
                        <GuestSelector adults={adults} children={children} onChange={updateGuestCounts} />
                        <button type="submit" className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-black text-white shadow-lg transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2">
                          Найти отели
                        </button>
                      </div>
                    </form>

                    <p className="mt-4 flex items-center gap-2 text-[11px] leading-relaxed text-emerald-100/65">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
                      Демокаталог: цены, наличие, перелёты и тарифы не проверяются.
                    </p>
                  </div>
                </section>

                <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Популярные сценарии поиска">
                  {[
                    { icon: '🏖', title: 'У моря', text: 'Пляжные отели', action: () => setQuickFilters(current => [...new Set([...current, 'beach'])]) },
                    { icon: '👨‍👩‍👧', title: 'Семейный отдых', text: 'Бассейн и удобства', action: () => setQuickFilters(current => [...new Set([...current, 'pool', 'breakfast'])]) },
                    { icon: '✦', title: 'Премиум', text: 'Лучшие категории', action: () => { setSortOrder('recommended'); setMaxPrice(4000000); } },
                    { icon: '₸', title: 'До 1 млн', text: 'Недорогие варианты', action: () => { setMaxPrice(1000000); setQuickFilters(current => [...new Set([...current, 'budget'])]); } }
                  ].map(card => (
                    <button
                      key={card.title}
                      type="button"
                      onClick={card.action}
                      className="group rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-sm transition hover:-translate-y-1 hover:border-indigo-300 hover:shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-lg dark:bg-indigo-950/50">{card.icon}</span>
                      <span className="block text-sm font-black text-slate-900 dark:text-white">{card.title}</span>
                      <span className="mt-1 block text-xs text-slate-500">{card.text}</span>
                    </button>
                  ))}
                </section>

                <CountryFlightMap
                  hotels={hotels}
                  formatMoney={formatMoney}
                  onSelectCountry={country => {
                    setDestinationQuery(country);
                    setAppliedDestination(country);
                    setFilterCountry('ALL');
                    setFilterCity('ALL');
                  }}
                />

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <details>
                    <summary className="cursor-pointer list-none text-sm font-bold text-slate-700 dark:text-slate-200">
                      <span className="flex items-center justify-between">
                        <span className="flex items-center gap-2"><Filter className="h-4 w-4 text-indigo-500" /> Точные фильтры</span>
                        <span className="text-xs font-medium text-slate-500">Страна · курорт · питание · цена</span>
                      </span>
                    </summary>
                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                      <label className="text-xs font-bold text-slate-500">Поиск по отелю
                        <input type="search" placeholder="Название или город" value={search} onChange={event => setSearch(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                      </label>
                      <label className="text-xs font-bold text-slate-500">Страна
                        <select value={filterCountry} onChange={event => { setFilterCountry(event.target.value); setFilterCity('ALL'); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                          <option value="ALL">Все страны</option>
                          {COUNTRIES.map(country => <option key={country} value={country}>{country}</option>)}
                        </select>
                      </label>
                      <label className="text-xs font-bold text-slate-500">Курорт / город
                        <select value={filterCity} onChange={event => setFilterCity(event.target.value)} disabled={filterCountry === 'ALL'} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                          <option value="ALL">Все курорты</option>
                          {filterCountry !== 'ALL' && (CITIES[filterCountry] || []).map(city => <option key={city} value={city}>{city}</option>)}
                        </select>
                      </label>
                      <label className="text-xs font-bold text-slate-500">Тип питания
                        <select value={getCanonicalMealPlan(filterMeal)} onChange={event => setFilterMeal(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                          <option value="ALL">Любое питание</option>
                          {MEAL_TYPES.map(meal => <option key={meal} value={meal}>{meal}</option>)}
                        </select>
                      </label>
                      <label className="text-xs font-bold text-slate-500">Цена до: {formatMoney(maxPrice)} ₸
                        <input type="range" min="300000" max="4000000" step="50000" value={maxPrice} onChange={event => setMaxPrice(Number(event.target.value))} className="mt-3 w-full accent-indigo-600" />
                      </label>
                    </div>
                  </details>
                  <div className="mt-4 flex flex-wrap gap-2" aria-label="Быстрые фильтры">
                      {[
                        ['beach', 'У моря'],
                        ['pool', 'Бассейн'],
                        ['breakfast', 'Завтрак'],
                        ['wifi', 'Wi-Fi'],
                        ['cleaning', 'Уборка'],
                        ['transfer', 'Трансфер'],
                        ['budget', 'До 1 млн ₸']
                      ].map(([filter, label]) => {
                        const selected = quickFilters.includes(filter);
                        return (
                          <button
                            key={filter}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setQuickFilters(current => selected
                              ? current.filter(item => item !== filter)
                              : [...current, filter])}
                            className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                              selected
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                  </div>
                  {appliedDestination && (
                    <div className="flex flex-wrap items-center gap-2 px-1 text-sm" role="status">
                      <span className="text-slate-500">Направление:</span>
                      <span className="rounded-full bg-indigo-50 px-3 py-1 font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{appliedDestination}</span>
                      {checkInDate && <span className="text-slate-500">{new Date(`${checkInDate}T00:00:00`).toLocaleDateString('ru-RU')}{checkOutDate ? ` — ${new Date(`${checkOutDate}T00:00:00`).toLocaleDateString('ru-RU')}` : ''}</span>}
                      <span className="text-slate-500">{adults} взр. · {children} детей</span>
                      <button type="button" onClick={resetFilters} className="font-bold text-indigo-600 hover:underline">Сбросить</button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 px-2">
                  <h3 className="font-bold text-lg flex items-center gap-2"><Filter className="w-5 h-5 text-indigo-500"/> Найдено туров: {filteredCatalog.length}</h3>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <label className="sr-only" htmlFor="catalog-sort">Сортировка отелей</label>
                    <select
                      id="catalog-sort"
                      value={sortOrder}
                      onChange={event => setSortOrder(event.target.value)}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-semibold"
                    >
                      <option value="recommended">Сначала рекомендуемые</option>
                      <option value="price-asc">Сначала дешевле</option>
                      <option value="price-desc">Сначала дороже</option>
                    </select>
                    <button
                      type="button"
                      aria-pressed={favoritesOnly}
                      onClick={() => setFavoritesOnly(!favoritesOnly)}
                      className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold transition ${
                        favoritesOnly
                          ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Heart className={`h-4 w-4 ${favoritesOnly ? 'fill-current' : ''}`} />
                      Только избранное
                    </button>
                    <button
                      onClick={resetFilters}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                    >
                      Сбросить фильтры
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredCatalog.map(h => (
                    <HotelListingCard
                      key={h.id}
                      hotel={h}
                      pricingDate={checkInDate}
                      pricingNights={checkInDate && checkOutDate
                        ? Math.max(1, Math.round((new Date(`${checkOutDate}T00:00:00`) - new Date(`${checkInDate}T00:00:00`)) / 86400000))
                        : 7}
                      pricingAdults={adults}
                      pricingChildren={children}
                      pricingMealPlan={filterMeal === 'ALL' ? '' : filterMeal}
                      isFavorite={favorites.includes(h.id)}
                      onToggleFavorite={toggleFav}
                      onSelect={openHotel}
                      isCompared={compareIds.includes(h.id)}
                      onToggleCompare={toggleCompare}
                      isWatching={isPriceAlertEnabled(h.id)}
                      onToggleWatch={togglePriceAlert}
                    />
                  ))}
                  {filteredCatalog.length === 0 && (
                    <div className="col-span-full rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
                      <Search className="mx-auto mb-4 h-12 w-12 text-slate-300" />
                      <p className="text-lg font-bold">По вашему запросу ничего не найдено</p>
                      <p className="mt-1 text-slate-500">Попробуйте убрать часть фильтров или сбросить их.</p>
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700"
                      >
                        Сбросить фильтры
                      </button>
                    </div>
                  )}
                </div>
                {recentlyViewedHotels.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-lg">Недавно смотрели</h3>
                      <button onClick={() => app.setActiveTab('recent')} className="text-sm font-bold text-indigo-600">Все просмотры</button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                      {recentlyViewedHotels.slice(0, 3).map(hotel => (
                        <HotelListingCard key={hotel.id} hotel={hotel} isFavorite={favorites.includes(hotel.id)} onToggleFavorite={toggleFav} onSelect={openHotel} isWatching={isPriceAlertEnabled(hotel.id)} onToggleWatch={togglePriceAlert} />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {activeTab === 'trip-finder' && <TourFinder app={app} />}

            {activeTab === 'shared-trips' && <SharedTripBoards app={app} />}

            {activeTab === 'my-trips' && <TripPlanner app={app} />}

            {activeTab === 'support' && <SupportWorkspace app={app} />}

            {activeTab === 'compare' && <HotelComparison app={app} />}

            {activeTab === 'recent' && (
              <section className="space-y-5">
                <div>
                  <h2 className="text-2xl font-black">Недавно просмотренные</h2>
                  <p className="text-sm text-slate-500 mt-1">История текущего демо-профиля хранится в этом браузере.</p>
                </div>
                {recentlyViewedHotels.length > 0 && (
                  <button type="button" onClick={clearRecentlyViewed} className="text-sm font-bold text-rose-600 hover:underline">
                    Очистить историю
                  </button>
                )}
                {recentlyViewedHotels.length ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {recentlyViewedHotels.map(hotel => (
                      <HotelListingCard key={hotel.id} hotel={hotel} isFavorite={favorites.includes(hotel.id)} onToggleFavorite={toggleFav} onSelect={openHotel} isWatching={isPriceAlertEnabled(hotel.id)} onToggleWatch={togglePriceAlert} />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-3xl bg-white dark:bg-slate-900 p-10 text-center text-slate-500">Здесь появятся отели, которые вы открывали.</div>
                )}
              </section>
            )}

            {activeTab === 'favorites' && (
              <section className="space-y-6 animate-in fade-in">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-black flex items-center gap-2">
                      <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />
                      Избранное
                    </h2>
                    <p className="text-sm text-slate-500 mt-1">Сохранённые вами отели: {favoriteHotels.length}</p>
                  </div>
                  {favoriteHotels.length > 0 && (
                    <div className="flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={downloadFavorites}
                        className="inline-flex items-center gap-2 text-sm font-bold text-indigo-600 transition hover:text-indigo-700 dark:text-indigo-400"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        Скачать список
                      </button>
                      <button onClick={() => {
                        if (window.confirm('Очистить избранное текущего демо-профиля?')) clearFavorites();
                      }} className="text-sm font-bold text-rose-500 hover:text-rose-600 transition">
                        Очистить избранное
                      </button>
                    </div>
                  )}
                </div>
                {favoriteHotels.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 py-16 px-6 text-center">
                    <Heart className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                    <h3 className="font-bold text-lg">Пока ничего не добавлено</h3>
                    <p className="text-sm text-slate-500 mt-2">Нажмите на сердечко в карточке отеля, чтобы сохранить его здесь.</p>
                    <button onClick={() => app.setActiveTab('catalog')} className="mt-5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-5 py-2.5 rounded-xl transition">
                      Перейти в каталог
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {favoriteHotels.map(hotel => (
                      <div key={hotel.id}>
                        <HotelListingCard
                          hotel={hotel}
                          isFavorite
                          onToggleFavorite={toggleFav}
                          onSelect={openHotel}
                          isCompared={compareIds.includes(hotel.id)}
                          onToggleCompare={toggleCompare}
                          isWatching={isPriceAlertEnabled(hotel.id)}
                          onToggleWatch={togglePriceAlert}
                        />
                        <label className="mt-[-1.25rem] block">
                          <span className="sr-only">Заметка к отелю {hotel.name}</span>
                          <textarea
                            rows="2"
                            value={favoriteNotes[hotel.id] || ''}
                            onChange={event => updateFavoriteNote(hotel.id, event.target.value)}
                            onClick={event => event.stopPropagation()}
                            placeholder="Добавить личную заметку..."
                            className="w-full resize-y rounded-b-2xl border border-t-0 border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-900"
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 2. TINDER РЕЖИМ */}
            {activeTab === 'tinder' && hotels.length > 0 && (
              <div className="flex flex-col items-center justify-center py-10 animate-in slide-in-from-bottom-8">
                <div className="text-center mb-6">
                  <h2 className="text-2xl font-black text-rose-500 flex items-center justify-center gap-2"><Zap /> Быстрый подбор</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Смахните вправо, чтобы добавить в избранное.</p>
                </div>
                {tinderIndex < hotels.length ? (
                  <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-[2rem] shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
                    <div className="relative h-96">
                      <img src={hotels[tinderIndex].image} className="w-full h-full object-cover" alt="Hotel" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex flex-col justify-end p-6 text-white">
                        <h3 className="text-3xl font-black leading-tight mb-1">{hotels[tinderIndex].name}</h3>
                        <p className="text-sm opacity-90">{hotels[tinderIndex].country} • {'★'.repeat(hotels[tinderIndex].stars)}</p>
                        <p className="text-2xl font-bold mt-2 text-indigo-300">{formatMoney(hotels[tinderIndex].price)} ₸</p>
                      </div>
                    </div>
                    <div className="p-6 flex justify-center gap-8 bg-slate-50 dark:bg-slate-950">
                      <button onClick={() => setTinderIndex(i => i + 1)} className="w-16 h-16 rounded-full bg-white dark:bg-slate-800 shadow-lg text-slate-400 flex items-center justify-center hover:scale-110 hover:text-rose-500 transition border border-slate-200 dark:border-slate-700"><X className="w-8 h-8" /></button>
                      <button onClick={() => { toggleFav(hotels[tinderIndex]); setTinderIndex(i => i + 1); }} className="w-16 h-16 rounded-full bg-indigo-600 shadow-lg shadow-indigo-600/40 text-white flex items-center justify-center hover:scale-110 transition"><Heart className="w-8 h-8" /></button>
                    </div>
                  </div>
                ) : (
                  <div className="text-center font-bold text-slate-500">Вы просмотрели всю базу! Перейдите в Избранное.</div>
                )}
              </div>
            )}

            {/* 3. AI ASSISTANT */}
            {activeTab === 'ai' && (
              <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 rounded-3xl p-8 border border-slate-200 dark:border-slate-800 shadow-lg animate-in zoom-in-95 space-y-5">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 bg-purple-100 dark:bg-purple-900/30 rounded-2xl flex items-center justify-center"><Bot className="w-8 h-8 text-purple-600 dark:text-purple-400"/></div>
                  <div><h2 className="text-2xl font-black">Smart AI Ассистент</h2><p className="text-sm text-slate-500 dark:text-slate-400">Опишите пожелания: страна, море, бассейн, всё включено, люкс</p></div>
                </div>
                <textarea
                  rows="3"
                  value={aiQuery}
                  onChange={(e) => setAiQuery(e.target.value)}
                  placeholder="Например: Хочу на море с бассейном и всё включено, уровень 5 звёзд..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-sm focus:outline-none focus:border-purple-500 placeholder:text-slate-400"
                />
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5">Максимальный бюджет (₸, необязательно)</label>
                  <input
                    type="number"
                    min="0"
                    step="50000"
                    value={aiBudget}
                    onChange={(e) => setAiBudget(e.target.value)}
                    placeholder="Например: 1500000"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-purple-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={runAiRecommend}
                  className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white font-bold py-3 rounded-xl flex justify-center items-center gap-2 transition"
                >
                  <Sparkles className="w-5 h-5"/> {aiLoading ? 'Подбираем...' : 'Искать идеальный тур'}
                </button>
                {aiResults.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="text-sm font-black text-slate-700 dark:text-slate-200">Рекомендованные отели</h3>
                    {aiResults.map((rec) => {
                      const fullHotel = hotels.find((h) => h.id === rec.hotelId);
                      return (
                        <div key={rec.hotelId} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm">{rec.name}</span>
                              <span className="rounded-full bg-purple-100 dark:bg-purple-900/40 px-2 py-0.5 text-[11px] font-black text-purple-700 dark:text-purple-300">
                                {rec.score}% совпадение
                              </span>
                            </div>
                            <p className="text-xs text-slate-500">{rec.country}, {rec.city} · {formatMoney(rec.price)} ₸</p>
                            <p className="text-xs text-emerald-600 dark:text-emerald-400">{rec.reasons.join(' • ')}</p>
                          </div>
                          {fullHotel && (
                            <button
                              type="button"
                              onClick={() => openHotel(fullHotel)}
                              className="shrink-0 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white transition"
                            >
                              Открыть отель
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 4. КАБИНЕТ (ПРОФИЛЬ & ЛОЯЛЬНОСТЬ) */}
            {activeTab === 'profile' && (
              <AccountWorkspace app={{ ...app, downloadBookings }} />
            )}
    </>
  );
}

export default function UserWorkspace({ app }) {
  if (app.activeTab === 'catalog') {
    return <CatalogWorkspace app={app} />;
  }
  return <LegacyUserWorkspace app={app} />;
}
