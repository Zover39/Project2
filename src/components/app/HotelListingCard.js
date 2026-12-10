import { ArrowRight, Bell, Heart, MapPin, MessageCircle } from 'lucide-react';
import { getPublishedReviews } from '../../utils/reviews';
import { calculateSmartTourPrice } from '../../utils/pricing';
import { getDemoMealPlans, getDemoTourServices } from '../../utils/mealPlans';

export default function HotelListingCard({
  hotel, isFavorite, onToggleFavorite, onSelect,
  isCompared = false, onToggleCompare,
  isWatching = false, onToggleWatch,
  pricingDate = '', pricingNights = 7, pricingAdults = 1, pricingChildren = 0,
  pricingMealPlan = '', priceEstimate = null, pricingGuests
}) {
  const publishedReviews = getPublishedReviews(hotel.reviews);
  const estimate = priceEstimate || (pricingDate ? calculateSmartTourPrice({
    basePrice: hotel.price,
    nights: pricingNights,
    adults: pricingAdults,
    children: pricingChildren,
    departureDate: pricingDate,
    country: hotel.country,
    mealPlan: pricingMealPlan,
    baseMealPlan: hotel.meal
  }) : null);
  const displayPrice = estimate?.total ?? hotel.price;
  const demoMealPlans = hotel.demoMealPlans || getDemoMealPlans(hotel.country);
  const demoTourServices = hotel.demoTourServices || getDemoTourServices(hotel);
  const priceLabel = priceEstimate
    ? `Демо-ориентир · ${pricingNights} ночей · ${pricingGuests || pricingAdults + pricingChildren} гостей`
    : pricingDate
      ? `Демо-ориентир · ${pricingNights} ночей · ${pricingAdults + pricingChildren} гостей`
      : 'Демо-база · 7 ночей · 1 гость';
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Открыть тур: ${hotel.name}`}
      onClick={() => onSelect(hotel)}
      onKeyDown={event => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onSelect(hotel);
        }
      }}
      className="hotel-card-motion group relative flex cursor-pointer flex-col overflow-hidden rounded-[1.6rem] border border-slate-200/90 bg-white shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="relative h-56 overflow-hidden">
        <img src={hotel.image} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" alt={hotel.name} />
        <span className="absolute left-4 top-4 rounded-full border border-white/20 bg-slate-950/55 px-2.5 py-1.5 text-[10px] font-bold text-white backdrop-blur-md">
          {hotel.status === 'archived' ? 'Снят с публикации' : 'Фото отеля'}
        </span>
        {estimate?.lastMinuteDiscount > 0 && (
          <span className="absolute left-4 top-12 rounded-full bg-emerald-500 px-2.5 py-1.5 text-[10px] font-black text-white shadow">
            Горящий тур · −{Math.round(estimate.lastMinuteRate * 100)}%
          </span>
        )}
        <div className="absolute right-4 top-4 flex items-center gap-2">
          {onToggleWatch && (
            <button
              onClick={event => { event.stopPropagation(); onToggleWatch(hotel); }}
              aria-pressed={isWatching}
              aria-label={isWatching ? 'Отключить слежение за ценой' : 'Следить за снижением цены'}
              className={`rounded-lg p-2 shadow-sm backdrop-blur transition ${
                isWatching
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white/90 text-slate-500 hover:text-indigo-600 dark:bg-slate-900/90'
              }`}
            >
              <Bell className={`h-4 w-4 ${isWatching ? 'fill-white' : ''}`} />
            </button>
          )}
          {onToggleCompare && (
            <button
              onClick={event => { event.stopPropagation(); onToggleCompare(hotel); }}
              aria-pressed={isCompared}
              aria-label={isCompared ? 'Убрать из сравнения' : 'Добавить к сравнению'}
              className="rounded-lg bg-white/90 px-2.5 py-2 text-xs font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-100 dark:bg-slate-900/90 dark:text-indigo-300"
            >
              {isCompared ? '✓ Сравнение' : 'Сравнить'}
            </button>
          )}
          <button
            onClick={event => { event.stopPropagation(); onToggleFavorite(hotel); }}
            aria-label={isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}
            aria-pressed={isFavorite}
            className="favorite-motion rounded-xl bg-white/80 p-2 text-rose-500 shadow-sm backdrop-blur transition hover:scale-110 dark:bg-slate-900/80"
          >
            <Heart className={`h-5 w-5 ${isFavorite ? 'fill-rose-500 text-rose-500' : 'text-slate-400'}`} />
          </button>
        </div>
        <div className="absolute bottom-4 left-4 right-4 flex justify-between items-end">
          <span className="bg-black/60 backdrop-blur text-white text-xs font-bold px-2 py-1 rounded-lg flex items-center gap-1">
            <MessageCircle className="w-3 h-3 text-slate-200" />
            {hotel.rating != null && publishedReviews.length
              ? `${hotel.rating} (${publishedReviews.length} отз.)`
              : 'Нет оценок гостей'}
          </span>
          <span className="bg-indigo-600 text-white text-[10px] font-bold px-2 py-1 rounded-lg">
            Фото: {hotel.photos?.length || ((hotel.gallery?.length || 0) + 1)}
          </span>
        </div>
      </div>
      <div className="p-5 flex-grow flex flex-col justify-between space-y-3">
        <div>
          <div className="flex justify-between items-center text-xs font-bold text-indigo-600 dark:text-indigo-400 mb-1">
            <span>{hotel.country}, {hotel.city}</span>
            <span aria-label={`Категория отеля: ${hotel.stars} звёзд`}>{hotel.stars}★ отель</span>
          </div>
          <h3 className="font-bold text-lg leading-tight line-clamp-1">{hotel.name}</h3>
          {hotel.locationDescription && (
            <p className="mt-1 line-clamp-1 text-xs text-slate-500">{hotel.locationDescription}</p>
          )}
          <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
            <MapPin className="w-3 h-3" /> {hotel.beach} • {hotel.meal}
          </p>
          {demoMealPlans.length > 0 && (
            <div className="mt-2">
              <span className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Питание в демо-конструкторе</span>
              <div className="mt-1 flex flex-wrap gap-1">
                {demoMealPlans.slice(0, 2).map(plan => (
                  <span key={plan} className="rounded-full bg-indigo-50 px-2 py-1 text-[9px] font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">{plan}</span>
                ))}
              </div>
            </div>
          )}
          {hotel.amenities?.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {hotel.amenities.slice(0, 2).map(amenity => (
                <span key={amenity} className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {amenity}
                </span>
              ))}
            </div>
          )}
          {demoTourServices.length > 0 && (
            <p className="mt-2 line-clamp-1 text-[10px] text-slate-500">
              Возможные сервисы тура (демо): {demoTourServices.slice(0, 2).join(' · ')}
            </p>
          )}
        </div>
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
          <div>
            <span className="block text-[9px] font-black uppercase tracking-[0.12em] text-slate-400">{priceLabel}</span>
            <span className="text-xl font-black text-slate-900 dark:text-white">{displayPrice.toLocaleString('ru-RU')} ₸</span>
          </div>
          <button
            onClick={event => { event.stopPropagation(); onSelect(hotel); }}
            aria-label={`Выбрать тур: ${hotel.name}`}
            className="bg-indigo-50 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 p-3 rounded-xl hover:bg-indigo-600 hover:text-white transition"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
