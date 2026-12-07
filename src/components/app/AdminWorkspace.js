import { useState } from 'react';
import {
  ArrowUpRight, CheckCircle2, ClipboardList, DollarSign, Edit3, History, Hotel,
  Download, Eye, MessageSquare, Percent, Search, ShieldCheck, Star, Tag, Trash2, UserCheck, UserX, Users, XCircle
} from 'lucide-react';
import CountryFlightMap from './CountryFlightMap';
import AdminRecordDialog from './AdminRecordDialog';
import AdminSupportWorkspace from './AdminSupportWorkspace';
import { buildBookingsCsv } from '../../utils/csv';
import { BOOKING_STATUSES, getBookingStatusLabel } from '../../utils/booking';
import { getCanonicalMealPlan, mealPlansMatch } from '../../utils/mealPlans';

const formatDateTime = value => {
  if (!value) return 'Не указано';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('ru-RU');
};

const toDateKey = value => {
  const localized = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(String(value || ''));
  if (localized) return `${localized[3]}-${localized[2].padStart(2, '0')}-${localized[1].padStart(2, '0')}`;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const toDateTimestamp = value => {
  const key = toDateKey(value);
  return key ? new Date(`${key}T00:00:00`).getTime() : 0;
};

export default function AdminWorkspace({ app }) {
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingFilter, setBookingFilter] = useState('ALL');
  const [bookingFromDate, setBookingFromDate] = useState('');
  const [bookingToDate, setBookingToDate] = useState('');
  const [bookingMinPrice, setBookingMinPrice] = useState('');
  const [bookingMaxPrice, setBookingMaxPrice] = useState('');
  const [bookingSort, setBookingSort] = useState('newest');
  const [hotelSearch, setHotelSearch] = useState('');
  const [hotelCountryFilter, setHotelCountryFilter] = useState('ALL');
  const [hotelCityFilter, setHotelCityFilter] = useState('ALL');
  const [hotelStarsFilter, setHotelStarsFilter] = useState('ALL');
  const [hotelMealFilter, setHotelMealFilter] = useState('ALL');
  const [hotelSort, setHotelSort] = useState('recommended');
  const [hotelStatusFilter, setHotelStatusFilter] = useState('published');
  const [hotelAdminView, setHotelAdminView] = useState('list');
  const [showHotelFilters, setShowHotelFilters] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('ALL');
  const [userSort, setUserSort] = useState('newest');
  const [logSearch, setLogSearch] = useState('');
  const [reviewFilter, setReviewFilter] = useState('ALL');
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewRatingFilter, setReviewRatingFilter] = useState('ALL');
  const [reviewSort, setReviewSort] = useState('newest');
  const [selectedBookingId, setSelectedBookingId] = useState(null);
  const [selectedHotelId, setSelectedHotelId] = useState(null);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [selectedReviewId, setSelectedReviewId] = useState(null);
  const [editingUserName, setEditingUserName] = useState('');
  const [promoForm, setPromoForm] = useState({ code: '', label: '', discountPercent: 10, minTotal: '' });
  const [directoryCountry, setDirectoryCountry] = useState(app.COUNTRIES[0] || '');
  const [newCountryName, setNewCountryName] = useState('');
  const [newCountryAliases, setNewCountryAliases] = useState('');
  const [newCityName, setNewCityName] = useState('');
  const [newCityAliases, setNewCityAliases] = useState('');
  const {
    activeTab, touristUsers, bookings, formatMoney, bulkConfig, setBulkConfig, lastBulkPriceChange, undoBulkPrice,
    COUNTRIES, CITIES, destinationDirectory, addDestinationCountry, addDestinationCity,
    applyBulkPrice, hotelForm, setHotelForm, MEAL_TYPES,
    editingHotelId, handleSaveHotel, setEditingHotelId, hotels, handleEditHotel,
    setHotelArchived, pushToast, filteredLogs, logFilter, setLogFilter,
    toggleBlockUser, updateTouristUserName, allReviews, adminReplyText, setAdminReplyText,
    promotions, customPromos, createPromo, deletePromo,
    replyToReview, deleteReview, moderateReview, cancelBooking, restoreBooking, setBookingStatus, setActiveTab
  } = app;
  const activeBookings = bookings.filter(booking => ['pending_demo', 'confirmed_demo'].includes(booking.status));
  const cancelledBookings = bookings.filter(booking => booking.status === 'cancelled_demo').length;
  const demoRequestTotal = activeBookings.reduce((sum, booking) => sum + (Number(booking.price) || 0), 0);
  const affectedBulkHotels = hotels.filter(hotel => bulkConfig.country === 'ALL' || hotel.country === bulkConfig.country);
  const bulkPriceExample = affectedBulkHotels[0];
  const bulkPriceMultiplier = 1 + (Number(bulkConfig.percent) / 100);
  const hotelCounts = hotels.reduce((counts, hotel) => {
    counts[hotel.country] = (counts[hotel.country] || 0) + 1;
    return counts;
  }, {});
  const topCountries = Object.entries(hotelCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const matchingBookings = bookings.filter(booking => {
    const matchesStatus = bookingFilter === 'ALL'
      || (bookingFilter === 'ACTIVE' ? ['pending_demo', 'confirmed_demo'].includes(booking.status)
        : bookingFilter === 'CANCELLED' ? booking.status === 'cancelled_demo'
          : booking.status === bookingFilter);
    const query = bookingSearch.trim().toLowerCase();
    const matchesSearch = !query || [
      booking.id,
      booking.user?.name,
      booking.hotel?.name,
      booking.hotel?.city,
      booking.hotel?.country,
      ...(booking.travelers || []).map(traveler => traveler.name),
      ...(booking.shareInvites || []).map(invite => invite.phone)
    ].some(value => String(value || '').toLowerCase().includes(query));
    const dateKey = toDateKey(booking.createdAt || booking.date);
    const price = Number(booking.price) || 0;
    return matchesStatus && matchesSearch
      && (!bookingFromDate || dateKey >= bookingFromDate)
      && (!bookingToDate || dateKey <= bookingToDate)
      && (bookingMinPrice === '' || price >= Number(bookingMinPrice))
      && (bookingMaxPrice === '' || price <= Number(bookingMaxPrice));
  }).sort((first, second) => {
    if (bookingSort === 'price-asc') return Number(first.price) - Number(second.price);
    if (bookingSort === 'price-desc') return Number(second.price) - Number(first.price);
    const firstDate = toDateTimestamp(first.createdAt || first.date);
    const secondDate = toDateTimestamp(second.createdAt || second.date);
    return bookingSort === 'oldest' ? firstDate - secondDate : secondDate - firstDate;
  });
  const matchingHotels = hotels
    .filter(hotel => {
      const country = destinationDirectory.find(item => item.name === hotel.country);
      const city = country?.cities.find(item => item.name === hotel.city);
      const aliases = [...(country?.aliases || []), ...(city?.aliases || [])].join(' ');
      return `${hotel.name} ${hotel.city} ${hotel.country} ${hotel.meal} ${aliases}`.toLowerCase().includes(hotelSearch.trim().toLowerCase());
    })
    .filter(hotel => hotelStatusFilter === 'ALL'
      || (hotelStatusFilter === 'published' ? hotel.status !== 'archived' : hotel.status === 'archived'))
    .filter(hotel => hotelCountryFilter === 'ALL' || hotel.country === hotelCountryFilter)
    .filter(hotel => hotelCityFilter === 'ALL' || hotel.city === hotelCityFilter)
    .filter(hotel => hotelStarsFilter === 'ALL' || String(hotel.stars) === hotelStarsFilter)
    .filter(hotel => hotelMealFilter === 'ALL' || mealPlansMatch(hotel, hotelMealFilter))
    .sort((first, second) => hotelSort === 'price-asc'
      ? first.price - second.price
      : hotelSort === 'price-desc'
        ? second.price - first.price
        : 0);
  const hotelCountryOptions = Array.from(new Set([...COUNTRIES, ...hotels.map(hotel => hotel.country).filter(Boolean)]));
  const hotelCityOptions = hotelCountryFilter === 'ALL'
    ? Array.from(new Set(hotels.map(hotel => hotel.city).filter(Boolean)))
    : CITIES[hotelCountryFilter] || [];
  const activeHotelFilterCount = [
    hotelStatusFilter !== 'published',
    hotelCountryFilter !== 'ALL',
    hotelCityFilter !== 'ALL',
    hotelStarsFilter !== 'ALL',
    hotelMealFilter !== 'ALL',
    hotelSort !== 'recommended'
  ].filter(Boolean).length;
  const selectedDirectoryCountry = destinationDirectory.find(country => country.name === directoryCountry);
  const availableCountries = Array.from(new Set([
    ...COUNTRIES,
    ...hotels.map(hotel => hotel.country).filter(Boolean)
  ]));
  const matchingUsers = touristUsers
    .filter(user => `${user.name} ${user.phone} ${user.email || ''} ${user.status}`.toLowerCase().includes(userSearch.trim().toLowerCase()))
    .filter(user => userStatusFilter === 'ALL'
      || (userStatusFilter === 'BLOCKED' ? user.isBanned : !user.isBanned))
    .sort((first, second) => {
      if (userSort === 'name') return first.name.localeCompare(second.name, 'ru');
      const firstDate = new Date(first.createdAt || 0).getTime() || 0;
      const secondDate = new Date(second.createdAt || 0).getTime() || 0;
      return userSort === 'oldest' ? firstDate - secondDate : secondDate - firstDate;
    });
  const matchingReviews = allReviews.filter(review => {
    const query = reviewSearch.trim().toLowerCase();
    const matchesSearch = !query || `${review.author} ${review.hotelName} ${review.text} ${review.adminReply || ''}`.toLowerCase().includes(query);
    const matchesRating = reviewRatingFilter === 'ALL' || String(review.rating) === reviewRatingFilter;
    const matchesStatus = reviewFilter === 'PENDING' ? review.status === 'pending_review'
      : reviewFilter === 'REJECTED' ? review.status === 'rejected'
        : reviewFilter === 'UNANSWERED' ? review.status === 'published' && !review.adminReply
          : reviewFilter === 'ANSWERED' ? review.status === 'published' && Boolean(review.adminReply)
            : true;
    return matchesStatus && matchesSearch && matchesRating;
  }).sort((first, second) => {
    if (reviewSort === 'rating-high') return Number(second.rating) - Number(first.rating);
    if (reviewSort === 'rating-low') return Number(first.rating) - Number(second.rating);
    const dateDifference = toDateTimestamp(first.date) - toDateTimestamp(second.date);
    return reviewSort === 'oldest' ? dateDifference : -dateDifference;
  });
  const selectedBooking = bookings.find(booking => booking.id === selectedBookingId);
  const selectedHotel = hotels.find(hotel => hotel.id === selectedHotelId);
  const selectedUser = touristUsers.find(user => user.id === selectedUserId);
  const selectedReview = allReviews.find(review => `${review.hotelId}:${review.id}` === selectedReviewId);
  const matchingLogs = filteredLogs.filter(log => `${log.action} ${log.details} ${log.time}`.toLowerCase().includes(logSearch.trim().toLowerCase()));
  const handleAddCountry = event => {
    event.preventDefault();
    const country = addDestinationCountry(newCountryName, newCountryAliases);
    if (!country) return;
    setDirectoryCountry(country);
    setHotelForm(form => ({ ...form, country, city: CITIES[country]?.[0] || '' }));
    setNewCountryName('');
    setNewCountryAliases('');
  };
  const handleAddCity = event => {
    event.preventDefault();
    const city = addDestinationCity(directoryCountry, newCityName, newCityAliases);
    if (!city) return;
    setHotelForm(form => ({ ...form, country: directoryCountry, city }));
    setNewCityName('');
    setNewCityAliases('');
  };
  const exportBookings = () => {
    if (matchingBookings.length === 0) {
      pushToast('Нет заявок для выгрузки');
      return;
    }
    const blob = new Blob([buildBookingsCsv(matchingBookings)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `astana-travel-bookings-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    pushToast(`Выгружено заявок: ${matchingBookings.length}`);
  };

  return (
    <>
          <div className="space-y-6 animate-in fade-in">
            <nav aria-label="Разделы админки" className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              {[
                { id: 'admin-dash', label: 'Обзор', count: null },
                { id: 'admin-bookings', label: 'Заявки', count: bookings.length },
                { id: 'admin-hotels', label: 'Отели', count: hotels.length },
                { id: 'admin-crm', label: 'Клиенты', count: touristUsers.length },
                { id: 'admin-mod', label: 'Отзывы', count: allReviews.length },
                { id: 'admin-promos', label: 'Промокоды', count: Object.keys(promotions || {}).length },
                { id: 'admin-support', label: 'Поддержка', count: null }
              ].map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={activeTab === item.id ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                    activeTab === item.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                  {item.count !== null && <span className={`rounded-full px-2 py-0.5 text-[10px] ${activeTab === item.id ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-700'}`}>{item.count}</span>}
                </button>
              ))}
            </nav>
            {activeTab === 'admin-promos' && (
              <section className="space-y-5">
                <header>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-indigo-500">Маркетинг</p>
                  <h2 className="mt-1 text-3xl font-black">Промокоды и скидки</h2>
                  <p className="mt-1 text-sm text-slate-500">Новые коды применяются в демо-расчёте тура в этом браузере.</p>
                </header>
                <div className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
                  <form
                    onSubmit={event => {
                      event.preventDefault();
                      if (createPromo(promoForm)) setPromoForm({ code: '', label: '', discountPercent: 10, minTotal: '' });
                    }}
                    className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <h3 className="flex items-center gap-2 text-lg font-black"><Tag className="h-5 w-5 text-indigo-500" />Создать промокод</h3>
                    <label className="block text-xs font-bold text-slate-500">Код
                      <input value={promoForm.code} onChange={event => setPromoForm(form => ({ ...form, code: event.target.value.toUpperCase() }))} required minLength={3} maxLength={24} pattern="[A-Z0-9_-]+" placeholder="Например, ASTANA20" className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-bold uppercase dark:border-slate-700 dark:bg-slate-950" />
                    </label>
                    <label className="block text-xs font-bold text-slate-500">Название скидки
                      <input value={promoForm.label} onChange={event => setPromoForm(form => ({ ...form, label: event.target.value }))} required minLength={3} maxLength={100} placeholder="Скидка для новых клиентов" className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs font-bold text-slate-500">Скидка, %
                        <input type="number" min="1" max="50" step="1" value={promoForm.discountPercent} onChange={event => setPromoForm(form => ({ ...form, discountPercent: Number(event.target.value) }))} required className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                      </label>
                      <label className="text-xs font-bold text-slate-500">Минимальная сумма, ₸
                        <input type="number" min="0" max="1000000000" step="1000" value={promoForm.minTotal} onChange={event => setPromoForm(form => ({ ...form, minTotal: event.target.value }))} placeholder="Без минимума" className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                      </label>
                    </div>
                    <button type="submit" className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-indigo-700">
                      <Percent className="h-4 w-4" />Создать код
                    </button>
                    <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">Это демо-настройка браузера, не серверная скидка. Не используйте для реальных оплат.</p>
                  </form>

                  <div className="space-y-3">
                    {Object.values(promotions || {}).map(promo => {
                      const isCustom = Boolean(customPromos?.[promo.code]);
                      return (
                        <article key={promo.code} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="rounded-xl bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300"><Percent className="h-4 w-4" /></span>
                            <div className="min-w-0">
                              <p className="font-black">{promo.code} <span className="ml-1 text-emerald-600">−{promo.discountPercent}%</span></p>
                              <p className="mt-1 text-xs text-slate-500">{promo.label}</p>
                              {promo.minTotal > 0 && <p className="mt-1 text-[11px] text-slate-500">От {formatMoney(promo.minTotal)} ₸</p>}
                              <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">{isCustom ? 'Создан в этом браузере' : 'Встроенный демо-код'}</p>
                            </div>
                          </div>
                          {isCustom && (
                            <button type="button" onClick={() => deletePromo(promo.code)} aria-label={`Удалить промокод ${promo.code}`} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40">
                              <Trash2 className="h-4 w-4" />Удалить
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}
            {activeTab === 'admin-support' && <AdminSupportWorkspace app={app} />}
            {/* 1. DASHBOARD */}
            {activeTab === 'admin-dash' && (
              <>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-indigo-500">Центр управления</p>
                    <h2 className="mt-1 text-3xl font-black">Панель администратора</h2>
                    <p className="mt-1 text-sm text-slate-500">Сводка по локальным демо-данным и быстрый доступ к рабочим разделам.</p>
                  </div>
                  <button onClick={() => setActiveTab('admin-bookings')} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-indigo-700">
                    <ClipboardList className="h-4 w-4" /> Открыть заявки
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
                  {[
                    { label: 'Демо-заявки', value: bookings.length, note: `${activeBookings.length} требуют обработки`, icon: ClipboardList, color: 'text-indigo-500', action: 'admin-bookings' },
                    { label: 'Сумма активных демо-заявок', value: `${formatMoney(demoRequestTotal)} ₸`, note: 'Не выручка: оплаты нет', icon: DollarSign, color: 'text-emerald-500', action: 'admin-bookings' },
                    { label: 'Клиенты CRM', value: touristUsers.length, note: `${touristUsers.filter(user => user.isBanned).length} ограничено`, icon: Users, color: 'text-rose-500', action: 'admin-crm' },
                    { label: 'Отели в каталоге', value: hotels.length, note: `${allReviews.length} отзывов`, icon: Hotel, color: 'text-amber-500', action: 'admin-hotels' },
                    { label: 'Активная доля заявок', value: `${bookings.length ? Math.round((activeBookings.length / bookings.length) * 100) : 0}%`, note: `${bookings.length} заявок всего`, icon: ArrowUpRight, color: 'text-cyan-500', action: 'admin-bookings' }
                  ].map(card => (
                    <button key={card.label} onClick={() => setActiveTab(card.action)} className="admin-record-motion rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-start justify-between">
                        <card.icon className={`h-6 w-6 ${card.color}`} />
                        <ArrowUpRight className="h-4 w-4 text-slate-400" />
                      </div>
                      <p className="mt-4 text-xs font-semibold text-slate-500">{card.label}</p>
                      <p className="mt-1 break-words text-2xl font-black">{card.value}</p>
                      <p className="mt-1 text-xs text-slate-500">{card.note}</p>
                    </button>
                  ))}
                </div>

                <CountryFlightMap
                  hotels={hotels}
                  formatMoney={formatMoney}
                  onSelectCountry={country => {
                    setHotelSearch(country);
                    setActiveTab('admin-hotels');
                  }}
                />

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold">Последние заявки</h3>
                        <p className="text-xs text-slate-500">Статусы показывают демо-состояние, не подтверждение отеля.</p>
                      </div>
                      <button onClick={() => setActiveTab('admin-bookings')} className="text-xs font-bold text-indigo-600 hover:underline">Все заявки</button>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {bookings.slice(0, 5).map(booking => (
                        <div key={booking.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">{booking.hotel?.name || 'Отель не указан'}</p>
                            <p className="mt-0.5 text-xs text-slate-500">{booking.id} · {booking.user?.name || 'Клиент не указан'} · {booking.date}</p>
                          </div>
                          <div className="flex items-center justify-between gap-3 sm:justify-end">
                            <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${booking.status === 'cancelled_demo' || booking.status === 'rejected_demo' ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'}`}>
                              {getBookingStatusLabel(booking.status)}
                            </span>
                            <span className="text-sm font-black">{formatMoney(booking.price || 0)} ₸</span>
                          </div>
                        </div>
                      ))}
                      {bookings.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Заявок пока нет.</p>}
                    </div>
                  </section>

                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="font-bold">Каталог по странам</h3>
                    <p className="mt-1 text-xs text-slate-500">Количество отелей в локальном каталоге</p>
                    <div className="mt-5 space-y-4">
                      {topCountries.map(([country, count]) => (
                        <div key={country}>
                          <div className="mb-1 flex justify-between gap-3 text-xs">
                            <span className="font-semibold">{country}</span>
                            <span className="text-slate-500">{count} из {hotels.length}</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div className="h-full rounded-full bg-indigo-500" style={{ width: `${hotels.length ? (count / hotels.length) * 100 : 0}%` }} />
                          </div>
                        </div>
                      ))}
                      {topCountries.length === 0 && <p className="text-sm text-slate-500">В каталоге пока нет отелей.</p>}
                    </div>
                    <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                      <div><p className="text-xs text-slate-500">Активные заявки</p><p className="mt-1 text-xl font-black text-emerald-600">{activeBookings.length}</p></div>
                      <div><p className="text-xs text-slate-500">Отменённые</p><p className="mt-1 text-xl font-black text-slate-500">{cancelledBookings}</p></div>
                    </div>
                  </section>
                </div>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-4 flex items-center gap-2 font-bold"><DollarSign className="h-5 w-5 text-emerald-500" /> Массовое управление демо-ценами</h3>
                  <div className="flex flex-col items-end gap-4 rounded-xl bg-slate-50 p-4 dark:bg-slate-950 sm:flex-row">
                    <div className="w-full">
                      <label htmlFor="bulk-price-country" className="text-xs font-bold text-slate-500">Страна</label>
                      <select id="bulk-price-country" value={bulkConfig.country} onChange={e=>setBulkConfig({...bulkConfig, country: e.target.value})} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                        <option value="ALL">Весь каталог</option>
                        {availableCountries.map(country => <option key={country} value={country}>{country}</option>)}
                      </select>
                    </div>
                    <div className="w-full">
                      <label htmlFor="bulk-price-percent" className="text-xs font-bold text-slate-500">Изменение цены (%)</label>
                      <input id="bulk-price-percent" type="number" min="-90" max="500" value={bulkConfig.percent} onChange={e=>setBulkConfig({...bulkConfig, percent: Number(e.target.value)})} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
                    </div>
                    <button onClick={() => {
                      const target = bulkConfig.country === 'ALL' ? 'всему каталогу' : `стране «${bulkConfig.country}»`;
                      const example = bulkPriceExample
                        ? ` Пример: ${bulkPriceExample.name}, ${formatMoney(bulkPriceExample.price)} → ${formatMoney(Math.round(bulkPriceExample.price * bulkPriceMultiplier))} ₸.`
                        : '';
                      if (window.confirm(`Изменить цены на ${bulkConfig.percent}% для ${affectedBulkHotels.length} отелей (${target})?${example}`)) applyBulkPrice();
                    }} className="w-full whitespace-nowrap rounded-lg bg-slate-900 px-6 py-2.5 font-bold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 sm:w-auto">Применить к демо-каталогу</button>
                    <p className="w-full text-xs text-slate-500">
                      Будут изменены {affectedBulkHotels.length} отелей.
                      {bulkPriceExample ? ` Пример: ${formatMoney(bulkPriceExample.price)} → ${formatMoney(Math.round(bulkPriceExample.price * bulkPriceMultiplier))} ₸.` : ''}
                    </p>
                    {lastBulkPriceChange && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Вернуть прежние цены для ${lastBulkPriceChange.priceChanges.length} отелей?`)) undoBulkPrice();
                        }}
                        className="w-full rounded-lg border border-amber-300 px-4 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-200 dark:hover:bg-amber-950/40 sm:w-auto"
                      >
                        Отменить последнее массовое изменение
                      </button>
                    )}
                  </div>
                </section>
              </>
            )}

            {/* УПРАВЛЕНИЕ ЗАЯВКАМИ */}
            {activeTab === 'admin-bookings' && (
              <section className="space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-indigo-500">Операции</p>
                    <h2 className="mt-1 text-3xl font-black">Заявки и бронирования</h2>
                    <p className="mt-1 text-sm text-slate-500">Все записи локальные и демонстрационные — оплаты и связи с отелями нет.</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:items-end">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-white px-3 py-2 shadow-sm dark:bg-slate-900"><p className="text-lg font-black">{bookings.length}</p><p className="text-[10px] text-slate-500">Всего</p></div>
                      <div className="rounded-xl bg-white px-3 py-2 shadow-sm dark:bg-slate-900"><p className="text-lg font-black text-emerald-600">{activeBookings.length}</p><p className="text-[10px] text-slate-500">Активно</p></div>
                      <div className="rounded-xl bg-white px-3 py-2 shadow-sm dark:bg-slate-900"><p className="text-lg font-black text-slate-500">{cancelledBookings}</p><p className="text-[10px] text-slate-500">Отменено</p></div>
                    </div>
                    <button type="button" onClick={exportBookings} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
                      <Download className="h-4 w-4" /> Скачать CSV
                    </button>
                  </div>
                </div>
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <label className="relative flex-1">
                    <span className="sr-only">Поиск заявки</span>
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input value={bookingSearch} onChange={event => setBookingSearch(event.target.value)} placeholder="Номер, клиент, отель или город" className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                    </label>
                    <select aria-label="Фильтр заявок" value={bookingFilter} onChange={event => setBookingFilter(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-950">
                      <option value="ALL">Все заявки</option>
                      <option value="ACTIVE">Требуют действий</option>
                      <option value="pending_demo">Новые</option>
                      <option value="confirmed_demo">Подтверждённые · демо</option>
                      <option value="completed_demo">Завершённые · демо</option>
                      <option value="CANCELLED">Отменённые</option>
                      <option value="rejected_demo">Отклонённые · демо</option>
                    </select>
                    <select aria-label="Сортировка заявок" value={bookingSort} onChange={event => setBookingSort(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-950">
                      <option value="newest">Сначала новые</option>
                      <option value="oldest">Сначала старые</option>
                      <option value="price-desc">Сначала дороже</option>
                      <option value="price-asc">Сначала дешевле</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <label className="text-[10px] font-bold text-slate-500">С даты<input type="date" value={bookingFromDate} onChange={event => setBookingFromDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-950" /></label>
                    <label className="text-[10px] font-bold text-slate-500">По дату<input type="date" value={bookingToDate} onChange={event => setBookingToDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-950" /></label>
                    <label className="text-[10px] font-bold text-slate-500">Сумма от<input type="number" min="0" value={bookingMinPrice} onChange={event => setBookingMinPrice(event.target.value)} placeholder="₸" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-950" /></label>
                    <label className="text-[10px] font-bold text-slate-500">Сумма до<input type="number" min="0" value={bookingMaxPrice} onChange={event => setBookingMaxPrice(event.target.value)} placeholder="₸" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-950" /></label>
                    <button type="button" onClick={() => {
                      setBookingSearch('');
                      setBookingFilter('ALL');
                      setBookingFromDate('');
                      setBookingToDate('');
                      setBookingMinPrice('');
                      setBookingMaxPrice('');
                      setBookingSort('newest');
                    }} className="self-end rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Сбросить фильтры</button>
                  </div>
                  <p className="text-xs text-slate-500">Найдено заявок: {matchingBookings.length} из {bookings.length}</p>
                </div>
                <div className="space-y-3">
                  {matchingBookings.map(booking => {
                    const trip = booking.trip || {};
                    const isCancelled = booking.status === 'cancelled_demo';
                    const cancellationHistory = booking.cancellationHistory
                      || (booking.cancellation ? [booking.cancellation] : []);
                    const checkIn = trip.departureDate
                      ? new Date(`${trip.departureDate}T00:00:00`).toLocaleDateString('ru-RU')
                      : 'Даты не указаны';
                    const checkOut = trip.checkOutDate
                      ? new Date(`${trip.checkOutDate}T00:00:00`).toLocaleDateString('ru-RU')
                      : '';
                    return (
                      <article key={booking.id} className="admin-record-motion rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                          <div className="flex min-w-0 items-center gap-4">
                            <img src={booking.hotel?.image || ''} alt="" className="h-16 w-16 shrink-0 rounded-xl bg-slate-100 object-cover dark:bg-slate-800" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-black">{booking.id}</span>
                                <button type="button" onClick={() => setSelectedBookingId(booking.id)} className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300" aria-label={`Открыть заявку ${booking.id}`}>
                                  <Eye className="h-3 w-3" /> Карточка
                                </button>
                                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${isCancelled || booking.status === 'rejected_demo' ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'}`}>
                                    {getBookingStatusLabel(booking.status)}
                                </span>
                              </div>
                              <p className="mt-1 truncate text-sm font-semibold">{booking.hotel?.name || 'Отель не указан'} · {booking.hotel?.city || ''}</p>
                              <p className="mt-1 text-xs text-slate-500">{booking.user?.name || 'Клиент не указан'} · Создана {booking.date || '—'}</p>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs lg:min-w-[280px]">
                            <span className="text-slate-500">Поездка</span><span className="font-bold">{checkIn}{checkOut ? ` — ${checkOut}` : ''}</span>
                            <span className="text-slate-500">Гости / ночи</span><span className="font-bold">{trip.pax || 0} / {trip.nights || 0}</span>
                            <span className="text-slate-500">Демо-сумма</span><span className="font-black">{formatMoney(booking.price || 0)} ₸</span>
                          </div>
                          {isCancelled ? (
                            <button onClick={() => restoreBooking(booking.id)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40">
                              <CheckCircle2 className="h-4 w-4" /> Восстановить демо-заявку
                            </button>
                          ) : ['pending_demo', 'confirmed_demo'].includes(booking.status) ? (
                            <button onClick={() => {
                              if (window.confirm(`Отменить демо-заявку ${booking.id}?`)) {
                                cancelBooking(booking.id, { reason: 'Отменено администратором', cancelledBy: 'Администратор' });
                              }
                            }} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40">
                              <XCircle className="h-4 w-4" /> Отменить демо-заявку
                            </button>
                          ) : null}
                          {!isCancelled && (
                            <label className="sr-only" htmlFor={`booking-status-${booking.id}`}>Статус заявки {booking.id}</label>
                          )}
                          {!isCancelled && (
                            <select
                              id={`booking-status-${booking.id}`}
                              value={booking.status}
                              onChange={event => setBookingStatus(booking.id, event.target.value)}
                              aria-label={`Изменить статус заявки ${booking.id}`}
                              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
                            >
                              {BOOKING_STATUSES.filter(status => status.value !== 'cancelled_demo').map(status => (
                                <option key={status.value} value={status.value}>{status.label}</option>
                              ))}
                            </select>
                          )}
                        </div>
                        <details open={isCancelled} className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                          <summary className="cursor-pointer text-xs font-bold text-indigo-600 dark:text-indigo-400">Полная информация и история заявки</summary>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            {[
                              ['Клиент', booking.user?.name || 'Не указан'],
                              ...(booking.recipient?.forOther ? [['Получатель билета', `${booking.recipient.fullName} (${booking.recipient.phone})`]] : []),
                              ['Телефон', booking.user?.phone || 'Не указан'],
                              ['Email', booking.user?.email || 'Не указан'],
                              ['Отель', booking.hotel?.name || 'Отель не указан'],
                              ['Направление', [booking.hotel?.country, booking.hotel?.city].filter(Boolean).join(', ') || 'Не указано'],
                              ['Питание', booking.hotel?.meal || 'Не указано'],
                              ['Заезд', checkIn],
                              ['Выезд', checkOut || 'Не указан'],
                              ['Гости', `${trip.adults ?? trip.pax ?? 0} взрослых · ${trip.children ?? 0} детей · ${trip.pax ?? 0} всего`],
                              ['Ночей', trip.nights ?? 'Не указано'],
                              ['Тариф', trip.class === 1.5 ? 'Бизнес' : trip.class ? 'Эконом' : 'Не указан'],
                              ['Создана', booking.date || 'Не указана'],
                              ['Статус оплаты', 'Не оплачено · демо'],
                              ['Сумма заявки', `${formatMoney(booking.price || 0)} ₸`]
                            ].map(([label, value]) => (
                              <div key={label} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                                <p className="mt-1 break-words text-xs font-semibold">{value}</p>
                              </div>
                            ))}
                          </div>
                          {(booking.travelers?.length > 0 || booking.shareInvites?.length > 0) && (
                            <div className="mt-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                              <h4 className="text-xs font-bold">Участники поездки и приглашения</h4>
                              {booking.travelers?.length > 0 && (
                                <ul className="mt-2 space-y-1 text-xs">
                                  {booking.travelers.map(traveler => {
                                    const invite = (booking.shareInvites || []).find(item => item.travelerIds?.includes(traveler.id));
                                    return (
                                      <li key={traveler.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 p-2 dark:bg-slate-950">
                                        <span>{traveler.name} · {traveler.type === 'child' ? 'ребёнок' : 'взрослый'}{traveler.phone ? ` · ${traveler.phone}` : ''}</span>
                                        <span className="font-semibold">{invite ? ({ pending: 'Ожидает принятия', accepted: 'Принято', declined: 'Отклонено', revoked: 'Доступ отозван' }[invite.status] || invite.status) : 'Без приглашения'}</span>
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </div>
                          )}
                          <div className="mt-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                            <h4 className="text-xs font-bold">История статусов</h4>
                            <ol className="mt-2 space-y-2">
                              {(booking.statusHistory || []).map((entry, index) => (
                                <li key={`${booking.id}-status-${index}`} className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                                  <p className="font-bold">{getBookingStatusLabel(entry.status)}</p>
                                  <p className="mt-1 text-slate-500">{formatDateTime(entry.changedAt)} · {entry.changedBy || 'Система'}</p>
                                  {entry.note && <p className="mt-1 text-slate-600 dark:text-slate-400">{entry.note}</p>}
                                </li>
                              ))}
                            </ol>
                          </div>
                          <div className="mt-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                            <h4 className="text-xs font-bold">История отмены</h4>
                            {cancellationHistory.length > 0 ? (
                              <ol className="mt-2 space-y-2">
                                {cancellationHistory.map((cancellation, index) => (
                                  <li key={`${booking.id}-cancel-${index}`} className="rounded-lg bg-rose-50 p-3 text-xs dark:bg-rose-950/20">
                                    <p className="font-bold text-rose-700 dark:text-rose-300">
                                      {formatDateTime(cancellation.cancelledAt)} · {cancellation.cancelledBy || 'Пользователь'}
                                    </p>
                                    <p className="mt-1">Причина: {cancellation.reason || 'не указана'}</p>
                                    {cancellation.note && <p className="mt-1 text-slate-600 dark:text-slate-400">Комментарий: {cancellation.note}</p>}
                                  </li>
                                ))}
                              </ol>
                            ) : (
                              <p className="mt-2 text-xs text-slate-500">Заявка не отменялась.</p>
                            )}
                          </div>
                        </details>
                      </article>
                    );
                  })}
                  {matchingBookings.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">Заявки по выбранным условиям не найдены.</p>}
                </div>
              </section>
            )}

            {/* 2. УПРАВЛЕНИЕ КАТАЛОГОМ (CRUD) */}
            {activeTab === 'admin-hotels' && (
              <div className="space-y-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-indigo-500">Каталог</p>
                    <h2 className="mt-1 text-3xl font-black">Управление отелями</h2>
                    <p className="mt-1 text-sm text-slate-500">Создавайте отдельные карточки и управляйте каталогом через фильтры.</p>
                  </div>
                  <button type="button" onClick={() => {
                    if (!editingHotelId) {
                      setHotelForm({ name: '', price: 0, image: '', country: 'ОАЭ', city: 'Дубай', meal: 'Ультра всё включено (UAI)', beach: 'Песчаный', stars: 5, description: '', gallery: '' });
                    }
                    setHotelAdminView('create');
                  }} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700">
                    <Hotel className="h-4 w-4" /> {editingHotelId ? 'Продолжить редактирование' : 'Создать отель'}
                  </button>
                </div>
                <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
                  <button type="button" aria-current={hotelAdminView === 'list' ? 'page' : undefined} onClick={() => setHotelAdminView('list')} className={`border-b-2 px-4 py-3 text-sm font-bold ${hotelAdminView === 'list' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'}`}>Каталог <span className="ml-1 text-xs opacity-70">{hotels.length}</span></button>
                  <button type="button" aria-current={hotelAdminView === 'create' ? 'page' : undefined} onClick={() => setHotelAdminView('create')} className={`border-b-2 px-4 py-3 text-sm font-bold ${hotelAdminView === 'create' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'}`}>{editingHotelId ? 'Редактировать' : 'Создать'}</button>
                </div>
                <div className="rounded-3xl">
                  {hotelAdminView === 'create' && <div className="w-full rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-7">
                    <h3 className="font-bold mb-4 text-xl">{editingHotelId ? 'Редактировать отель' : 'Добавить новый отель'}</h3>
                    <form onSubmit={event => {
                      event.preventDefault();
                      if (handleSaveHotel()) setHotelAdminView('list');
                    }} className="space-y-4 text-sm">
                      <label htmlFor="hotel-name" className="block text-xs font-semibold text-slate-500">Название отеля</label>
                      <input id="hotel-name" type="text" maxLength="120" required placeholder="Введите название отеля" value={hotelForm.name} onChange={e=>setHotelForm({...hotelForm, name:e.target.value})} className="w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none focus:border-indigo-500 font-bold" />
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="hotel-price" className="block text-xs font-semibold text-slate-500">Базовая цена (₸)</label>
                          <input id="hotel-price" type="number" min="1" step="1" required placeholder="Введите цену" value={hotelForm.price} onChange={e=>setHotelForm({...hotelForm, price:e.target.value === '' ? '' : Number(e.target.value)})} className="mt-1 w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none focus:border-indigo-500" />
                        </div>
                        <div>
                          <label htmlFor="hotel-stars" className="block text-xs font-semibold text-slate-500">Количество звёзд</label>
                          <select id="hotel-stars" value={hotelForm.stars} onChange={e=>setHotelForm({...hotelForm, stars: Number(e.target.value)})} className="mt-1 w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none">
                            <option value="3">3 звезды</option>
                            <option value="4">4 звезды</option>
                            <option value="5">5 звёзд</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="hotel-country" className="block text-xs font-semibold text-slate-500">Страна</label>
                          <select id="hotel-country" required value={hotelForm.country} onChange={event => {
                            const country = event.target.value;
                            setHotelForm({ ...hotelForm, country, city: CITIES[country]?.[0] || '' });
                          }} className="mt-1 w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none">
                            <option value="">Выберите страну</option>
                            {COUNTRIES.map(country => <option key={country} value={country}>{country}</option>)}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="hotel-city" className="block text-xs font-semibold text-slate-500">Город</label>
                          <select id="hotel-city" required value={hotelForm.city} onChange={event => setHotelForm({ ...hotelForm, city: event.target.value })} className="mt-1 w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none">
                            <option value="">Выберите город</option>
                            {(CITIES[hotelForm.country] || []).map(city => <option key={city} value={city}>{city}</option>)}
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="hotel-meal" className="block text-xs font-semibold text-slate-500">Тип питания</label>
                          <select id="hotel-meal" value={hotelForm.meal} onChange={e=>setHotelForm({...hotelForm, meal: e.target.value})} className="mt-1 w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none">
                            {[...new Set([hotelForm.meal, ...MEAL_TYPES].filter(Boolean))].map(meal => <option key={meal} value={meal}>{meal}</option>)}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="hotel-beach" className="block text-xs font-semibold text-slate-500">Тип пляжа</label>
                          <input id="hotel-beach" type="text" placeholder="Например, песчаный" value={hotelForm.beach} onChange={e=>setHotelForm({...hotelForm, beach:e.target.value})} className="mt-1 w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none" />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="hotel-image" className="block text-xs font-semibold text-slate-500">Основное фото (URL или Base64)</label>
                        <input id="hotel-image" type="text" required placeholder="https://… или image Base64" value={hotelForm.image} onChange={e=>setHotelForm({...hotelForm, image:e.target.value})} className="mt-1 w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none" />
                        {hotelForm.image && (
                          <img src={hotelForm.image} alt="Предпросмотр основного фото отеля" className="mt-2 h-32 w-full rounded-xl object-cover" />
                        )}
                      </div>
                      <div>
                        <label htmlFor="hotel-gallery" className="block text-xs font-semibold text-slate-500">Дополнительные фото (по одному URL в строке)</label>
                        <textarea id="hotel-gallery" placeholder="Вставьте ссылки на фото, каждая с новой строки" rows="3" value={hotelForm.gallery} onChange={e=>setHotelForm({...hotelForm, gallery:e.target.value})} className="mt-1 w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none resize-y" />
                      </div>
                      <div>
                        <label htmlFor="hotel-description" className="block text-xs font-semibold text-slate-500">Описание отеля</label>
                        <textarea id="hotel-description" placeholder="Расскажите об отеле" rows="3" value={hotelForm.description} onChange={e=>setHotelForm({...hotelForm, description:e.target.value})} className="mt-1 w-full p-3 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl focus:outline-none resize-none"></textarea>
                      </div>

                      <div className="flex gap-2 pt-2">
                        <button type="submit" className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold p-3 rounded-xl transition shadow-md">
                          {editingHotelId ? 'Сохранить изменения' : 'Создать отель'}
                        </button>
                        {editingHotelId && (
                          <button type="button" onClick={() => {
                            setEditingHotelId(null);
                            setHotelForm({ name: '', price: 0, image: '', country: 'ОАЭ', city: 'Дубай', meal: 'Ультра всё включено (UAI)', beach: 'Песчаный', stars: 5, description: '', gallery: '' });
                            setHotelAdminView('list');
                          }} className="bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold p-3 rounded-xl transition hover:bg-slate-300 dark:hover:bg-slate-700">
                            Отменить редактирование
                          </button>
                        )}
                        <button type="button" onClick={() => setHotelAdminView('list')} className="rounded-xl border border-slate-200 px-4 font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">К каталогу</button>
                      </div>
                    </form>
                  </div>}
                  {hotelAdminView === 'list' && <div className="w-full">
                    <div className="mb-3 flex flex-col gap-2 sm:flex-row">
                      <label className="relative flex-1">
                      <span className="sr-only">Поиск отеля в каталоге</span>
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input value={hotelSearch} onChange={event => setHotelSearch(event.target.value)} placeholder="Найти отель, город или страну" className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                      </label>
                      <button type="button" onClick={() => setShowHotelFilters(true)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800">
                        Фильтры {activeHotelFilterCount > 0 && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] text-white">{activeHotelFilterCount}</span>}
                      </button>
                    </div>
                    <p className="mb-2 text-xs text-slate-500">Найдено {matchingHotels.length} из {hotels.length} отелей</p>
                    <div className="max-h-[650px] space-y-2 overflow-y-auto rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                    {matchingHotels.map(h => (
                      <div key={h.id} className="admin-record-motion flex justify-between items-center p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl hover:shadow-md transition-shadow">
                        <div className="flex items-center gap-4">
                          <img src={h.image || ''} className="w-16 h-16 rounded-lg object-cover" alt={h.name} />
                          <div>
                            <p className="font-bold text-base">{h.name} {'★'.repeat(h.stars)} {h.status === 'archived' && <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">Архив</span>}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{formatMoney(h.price)} ₸ • {h.country}, {h.city} • {h.meal}</p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setSelectedHotelId(h.id)} aria-label={`Открыть отель ${h.name}`} className="rounded-lg bg-slate-100 p-2 text-slate-600 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700" title="Открыть карточку">
                            <Eye className="h-5 w-5" />
                          </button>
                          <button type="button" onClick={() => {
                            handleEditHotel(h);
                            setHotelAdminView('create');
                          }} aria-label={`Редактировать отель ${h.name}`} className="text-indigo-500 p-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 rounded-lg transition" title="Редактировать">
                            <Edit3 className="w-5 h-5" />
                          </button>
                          <button type="button" onClick={() => {
                            const action = h.status === 'archived' ? 'вернуть в каталог' : 'переместить в архив';
                            if (window.confirm(`${action === 'вернуть в каталог' ? 'Опубликовать' : 'Архивировать'} отель «${h.name}»?`)) {
                              setHotelArchived(h.id, h.status !== 'archived');
                            }
                          }} aria-label={`${h.status === 'archived' ? 'Опубликовать' : 'Архивировать'} отель ${h.name}`} className={`${h.status === 'archived' ? 'text-emerald-600 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/30' : 'text-rose-500 bg-rose-50 hover:bg-rose-100 dark:bg-rose-900/30'} p-2 rounded-lg transition`} title={h.status === 'archived' ? 'Опубликовать' : 'Архивировать'}>
                            {h.status === 'archived' ? <CheckCircle2 className="w-5 h-5" /> : <Trash2 className="w-5 h-5" />}
                          </button>
                        </div>
                      </div>
                    ))}
                    {matchingHotels.length === 0 && <p className="p-8 text-center text-sm text-slate-500">Отели не найдены.</p>}
                    </div>
                  </div>}
                </div>
                <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                  <div className="mb-5">
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-indigo-500">Справочник</p>
                    <h3 className="mt-1 text-xl font-black">Страны, города и варианты написания</h3>
                    <p className="mt-1 text-sm text-slate-500">Отели выбираются по единому названию. Синонимы вроде «Дубаи» и «Dubai» привязываются к городу «Дубай», не создавая дублей.</p>
                  </div>
                  <div className="grid gap-6 lg:grid-cols-2">
                    <form onSubmit={handleAddCountry} className="space-y-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-950">
                      <h4 className="font-bold">Добавить страну или вариант написания</h4>
                      <label htmlFor="directory-country-name" className="block text-xs font-semibold text-slate-500">Название страны</label>
                      <input id="directory-country-name" required maxLength="80" value={newCountryName} onChange={event => setNewCountryName(event.target.value)} placeholder="Например, ОАЭ" className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
                      <label htmlFor="directory-country-aliases" className="block text-xs font-semibold text-slate-500">Синонимы через запятую (необязательно)</label>
                      <input id="directory-country-aliases" maxLength="240" value={newCountryAliases} onChange={event => setNewCountryAliases(event.target.value)} placeholder="UAE, Объединённые Арабские Эмираты" className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
                      <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700">Добавить страну / синоним</button>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {COUNTRIES.map(country => (
                          <span key={country} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-300">{country}</span>
                        ))}
                      </div>
                    </form>

                    <div className="space-y-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-950">
                      <h4 className="font-bold">Города выбранной страны</h4>
                      <label htmlFor="directory-city-country" className="block text-xs font-semibold text-slate-500">Страна</label>
                      <select id="directory-city-country" value={directoryCountry} onChange={event => setDirectoryCountry(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900">
                        {COUNTRIES.map(country => <option key={country} value={country}>{country}</option>)}
                      </select>
                      {selectedDirectoryCountry?.aliases?.length > 0 && (
                        <p className="text-xs text-slate-500">Варианты названия: {selectedDirectoryCountry.aliases.join(', ')}</p>
                      )}
                      <form onSubmit={handleAddCity} className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                        <label htmlFor="directory-city-name" className="block text-xs font-semibold text-slate-500">Город или его новое написание</label>
                        <input id="directory-city-name" required maxLength="80" value={newCityName} onChange={event => setNewCityName(event.target.value)} placeholder="Например, Дубай или Дубаи" className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
                        <label htmlFor="directory-city-aliases" className="block text-xs font-semibold text-slate-500">Дополнительные синонимы через запятую</label>
                        <input id="directory-city-aliases" maxLength="240" value={newCityAliases} onChange={event => setNewCityAliases(event.target.value)} placeholder="Dubai, Dubayy" className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
                        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700">Добавить город / синоним</button>
                      </form>
                      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                        {(selectedDirectoryCountry?.cities || []).map(city => (
                          <span key={city.name} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                            {city.name}{city.aliases.length ? ` · ${city.aliases.join(', ')}` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>
              {showHotelFilters && (
                <AdminRecordDialog title="Фильтры каталога" description="Настройте выдачу отелей. Результаты обновляются сразу." onClose={() => setShowHotelFilters(false)}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-xs font-bold text-slate-500">Публикация
                      <select value={hotelStatusFilter} onChange={event => setHotelStatusFilter(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                        <option value="published">Опубликованные</option>
                        <option value="archived">Архив</option>
                        <option value="ALL">Все статусы</option>
                      </select>
                    </label>
                    <label className="text-xs font-bold text-slate-500">Страна
                      <select value={hotelCountryFilter} onChange={event => {
                        setHotelCountryFilter(event.target.value);
                        setHotelCityFilter('ALL');
                      }} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                        <option value="ALL">Все страны</option>
                        {hotelCountryOptions.map(country => <option key={country} value={country}>{country}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-bold text-slate-500">Город
                      <select value={hotelCityFilter} onChange={event => setHotelCityFilter(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                        <option value="ALL">Все города</option>
                        {hotelCityOptions.map(city => <option key={city} value={city}>{city}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-bold text-slate-500">Категория
                      <select value={hotelStarsFilter} onChange={event => setHotelStarsFilter(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                        <option value="ALL">Любые звёзды</option>
                        {[3, 4, 5].map(stars => <option key={stars} value={String(stars)}>{stars} звезды</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-bold text-slate-500">Питание
                      <select value={getCanonicalMealPlan(hotelMealFilter)} onChange={event => setHotelMealFilter(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                        <option value="ALL">Любое питание</option>
                        {MEAL_TYPES.map(meal => <option key={meal} value={meal}>{meal}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-bold text-slate-500">Сортировка цены
                      <select value={hotelSort} onChange={event => setHotelSort(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                        <option value="recommended">Как в каталоге</option>
                        <option value="price-asc">Сначала дешевле</option>
                        <option value="price-desc">Сначала дороже</option>
                      </select>
                    </label>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <button type="button" onClick={() => {
                      setHotelSearch('');
                      setHotelStatusFilter('published');
                      setHotelCountryFilter('ALL');
                      setHotelCityFilter('ALL');
                      setHotelStarsFilter('ALL');
                      setHotelMealFilter('ALL');
                      setHotelSort('recommended');
                    }} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">Сбросить все фильтры</button>
                    <button type="button" onClick={() => setShowHotelFilters(false)} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white">Показать {matchingHotels.length} отелей</button>
                  </div>
                </AdminRecordDialog>
              )}
              </div>
            )}

            {/* 3. CRM И ЛОГИ */}
            {activeTab === 'admin-crm' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <h3 className="font-bold text-lg flex items-center gap-2"><UserCheck className="w-5 h-5 text-indigo-500"/> CRM и пользователи</h3>
                    <span className="text-xs text-slate-500">{touristUsers.length} клиентов · {touristUsers.filter(user => user.isBanned).length} ограничено</span>
                  </div>
                  <label className="relative mb-4 block">
                    <span className="sr-only">Поиск пользователя</span>
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input value={userSearch} onChange={event => setUserSearch(event.target.value)} placeholder="Имя, телефон, email или статус" className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                  </label>
                  <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <select aria-label="Статус аккаунта" value={userStatusFilter} onChange={event => setUserStatusFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white p-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-950">
                      <option value="ALL">Все аккаунты</option>
                      <option value="ACTIVE">Активные</option>
                      <option value="BLOCKED">Заблокированные</option>
                    </select>
                    <select aria-label="Сортировка пользователей" value={userSort} onChange={event => setUserSort(event.target.value)} className="rounded-lg border border-slate-200 bg-white p-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-950">
                      <option value="newest">Сначала новые</option>
                      <option value="oldest">Сначала старые</option>
                      <option value="name">По имени</option>
                    </select>
                    <button type="button" onClick={() => {
                      setUserSearch('');
                      setUserStatusFilter('ALL');
                      setUserSort('newest');
                    }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Сбросить</button>
                  </div>
                  <p className="mb-3 text-xs text-slate-500">Найдено: {matchingUsers.length} из {touristUsers.length}</p>
                  <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
                    {matchingUsers.map(u => {
                      const userBookings = bookings.filter(b => b.user?.id === u.id);
                      const activeUserBookings = userBookings.filter(booking => ['pending_demo', 'confirmed_demo'].includes(booking.status));
                      const activeDemoValue = activeUserBookings.reduce((sum, booking) => sum + (Number(booking.price) || 0), 0);
                      return (
                      <div key={u.id} className={`admin-record-motion p-4 border rounded-xl bg-slate-50 dark:bg-slate-950 ${u.isBanned ? 'border-rose-500 dark:border-rose-500/50' : 'border-slate-200 dark:border-slate-800'}`}>
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="font-bold text-sm flex items-center gap-2">{u.name} {u.isBanned && <span className="bg-rose-500 text-white text-[10px] px-2 py-0.5 rounded font-black uppercase">Banned</span>}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{u.phone}{u.email ? ` • ${u.email}` : ''} • Аккаунт: {u.isBanned ? 'ограничен' : 'активен'}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-black text-sm text-emerald-600">{formatMoney(activeDemoValue)} ₸</p>
                            <p className="text-[10px] text-slate-500">Сумма активных демо-заявок · {activeUserBookings.length} шт.</p>
                          </div>
                        </div>
                        {userBookings.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
                            {userBookings.map(b => (
                              <p key={b.id} className="text-xs text-slate-600 dark:text-slate-400 truncate">• {b.hotel?.name || b.hotelName || 'Отель'} ({b.date})</p>
                            ))}
                          </div>
                        )}
                        <div className="mt-4 flex justify-end">
                          <button type="button" onClick={() => {
                            setSelectedUserId(u.id);
                            setEditingUserName(u.name || '');
                          }} className="mr-2 inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-white dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                            <Eye className="h-3 w-3" /> Карточка
                          </button>
                          <button type="button" onClick={() => toggleBlockUser(u.id)} className={`text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1 ${u.isBanned ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                            {u.isBanned ? <CheckCircle2 className="w-3 h-3"/> : <UserX className="w-3 h-3"/>}
                            {u.isBanned ? 'Разблокировать' : 'Заблокировать'}
                          </button>
                        </div>
                      </div>
                    )})}
                    {matchingUsers.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Пользователи не найдены.</p>}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="font-bold text-lg flex items-center gap-2"><History className="w-5 h-5 text-purple-500"/> Журнал аудита</h3>
                    <select value={logFilter} onChange={e=>setLogFilter(e.target.value)} className="bg-slate-100 dark:bg-slate-800 border-0 rounded-lg text-xs p-2 font-bold outline-none">
                      <option value="ALL">Все события</option>
                      <option value="ПОКУПКА">Покупки</option>
                      <option value="МОДЕРАЦИЯ">Модерация</option>
                      <option value="СИСТЕМА">Система</option>
                    </select>
                  </div>
                  <label className="relative mb-3 block">
                    <span className="sr-only">Поиск по журналу</span>
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input value={logSearch} onChange={event => setLogSearch(event.target.value)} placeholder="Найти действие или детали" className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  </label>
                  <div className="space-y-2 max-h-[500px] overflow-y-auto pr-2">
                    {matchingLogs.map(l => (
                      <div key={l.id} className="p-3 border border-slate-200 dark:border-slate-800 rounded-xl text-xs bg-slate-50 dark:bg-slate-950 flex gap-3">
                        <div className={`w-2 h-full rounded-full flex-shrink-0 ${l.type === 'ПОКУПКА' ? 'bg-emerald-500' : l.type === 'МОДЕРАЦИЯ' ? 'bg-rose-500' : 'bg-indigo-500'}`}></div>
                        <div className="w-full">
                          <div className="flex justify-between font-bold text-slate-800 dark:text-slate-200 mb-1">
                            <span>{l.action}</span><span className="text-slate-400 font-normal">{l.time}</span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-400 leading-tight">{l.details}</p>
                        </div>
                      </div>
                    ))}
                    {matchingLogs.length === 0 && <p className="text-sm text-slate-500">Нет записей по этому фильтру.</p>}
                  </div>
                </div>
              </div>
            )}

            {/* 4. МОДЕРАЦИЯ ОТЗЫВОВ */}
            {activeTab === 'admin-mod' && (
              <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-bold text-lg flex items-center gap-2"><MessageSquare className="w-5 h-5 text-rose-500"/> Модерация отзывов</h3>
                    <p className="mt-1 text-xs text-slate-500">{allReviews.length} отзывов · {allReviews.filter(review => review.status === 'pending_review').length} на проверке · {allReviews.filter(review => review.status === 'published' && !review.adminReply).length} без ответа</p>
                  </div>
                  <select aria-label="Фильтр отзывов" value={reviewFilter} onChange={event => setReviewFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white p-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-950">
                    <option value="ALL">Все отзывы</option>
                    <option value="PENDING">Ожидают проверки</option>
                    <option value="UNANSWERED">Без ответа</option>
                    <option value="ANSWERED">С ответом</option>
                    <option value="REJECTED">Отклонённые</option>
                  </select>
                </div>
                <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
                  <label className="relative">
                    <span className="sr-only">Поиск отзывов</span>
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input value={reviewSearch} onChange={event => setReviewSearch(event.target.value)} placeholder="Автор, отель или текст отзыва" className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  </label>
                  <select aria-label="Фильтр по оценке" value={reviewRatingFilter} onChange={event => setReviewRatingFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                    <option value="ALL">Любая оценка</option>
                    {[5, 4, 3, 2, 1].map(rating => <option key={rating} value={String(rating)}>{rating} звёзд</option>)}
                  </select>
                  <select aria-label="Сортировка отзывов" value={reviewSort} onChange={event => setReviewSort(event.target.value)} className="rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                    <option value="newest">Сначала новые</option>
                    <option value="oldest">Сначала старые</option>
                    <option value="rating-high">Высокая оценка</option>
                    <option value="rating-low">Низкая оценка</option>
                  </select>
                  <button type="button" onClick={() => {
                    setReviewFilter('ALL');
                    setReviewSearch('');
                    setReviewRatingFilter('ALL');
                    setReviewSort('newest');
                  }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Сбросить</button>
                </div>
                <p className="mb-3 text-xs text-slate-500">Найдено отзывов: {matchingReviews.length} из {allReviews.length}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[600px] overflow-y-auto">
                  {matchingReviews.map(r => (
                    <div key={`${r.hotelId}:${r.id}`} className="admin-record-motion p-4 border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 rounded-2xl flex flex-col justify-between space-y-3">
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <div>
                            <span className="text-[10px] font-bold text-indigo-600 bg-indigo-100 px-2 py-0.5 rounded uppercase">{r.hotelName}</span>
                            <p className="font-bold text-sm mt-1">{r.author} <span className="text-slate-400 font-normal">({r.date})</span></p>
                            <span className={`mt-1 inline-block rounded px-2 py-0.5 text-[10px] font-bold ${r.status === 'pending_review' ? 'bg-amber-100 text-amber-800' : r.status === 'rejected' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                              {r.status === 'pending_review' ? 'Ожидает проверки' : r.status === 'rejected' ? 'Отклонён' : 'Опубликован'}
                            </span>
                          </div>
                          <span className="flex items-center text-xs font-bold text-amber-500"><Star className="w-3 h-3 fill-amber-500 mr-1"/>{r.rating}</span>
                        </div>
                        <button type="button" onClick={() => setSelectedReviewId(`${r.hotelId}:${r.id}`)} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline dark:text-indigo-400">
                          <Eye className="h-3 w-3" /> Открыть полную карточку
                        </button>
                        <p className="text-sm text-slate-700 dark:text-slate-300 italic">«{r.text}»</p>
                        {r.adminReply && (
                          <div className="mt-3 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                            <span className="font-bold text-indigo-600 flex items-center gap-1 mb-1"><ShieldCheck className="w-3 h-3"/> Официальный ответ</span>
                            <p>{r.adminReply}</p>
                          </div>
                        )}
                      </div>

                      {r.verifiedStay && <p className="text-xs font-bold text-emerald-700">Есть завершённая демо-заявка этого пользователя</p>}
                      {r.status === 'pending_review' && (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => moderateReview(r.hotelId, r.id, 'published')} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">Опубликовать</button>
                          <button type="button" onClick={() => moderateReview(r.hotelId, r.id, 'rejected')} className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white">Отклонить</button>
                        </div>
                      )}
                      {r.status === 'published' && !r.adminReply && (
                        <div className="flex gap-2">
                          <input type="text" placeholder="Официальный ответ..." value={adminReplyText[r.id] || ''} onChange={e=>setAdminReplyText({...adminReplyText, [r.id]: e.target.value})} className="w-full text-xs p-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 outline-none"/>
                          <button onClick={() => replyToReview(r.hotelId, r.id)} className="bg-indigo-600 text-white px-3 rounded-lg text-xs font-bold whitespace-nowrap">Ответить</button>
                        </div>
                      )}
                      <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                        <button type="button" onClick={() => {
                          if (window.confirm(`Удалить отзыв пользователя ${r.author}?`)) deleteReview(r.hotelId, r.id);
                        }} className="text-xs text-rose-500 font-bold flex items-center gap-1 hover:underline"><Trash2 className="w-3 h-3"/> Удалить отзыв</button>
                      </div>
                    </div>
                  ))}
                  {matchingReviews.length === 0 && <p className="col-span-full py-10 text-center text-sm text-slate-500">Отзывы по выбранному фильтру не найдены.</p>}
                </div>
              </div>
            )}
          </div>
          {selectedBooking && (() => {
            const trip = selectedBooking.trip || {};
            const bookingFields = [
              ['Клиент', selectedBooking.user?.name || 'Не указан'],
              ['Телефон', selectedBooking.user?.phone || 'Не указан'],
              ['Email', selectedBooking.user?.email || 'Не указан'],
              ['Отель', selectedBooking.hotel?.name || 'Не указан'],
              ['Направление', [selectedBooking.hotel?.country, selectedBooking.hotel?.city].filter(Boolean).join(', ') || 'Не указано'],
              ['Питание', selectedBooking.hotel?.meal || 'Не указано'],
              ['Заезд', trip.departureDate || 'Не указан'],
              ['Выезд', trip.checkOutDate || 'Не указан'],
              ['Гости', `${trip.adults ?? trip.pax ?? 0} взрослых · ${trip.children ?? 0} детей`],
              ['Ночей', trip.nights ?? 'Не указано'],
              ['Тариф', trip.class === 1.5 ? 'Бизнес' : trip.class ? 'Эконом' : 'Не указан'],
              ['Создана', selectedBooking.date || 'Не указана'],
              ['Сумма', `${formatMoney(selectedBooking.price || 0)} ₸`],
              ['Оплата', 'Не оплачено · демо']
            ];
            return (
              <AdminRecordDialog
                title={`Заявка ${selectedBooking.id}`}
                description={`${selectedBooking.hotel?.name || 'Отель'} · ${selectedBooking.date || 'Дата не указана'}`}
                onClose={() => setSelectedBookingId(null)}
              >
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-black text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{getBookingStatusLabel(selectedBooking.status)}</span>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
                      Статус
                      <select value={selectedBooking.status} onChange={event => setBookingStatus(selectedBooking.id, event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                        {BOOKING_STATUSES.filter(status => status.value !== 'cancelled_demo').map(status => <option key={status.value} value={status.value}>{status.label}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {bookingFields.map(([label, value]) => (
                      <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                        <p className="mt-1 break-words text-sm font-semibold">{value}</p>
                      </div>
                    ))}
                  </div>
                  {(selectedBooking.travelers?.length > 0 || selectedBooking.shareInvites?.length > 0) && (
                    <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                      <h3 className="font-bold">Путешественники и приглашения</h3>
                      <div className="mt-3 space-y-2">
                        {(selectedBooking.travelers || []).map(traveler => {
                          const invite = (selectedBooking.shareInvites || []).find(item => item.travelerIds?.includes(traveler.id));
                          return (
                            <div key={traveler.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                              <span>{traveler.name} · {traveler.type === 'child' ? 'ребёнок' : 'взрослый'}{traveler.phone ? ` · ${traveler.phone}` : ''}</span>
                              <span className="font-bold">{invite?.status || 'Без приглашения'}</span>
                            </div>
                          );
                        })}
                        {(selectedBooking.shareInvites || []).map(invite => (
                          <div key={invite.id} className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                            Приглашение на {invite.phone} · {invite.status}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                  {selectedBooking.cancellation && (
                    <section className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm dark:border-rose-900 dark:bg-rose-950/30">
                      <h3 className="font-bold text-rose-800 dark:text-rose-200">Отмена заявки</h3>
                      <p className="mt-1">Причина: {selectedBooking.cancellation.reason || 'не указана'}</p>
                      <p className="text-xs text-slate-500">{formatDateTime(selectedBooking.cancellation.cancelledAt)} · {selectedBooking.cancellation.cancelledBy || 'Пользователь'}</p>
                    </section>
                  )}
                  <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    {selectedBooking.status === 'cancelled_demo' ? (
                      <button type="button" onClick={() => restoreBooking(selectedBooking.id)} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white">Восстановить заявку</button>
                    ) : ['pending_demo', 'confirmed_demo'].includes(selectedBooking.status) ? (
                      <button type="button" onClick={() => cancelBooking(selectedBooking.id, { reason: 'Отменено администратором', cancelledBy: 'Администратор' })} className="rounded-xl border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300">Отменить заявку</button>
                    ) : null}
                    <button type="button" onClick={() => setSelectedBookingId(null)} className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white dark:bg-white dark:text-slate-900">Готово</button>
                  </div>
                </div>
              </AdminRecordDialog>
            );
          })()}
          {selectedHotel && (
            <AdminRecordDialog
              title={selectedHotel.name}
              description={`${selectedHotel.country}, ${selectedHotel.city} · ${selectedHotel.stars} звёзд`}
              onClose={() => setSelectedHotelId(null)}
            >
              <div className="space-y-5">
                <img src={selectedHotel.image || ''} alt={selectedHotel.name} className="h-56 w-full rounded-2xl bg-slate-100 object-cover dark:bg-slate-800" />
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    ['Цена за тур', `${formatMoney(selectedHotel.price || 0)} ₸`],
                    ['Статус', selectedHotel.status === 'archived' ? 'В архиве' : 'Опубликован'],
                    ['Питание', selectedHotel.meal || 'Не указано'],
                    ['Пляж', selectedHotel.beach || 'Не указан'],
                    ['Рейтинг', selectedHotel.rating ?? 'Нет оценки'],
                    ['Отзывов', (selectedHotel.reviews || []).length]
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className="mt-1 text-sm font-semibold">{value}</p>
                    </div>
                  ))}
                </div>
                {selectedHotel.description && <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">{selectedHotel.description}</p>}
                {(selectedHotel.photos?.length > 1 || selectedHotel.gallery?.length > 0) && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {(selectedHotel.photos?.slice(1).map(photo => photo.url) || selectedHotel.gallery || []).map((image, index) => (
                      <img key={`${image}-${index}`} src={image} alt={`${selectedHotel.name}, фото ${index + 2}`} className="h-28 w-full rounded-xl object-cover" />
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button type="button" onClick={() => {
                    handleEditHotel(selectedHotel);
                    setHotelAdminView('create');
                    setSelectedHotelId(null);
                  }} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white"><Edit3 className="h-4 w-4" />Редактировать</button>
                  <button type="button" onClick={() => setHotelArchived(selectedHotel.id, selectedHotel.status !== 'archived')} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold dark:border-slate-700">
                    {selectedHotel.status === 'archived' ? 'Опубликовать' : 'В архив'}
                  </button>
                </div>
              </div>
            </AdminRecordDialog>
          )}
          {selectedUser && (
            <AdminRecordDialog
              title={selectedUser.name}
              description={`Аккаунт создан: ${selectedUser.createdAt || 'дата не указана'}`}
              onClose={() => setSelectedUserId(null)}
            >
              <div className="space-y-5">
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    ['Телефон', selectedUser.phone || 'Не указан'],
                    ['Email', selectedUser.email || 'Не указан'],
                    ['Роль', selectedUser.role === 'admin' || selectedUser.status === 'Staff' ? 'Администратор' : 'Турист'],
                    ['Статус', selectedUser.isBanned ? 'Заблокирован' : 'Активен'],
                    ['Заявок всего', bookings.filter(booking => booking.user?.id === selectedUser.id).length],
                    ['Активных заявок', bookings.filter(booking => booking.user?.id === selectedUser.id && ['pending_demo', 'confirmed_demo'].includes(booking.status)).length]
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className="mt-1 break-words text-sm font-semibold">{value}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={async event => {
                  event.preventDefault();
                  if (await updateTouristUserName(selectedUser.id, editingUserName)) setSelectedUserId(null);
                }} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                  <label htmlFor="admin-user-name" className="text-xs font-bold text-slate-500">Изменить имя профиля</label>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input id="admin-user-name" value={editingUserName} onChange={event => setEditingUserName(event.target.value)} maxLength={100} minLength={2} required className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                    <button type="submit" className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white">Сохранить имя</button>
                  </div>
                </form>
                <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button type="button" onClick={() => toggleBlockUser(selectedUser.id)} className={`rounded-xl px-4 py-2.5 text-xs font-bold ${selectedUser.isBanned ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>
                    {selectedUser.isBanned ? 'Разблокировать аккаунт' : 'Заблокировать аккаунт'}
                  </button>
                </div>
              </div>
            </AdminRecordDialog>
          )}
          {selectedReview && (
            <AdminRecordDialog
              title={`Отзыв · ${selectedReview.hotelName}`}
              description={`${selectedReview.author} · ${selectedReview.date || 'Дата не указана'} · ${selectedReview.rating} из 5`}
              onClose={() => setSelectedReviewId(null)}
            >
              <div className="space-y-5">
                <div className="rounded-2xl bg-slate-50 p-5 dark:bg-slate-950">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-800">{selectedReview.rating} / 5</span>
                    <span className="text-xs font-bold text-slate-500">{selectedReview.status === 'pending_review' ? 'Ожидает проверки' : selectedReview.status === 'rejected' ? 'Отклонён' : 'Опубликован'}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">“{selectedReview.text}”</p>
                  {selectedReview.verifiedStay && <p className="mt-3 text-xs font-bold text-emerald-700">Подтверждена завершённая демо-поездка</p>}
                </div>
                {selectedReview.adminReply && (
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm dark:border-indigo-900 dark:bg-indigo-950/40">
                    <p className="mb-1 text-xs font-bold text-indigo-700 dark:text-indigo-300">Официальный ответ</p>
                    {selectedReview.adminReply}
                  </div>
                )}
                {selectedReview.status === 'pending_review' && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => moderateReview(selectedReview.hotelId, selectedReview.id, 'published')} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white">Опубликовать</button>
                    <button type="button" onClick={() => moderateReview(selectedReview.hotelId, selectedReview.id, 'rejected')} className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white">Отклонить</button>
                  </div>
                )}
                {selectedReview.status === 'published' && !selectedReview.adminReply && (
                  <form onSubmit={event => {
                    event.preventDefault();
                    replyToReview(selectedReview.hotelId, selectedReview.id);
                  }} className="space-y-2">
                    <label htmlFor="admin-review-reply" className="text-xs font-bold text-slate-500">Ответ от администрации</label>
                    <textarea id="admin-review-reply" rows={3} value={adminReplyText[selectedReview.id] || ''} onChange={event => setAdminReplyText({ ...adminReplyText, [selectedReview.id]: event.target.value })} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                    <button type="submit" className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white">Опубликовать ответ</button>
                  </form>
                )}
                <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button type="button" onClick={() => {
                    if (window.confirm(`Удалить отзыв пользователя ${selectedReview.author}?`)) {
                      deleteReview(selectedReview.hotelId, selectedReview.id);
                      setSelectedReviewId(null);
                    }
                  }} className="rounded-xl border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900 dark:text-rose-300">Удалить отзыв</button>
                </div>
              </div>
            </AdminRecordDialog>
          )}
    </>
  );
}
