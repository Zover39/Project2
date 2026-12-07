import { useEffect, useState } from 'react';
import { BookmarkPlus, CalendarDays, Check, ChevronDown, Compass, Filter, MapPin, Search, Sparkles, Trash2 } from 'lucide-react';
import HotelListingCard from './HotelListingCard';
import GuestSelector from './GuestSelector';
import CountryFlightMap from './CountryFlightMap';
import { loadJSON, saveJSON } from '../../utils/travelExperience';
import { getCanonicalMealPlan } from '../../utils/mealPlans';

const QUICK_FILTERS = [
  ['beach', 'У моря'],
  ['pool', 'Бассейн'],
  ['breakfast', 'Завтрак'],
  ['wifi', 'Wi-Fi'],
  ['cleaning', 'Уборка'],
  ['transfer', 'Трансфер'],
  ['budget', 'До 1 млн ₸']
];

export default function CatalogWorkspace({ app }) {
  const {
    hotels, favorites, toggleFav, openHotel, compareIds, toggleCompare,
    isPriceAlertEnabled, togglePriceAlert, destinationQuery, setDestinationQuery,
    checkInDate, setCheckInDate, checkOutDate, setCheckOutDate, adults, children,
    updateGuestCounts, handleCatalogSearch, COUNTRIES, CITIES, locationAliases,
    search, setSearch, filterCountry, setFilterCountry, filterCity, setFilterCity,
    filterMeal, setFilterMeal, MEAL_TYPES, maxPrice, setMaxPrice, sortOrder, setSortOrder,
    resetFilters, quickFilters, setQuickFilters, appliedDestination, setAppliedDestination,
    filteredCatalog, recentlyViewedHotels, setActiveTab
  } = app;
  const savedSearchKey = `at_saved_searches_${app.currentUser?.id || 'guest'}`;
  const [savedSearches, setSavedSearches] = useState([]);
  useEffect(() => {
    const stored = loadJSON(savedSearchKey, []);
    setSavedSearches(Array.isArray(stored) ? stored : []);
  }, [savedSearchKey]);

  const heroPhoto = hotels.find(hotel => hotel.image)?.image || '';
  const countryOptions = COUNTRIES.slice(0, 7).map(country => ({
    name: country,
    hotel: hotels.find(item => item.country === country && item.image),
    count: hotels.filter(item => item.country === country && item.status !== 'archived').length
  }));
  const activeFilters = [
    filterCountry !== 'ALL',
    filterCity !== 'ALL',
    filterMeal !== 'ALL',
    maxPrice < 4000000,
    quickFilters.length > 0,
    Boolean(appliedDestination),
    Boolean(search.trim())
  ].filter(Boolean).length;

  const selectCountry = country => {
    setDestinationQuery(country);
    setAppliedDestination(country);
    setFilterCountry('ALL');
    setFilterCity('ALL');
  };

  const toggleQuickFilter = value => {
    setQuickFilters(current => current.includes(value)
      ? current.filter(item => item !== value)
      : [...current, value]);
  };

  const saveCurrentSearch = () => {
    const query = {
      destinationQuery,
      appliedDestination,
      search,
      filterCountry,
      filterCity,
      filterMeal,
      maxPrice,
      sortOrder,
      quickFilters,
      checkInDate,
      checkOutDate,
      adults,
      children
    };
    const signature = JSON.stringify(query);
    if (savedSearches.some(item => JSON.stringify(item.query) === signature)) {
      app.pushToast('Такая подборка уже сохранена');
      return;
    }
    const label = appliedDestination || destinationQuery || search || (filterCountry !== 'ALL' ? filterCountry : 'Все направления');
    const next = [{ id: `search-${Date.now()}`, label, query }, ...savedSearches].slice(0, 10);
    try {
      saveJSON(savedSearchKey, next);
      setSavedSearches(next);
      app.pushToast('Подборка сохранена в этом браузере');
    } catch (error) {
      console.error('[saved-searches] save failed', error);
      app.pushToast('Не удалось сохранить подборку');
    }
  };

  const applySavedSearch = savedSearch => {
    const query = savedSearch.query;
    setDestinationQuery(query.destinationQuery || '');
    setAppliedDestination(query.appliedDestination || '');
    setSearch(query.search || '');
    setFilterCountry(query.filterCountry || 'ALL');
    setFilterCity(query.filterCity || 'ALL');
    setFilterMeal(query.filterMeal || 'ALL');
    setMaxPrice(Number(query.maxPrice) || 4000000);
    setSortOrder(query.sortOrder || 'recommended');
    setQuickFilters(Array.isArray(query.quickFilters) ? query.quickFilters : []);
    setCheckInDate(query.checkInDate || '');
    setCheckOutDate(query.checkOutDate || '');
    updateGuestCounts(query.adults || 2, query.children || 0);
    app.pushToast(`Открыта подборка: ${savedSearch.label}`);
  };

  const removeSavedSearch = id => {
    const next = savedSearches.filter(item => item.id !== id);
    try {
      saveJSON(savedSearchKey, next);
      setSavedSearches(next);
    } catch (error) {
      console.error('[saved-searches] remove failed', error);
      app.pushToast('Не удалось удалить подборку');
    }
  };

  return (
    <div className="catalog-layout space-y-9 pb-8">
      <section className="catalog-hero relative isolate flex min-h-[420px] items-end overflow-hidden rounded-[2rem] bg-slate-900 text-white shadow-2xl sm:min-h-[470px] lg:min-h-[500px]">
        {heroPhoto && <img src={heroPhoto} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/55 to-slate-950/5" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-slate-950/15" />
        <div className="relative grid w-full items-end gap-8 p-6 pb-24 sm:p-10 sm:pb-28 lg:grid-cols-[1fr_auto] lg:px-14 lg:pb-32">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-[10px] font-black uppercase tracking-[0.17em] text-white/90 backdrop-blur-md">
              <Compass className="h-4 w-4 text-amber-300" />Новые места начинаются здесь
            </p>
            <h1 className="mt-5 max-w-3xl text-4xl font-black leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
              Отдых, который <span className="text-amber-200">тебе подходит</span>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-6 text-white/80 sm:text-base sm:leading-7">
              Выбери направление, а мы поможем сравнить отели, даты и детали путешествия.
            </p>
          </div>
          <div className="hidden min-w-40 rounded-2xl border border-white/20 bg-white/10 p-4 text-right backdrop-blur-md lg:block">
            <span className="block text-3xl font-black">{COUNTRIES.length}+</span>
            <span className="mt-1 block text-xs text-white/70">направлений для отдыха</span>
            <span className="mt-3 block border-t border-white/15 pt-3 text-xs font-bold text-amber-100">Вылет из Астаны · NQZ</span>
          </div>
        </div>
      </section>

      <section className="catalog-search-panel relative z-10 mx-auto -mt-[5.25rem] w-[calc(100%-1rem)] max-w-6xl rounded-[1.65rem] border border-white bg-white p-3 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:-mt-24 sm:w-[calc(100%-3rem)] sm:p-5 lg:-mt-[6.25rem] lg:p-6">
        <div className="mb-4 flex items-center justify-between gap-3 px-1">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.15em] text-indigo-700 dark:text-indigo-300">Планируем путешествие</p>
            <p className="mt-1 text-[11px] text-slate-500">Настрой поиск — и выбери свой отель</p>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200 sm:inline-flex">
            <Sparkles className="h-3.5 w-3.5" />Подбор под тебя
          </span>
        </div>

        <form onSubmit={handleCatalogSearch}>
          <div className="grid gap-2 md:grid-cols-[1.35fr_1fr_1fr]">
            <label className="catalog-search-field flex min-w-0 items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3.5 dark:bg-slate-950">
              <MapPin className="h-5 w-5 shrink-0 text-indigo-700 dark:text-indigo-300" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-black uppercase tracking-[0.13em] text-slate-500">Куда отправимся?</span>
                <input
                  list="hotel-destinations"
                  value={destinationQuery}
                  onChange={event => setDestinationQuery(event.target.value)}
                  placeholder="Страна, курорт или отель"
                  aria-label="Страна, курорт или отель"
                  className="mt-1 w-full truncate bg-transparent text-sm font-bold outline-none placeholder:font-normal placeholder:text-slate-400"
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

            <label className="catalog-search-field flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3.5 dark:bg-slate-950">
              <CalendarDays className="h-5 w-5 shrink-0 text-indigo-700 dark:text-indigo-300" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-black uppercase tracking-[0.13em] text-slate-500">Заезд</span>
                <input type="date" value={checkInDate} min={new Date().toLocaleDateString('sv-SE')} onChange={event => setCheckInDate(event.target.value)} aria-label="Дата заезда" className="mt-1 w-full bg-transparent text-sm font-bold outline-none" />
              </span>
            </label>

            <label className="catalog-search-field flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3.5 dark:bg-slate-950">
              <CalendarDays className="h-5 w-5 shrink-0 text-indigo-700 dark:text-indigo-300" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-black uppercase tracking-[0.13em] text-slate-500">Выезд</span>
                <input type="date" value={checkOutDate} min={checkInDate || new Date().toLocaleDateString('sv-SE')} onChange={event => setCheckOutDate(event.target.value)} aria-label="Дата выезда" className="mt-1 w-full bg-transparent text-sm font-bold outline-none" />
              </span>
            </label>
          </div>

          <div className="mt-3 flex flex-col gap-3 border-t border-slate-100 pt-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <GuestSelector adults={adults} children={children} onChange={updateGuestCounts} />
            <button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-indigo-700 px-6 py-3 text-sm font-black text-white shadow-lg shadow-indigo-950/15 transition hover:bg-indigo-800">
              <Search className="h-4 w-4" />Найти отдых
            </button>
          </div>
        </form>
        <p className="mt-3 px-1 text-[10px] text-slate-400">Демо-цена меняется по сезону, праздничным датам и сроку до поездки. Живые тарифы и наличие нужно подтвердить у поставщика.</p>
      </section>

      <section aria-labelledby="destinations-heading" className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-indigo-700 dark:text-indigo-300">Поймай настроение</p>
            <h2 id="destinations-heading" className="mt-1 text-xl font-black tracking-tight sm:text-2xl">Популярные направления</h2>
          </div>
          <span className="hidden text-xs text-slate-500 sm:block">Выбери страну одним касанием</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {countryOptions.slice(0, 6).map(({ name, hotel, count }) => (
            <button
              key={name}
              type="button"
              onClick={() => selectCountry(name)}
              className="destination-tile group relative isolate flex min-h-28 items-end overflow-hidden rounded-2xl border border-white bg-slate-800 p-3 text-left shadow-sm transition hover:-translate-y-1 hover:shadow-xl sm:min-h-32"
            >
              {hotel?.image && <img src={hotel.image} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-500 group-hover:scale-110" />}
              <span className="absolute inset-0 -z-10 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-black text-white">{name}</span>
                <span className="mt-0.5 block text-[10px] text-white/70">{count} вариантов</span>
              </span>
              {appliedDestination === name && <Check className="absolute right-2.5 top-2.5 h-4 w-4 text-amber-200" />}
            </button>
          ))}
        </div>
      </section>

      <section className="grid items-start gap-6 lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)]">
        <aside className="catalog-filter-panel rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-black"><Filter className="h-4 w-4 text-indigo-700 dark:text-indigo-300" />Фильтры</h2>
            {activeFilters > 0 && <span className="rounded-full bg-indigo-100 px-2 py-1 text-[10px] font-black text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">{activeFilters}</span>}
          </div>

          <div className="mt-4 space-y-4">
            <label className="block text-[10px] font-black uppercase tracking-wide text-slate-500">Поиск по отелю
              <span className="relative mt-1.5 block">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input type="search" placeholder="Название или город" value={search} onChange={event => setSearch(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm font-medium dark:border-slate-700 dark:bg-slate-950" />
              </span>
            </label>

            <label className="block text-[10px] font-black uppercase tracking-wide text-slate-500">Страна
              <select value={filterCountry} onChange={event => { setFilterCountry(event.target.value); setFilterCity('ALL'); }} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-sm font-medium dark:border-slate-700 dark:bg-slate-950">
                <option value="ALL">Все страны</option>
                {COUNTRIES.map(country => <option key={country} value={country}>{country}</option>)}
              </select>
            </label>

            <label className="block text-[10px] font-black uppercase tracking-wide text-slate-500">Курорт / город
              <select value={filterCity} onChange={event => setFilterCity(event.target.value)} disabled={filterCountry === 'ALL'} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-sm font-medium disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950">
                <option value="ALL">Все курорты</option>
                {filterCountry !== 'ALL' && (CITIES[filterCountry] || []).map(city => <option key={city} value={city}>{city}</option>)}
              </select>
            </label>

            <label className="block text-[10px] font-black uppercase tracking-wide text-slate-500">Питание
              <select value={getCanonicalMealPlan(filterMeal)} onChange={event => setFilterMeal(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-sm font-medium dark:border-slate-700 dark:bg-slate-950">
                <option value="ALL">Любой вариант</option>
                {MEAL_TYPES.map(meal => <option key={meal} value={meal}>{meal}</option>)}
              </select>
            </label>

            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wide text-slate-500">
                <span>Цена до</span><span className="text-xs font-black normal-case text-slate-900 dark:text-white">{app.formatMoney(maxPrice)} ₸</span>
              </div>
              <input aria-label="Максимальная цена" type="range" min="300000" max="4000000" step="50000" value={maxPrice} onChange={event => setMaxPrice(Number(event.target.value))} className="mt-3 w-full accent-indigo-700" />
              <div className="flex justify-between text-[10px] text-slate-400"><span>300 тыс.</span><span>4 млн</span></div>
            </div>

            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Что важно?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {QUICK_FILTERS.map(([value, label]) => {
                  const selected = quickFilters.includes(value);
                  return (
                    <button key={value} type="button" aria-pressed={selected} onClick={() => toggleQuickFilter(value)} className={`rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${selected ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'}`}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {activeFilters > 0 && (
              <button type="button" onClick={resetFilters} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600 transition hover:border-rose-200 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300">
                Сбросить фильтры
              </button>
            )}
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          <header className="flex flex-col gap-3 rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-indigo-700 dark:text-indigo-300">Коллекция для тебя</p>
              <h2 className="mt-1 text-xl font-black tracking-tight">Отели и курорты <span className="text-sm font-bold text-slate-400">({filteredCatalog.length})</span></h2>
              {appliedDestination && <p className="mt-1 text-xs text-slate-500">Подборка: {appliedDestination}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={saveCurrentSearch} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-300 dark:hover:bg-slate-800">
                <BookmarkPlus className="h-4 w-4" />Сохранить подборку
              </button>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
                Сортировка
                <select id="catalog-sort" value={sortOrder} onChange={event => setSortOrder(event.target.value)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                  <option value="recommended">Для вас</option>
                  <option value="price-asc">Сначала дешевле</option>
                  <option value="price-desc">Сначала дороже</option>
                </select>
              </label>
            </div>
          </header>

          {savedSearches.length > 0 && (
            <section aria-label="Сохранённые подборки" className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <span className="mr-1 text-[10px] font-black uppercase tracking-wide text-slate-500">Мои подборки</span>
              {savedSearches.map(savedSearch => (
                <div key={savedSearch.id} className="inline-flex max-w-full items-center overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                  <button type="button" onClick={() => applySavedSearch(savedSearch)} className="truncate px-3 py-2 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800">{savedSearch.label}</button>
                  <button type="button" onClick={() => removeSavedSearch(savedSearch.id)} aria-label={`Удалить подборку ${savedSearch.label}`} className="self-stretch border-l border-slate-200 px-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/30"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </section>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:gap-5">
            {filteredCatalog.map(hotel => (
              <HotelListingCard
                key={hotel.id}
                hotel={hotel}
                pricingDate={checkInDate}
                pricingNights={checkInDate && checkOutDate
                  ? Math.max(1, Math.round((new Date(`${checkOutDate}T00:00:00`) - new Date(`${checkInDate}T00:00:00`)) / 86400000))
                  : 7}
                pricingAdults={adults}
                pricingChildren={children}
                pricingMealPlan={filterMeal === 'ALL' ? '' : filterMeal}
                isFavorite={favorites.includes(hotel.id)}
                onToggleFavorite={toggleFav}
                onSelect={hotel => openHotel(hotel, {
                  departureDate: checkInDate,
                  checkOutDate: checkOutDate || undefined,
                  nights: checkInDate && checkOutDate
                    ? Math.max(1, Math.round((new Date(`${checkOutDate}T00:00:00`) - new Date(`${checkInDate}T00:00:00`)) / 86400000))
                    : undefined,
                  mealPlan: filterMeal === 'ALL' ? undefined : filterMeal
                })}
                isCompared={compareIds.includes(hotel.id)}
                onToggleCompare={toggleCompare}
                isWatching={isPriceAlertEnabled(hotel.id)}
                onToggleWatch={togglePriceAlert}
              />
            ))}
            {filteredCatalog.length === 0 && (
              <div className="col-span-full rounded-[1.5rem] border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
                <Search className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-4 text-lg font-black">Ничего не нашли — пока</p>
                <p className="mt-1 text-sm text-slate-500">Попробуйте другое направление или снимите часть фильтров.</p>
                <button type="button" onClick={resetFilters} className="mt-5 rounded-xl bg-indigo-700 px-5 py-2.5 text-sm font-bold text-white">Показать все варианты</button>
              </div>
            )}
          </div>
        </div>
      </section>

      <details className="rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-black">
          <span className="flex items-center gap-2"><MapPin className="h-4 w-4 text-indigo-700 dark:text-indigo-300" />Посмотреть карту направлений</span>
          <ChevronDown className="h-4 w-4 text-slate-400" />
        </summary>
        <div className="mt-4">
          <CountryFlightMap hotels={hotels} formatMoney={app.formatMoney} onSelectCountry={selectCountry} />
        </div>
      </details>

      {recentlyViewedHotels.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-indigo-700 dark:text-indigo-300">Продолжить выбор</p>
              <h2 className="mt-1 text-xl font-black">Вы недавно смотрели</h2>
            </div>
            <button type="button" onClick={() => setActiveTab('recent')} className="text-xs font-bold text-indigo-700 hover:underline dark:text-indigo-300">Вся история →</button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {recentlyViewedHotels.slice(0, 3).map(hotel => (
              <HotelListingCard key={hotel.id} hotel={hotel} isFavorite={favorites.includes(hotel.id)} onToggleFavorite={toggleFav} onSelect={openHotel} isWatching={isPriceAlertEnabled(hotel.id)} onToggleWatch={togglePriceAlert} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
