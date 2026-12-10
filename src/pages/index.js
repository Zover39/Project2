import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import { MEAL_TYPES, generateHotels, INITIAL_USERS } from '../data/appData';
import { formatMoney } from '../utils/format';
import { calculateSmartTourPrice, PROMO_CODES } from '../utils/pricing';
import { getDemoMealPlans, getDemoTourServices, mealPlansMatch } from '../utils/mealPlans';
import { getPublishedReviews, getReviewAverage } from '../utils/reviews';
import {
  buildDefaultDestinationDirectory, canonicalizeHotelDestination, ensureDestinationDirectory,
  findDestinationCity, findDestinationCountry, normalizeDestinationKey
} from '../utils/destinations';
import UserWorkspace from '../components/app/UserWorkspace';
import AdminWorkspace from '../components/app/AdminWorkspace';
import HotelBookingModal from '../components/app/HotelBookingModal';
import Head from 'next/head';
import { Bell, CalendarDays, LifeBuoy, Moon, Plane, ShieldAlert, Users, Sun, User, CheckCircle2, Heart, Sparkles } from 'lucide-react';
import { TRAVEL_ALERTS_KEY, loadJSON, saveJSON } from '../utils/travelExperience';
import PromoBar from '../components/PromoBar';

const TAB_PATHS = {
  catalog: '/catalog',
  support: '/support',
  favorites: '/favorites',
  'trip-finder': '/trip-finder',
  'shared-trips': '/shared-trips',
  'my-trips': '/my-trips',
  compare: '/compare',
  recent: '/recent',
  tinder: '/tinder',
  ai: '/ai-assistant',
  profile: '/account',
  'admin-dash': '/admin/dashboard',
  'admin-bookings': '/admin/bookings',
  'admin-hotels': '/admin/hotels',
  'admin-crm': '/admin/customers',
  'admin-mod': '/admin/reviews',
  'admin-promos': '/admin/promos',
  'admin-support': '/admin/support'
};

const PATH_TABS = Object.fromEntries(
  Object.entries(TAB_PATHS).map(([tab, path]) => [path, tab])
);
const HOTEL_CATALOG_VERSION = 'curated-2026-01';
const DESTINATION_DIRECTORY_KEY = 'at_destination_directory';

const addNightsToDate = (date, nights) => {
  if (!date) return '';
  const result = new Date(`${date}T00:00:00`);
  result.setDate(result.getDate() + nights);
  return `${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, '0')}-${String(result.getDate()).padStart(2, '0')}`;
};

const EMPTY_PERSONAL_DATA = {
  favorites: [],
  favoriteNotes: {},
  recentlyViewedIds: [],
  compareIds: [],
  theme: 'light'
};
const personalDataKey = userId => `at_personal_data_${userId || 'guest'}`;

const readPersonalData = userId => {
  const raw = localStorage.getItem(personalDataKey(userId));
  return raw ? { ...EMPTY_PERSONAL_DATA, ...JSON.parse(raw) } : null;
};

const apiRequest = async (url, options = {}) => {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Сервер вернул некорректный ответ');
  }
  if (!response.ok) throw new Error(data.error || `Ошибка запроса (${response.status})`);
  return data;
};

const createTravelerDrafts = (adults, children, user, previous = []) =>
  Array.from({ length: adults + children }, (_, index) => {
    const existing = previous[index];
    const isPrimaryAdult = index === 0;
    return {
      id: existing?.id || `traveler-${Date.now()}-${index}`,
      type: index < adults ? 'adult' : 'child',
      name: existing?.name ?? (isPrimaryAdult ? user?.name || '' : ''),
      phone: existing?.phone ?? (isPrimaryAdult ? user?.phone || '' : '')
    };
  });

export default function AstanaTravelApp() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  // -- ОСНОВНОЙ СТЕЙТ --
  const [demoRole, setDemoRole] = useState('user');
  const [backendMode, setBackendMode] = useState('checking');
  const [backendUser, setBackendUser] = useState(null);
  const [backendAuthMethod, setBackendAuthMethod] = useState('email');
  const [adminViewMode, setAdminViewMode] = useState(true);
  const [backendPendingInvitations, setBackendPendingInvitations] = useState([]);
  const [backendError, setBackendError] = useState('');
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const preferencesRef = useRef(EMPTY_PERSONAL_DATA);
  const preferenceWriteRef = useRef(Promise.resolve());
  const preferenceTimerRef = useRef(null);
  const [activeTab, setActiveTab] = useState('catalog'); 
  const [theme, setTheme] = useState('light');

  // -- ДАННЫЕ --
  const [hotels, setHotels] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [favoriteNotes, setFavoriteNotes] = useState({});
  const [recentlyViewedIds, setRecentlyViewedIds] = useState([]);
  const [compareIds, setCompareIds] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [logs, setLogs] = useState([]);
  const [users, setUsers] = useState(INITIAL_USERS);
  const [customPromos, setCustomPromos] = useState({});
  const [currentUserId, setCurrentUserId] = useState(INITIAL_USERS[0].id);
  const touristUsers = users.filter(user => user.role === 'admin' ? false : user.status !== 'Staff');
  const [destinationDirectory, setDestinationDirectory] = useState(buildDefaultDestinationDirectory);
  const COUNTRIES = destinationDirectory.map(country => country.name);
  const CITIES = Object.fromEntries(destinationDirectory.map(country => [
    country.name,
    country.cities.map(city => city.name)
  ]));
  const demoCurrentUser = currentUserId
    ? users.find(user => user.id === currentUserId) || null
    : null;
  const currentUser = backendMode === 'backend' ? backendUser : backendMode === 'demo' ? demoCurrentUser : null;
  const role = backendMode === 'backend'
    ? (backendUser?.role === 'admin' && adminViewMode ? 'admin' : 'user')
    : demoRole;
  const promotions = { ...PROMO_CODES, ...customPromos };

  // -- ФИЛЬТРЫ КАТАЛОГА --
  const [search, setSearch] = useState('');
  const [filterCountry, setFilterCountry] = useState('ALL');
  const [filterCity, setFilterCity] = useState('ALL');
  const [filterMeal, setFilterMeal] = useState('ALL');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState(4000000);
  const [sortOrder, setSortOrder] = useState('recommended');
  const [quickFilters, setQuickFilters] = useState([]);
  const [destinationQuery, setDestinationQuery] = useState('');
  const [appliedDestination, setAppliedDestination] = useState('');
  const [checkInDate, setCheckInDate] = useState('');
  const [checkOutDate, setCheckOutDate] = useState('');
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [travelerDetails, setTravelerDetails] = useState([]);

  // -- СОСТОЯНИЯ UI --
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [activeHotel, setActiveHotel] = useState(null);
  const [createdBookingId, setCreatedBookingId] = useState('');
  const [modalTab, setModalTab] = useState('info'); // info | reviews
  const [tinderIndex, setTinderIndex] = useState(0);
  const [adminReplyText, setAdminReplyText] = useState({});
  const [logFilter, setLogFilter] = useState('ALL');

  // -- КОНСТРУКТОР ТУРА --
  const [tourConfig, setTourConfig] = useState({ class: 1, pax: 2, adults: 2, children: 0, nights: 7, datePrice: 0 });
  const [checkoutStep, setCheckoutStep] = useState(0);

  // -- АДМИНКА --
  const [bulkConfig, setBulkConfig] = useState({ country: 'ОАЭ', percent: 10 });
  const [lastBulkPriceChange, setLastBulkPriceChange] = useState(null);
  const [editingHotelId, setEditingHotelId] = useState(null);
  const [hotelForm, setHotelForm] = useState({ 
    name: '', price: 0, image: '', country: 'ОАЭ', city: 'Дубай', 
    meal: 'Ультра всё включено (UAI)', stars: 5, beach: 'Песчаный', description: '', gallery: ''
  });

  useEffect(() => {
    setMounted(true);
    const sHotels = localStorage.getItem('at_hotels_v2');
    const sFav = localStorage.getItem('at_favs');
    const sFavoriteNotes = localStorage.getItem('at_favorite_notes');
    const sRecent = localStorage.getItem('at_recent_hotels');
    const sCompare = localStorage.getItem('at_compare_hotels');
    const sBook = localStorage.getItem('at_books');
    const sLogs = localStorage.getItem('at_logs');
    const sUsers = localStorage.getItem('at_users');
    const sTheme = localStorage.getItem('at_theme');
    const savedPromos = loadJSON('at_custom_promos', {});
    const sDestinations = localStorage.getItem(DESTINATION_DIRECTORY_KEY);
    const sBulkPriceChange = localStorage.getItem('at_last_bulk_price_change');

    const savedHotels = sHotels ? JSON.parse(sHotels) : null;
    const seededHotels = generateHotels();
    const isCurrentCatalog = localStorage.getItem('at_hotels_catalog_version') === HOTEL_CATALOG_VERSION;
    const customHotels = savedHotels?.filter(hotel => hotel.id.startsWith('h-custom-')) || [];
    const savedHotelCatalog = savedHotels && isCurrentCatalog
      ? savedHotels
      : [...seededHotels, ...customHotels];
    const initialDirectory = ensureDestinationDirectory(
      sDestinations ? JSON.parse(sDestinations) : buildDefaultDestinationDirectory(),
      savedHotelCatalog
    );
    const initialHotels = savedHotelCatalog.map(hotel => canonicalizeHotelDestination(hotel, initialDirectory));
    const validHotelIds = new Set(initialHotels.map(hotel => hotel.id));
    setDestinationDirectory(initialDirectory);
    setHotels(initialHotels);
    localStorage.setItem('at_hotels_v2', JSON.stringify(initialHotels));
    localStorage.setItem('at_hotels_catalog_version', HOTEL_CATALOG_VERSION);
    localStorage.setItem(DESTINATION_DIRECTORY_KEY, JSON.stringify(initialDirectory));
    const loadedUsers = sUsers ? JSON.parse(sUsers) : INITIAL_USERS;
    setUsers(loadedUsers);
    const sCurrentUserId = localStorage.getItem('at_current_user_id');
    const touristList = loadedUsers.filter(user => user.status !== 'Staff');
    const availableTourists = touristList.filter(user => !user.isBanned);
    let activeProfileId = '';
    if (sCurrentUserId === null) {
      const defaultId = availableTourists[0]?.id || '';
      activeProfileId = defaultId;
      setCurrentUserId(defaultId);
      localStorage.setItem('at_current_user_id', defaultId);
    } else if (sCurrentUserId === '') {
      setCurrentUserId('');
    } else if (availableTourists.some(user => user.id === sCurrentUserId)) {
      activeProfileId = sCurrentUserId;
      setCurrentUserId(sCurrentUserId);
    } else {
      const fallbackId = availableTourists[0]?.id || '';
      activeProfileId = fallbackId;
      setCurrentUserId(fallbackId);
      localStorage.setItem('at_current_user_id', fallbackId);
    }
    const scopedData = readPersonalData(activeProfileId);
    const personalData = scopedData || {
      favorites: sFav ? JSON.parse(sFav) : [],
      favoriteNotes: sFavoriteNotes ? JSON.parse(sFavoriteNotes) : {},
      recentlyViewedIds: sRecent ? JSON.parse(sRecent) : [],
      compareIds: sCompare ? JSON.parse(sCompare) : []
    };
    const savedFavorites = personalData.favorites.filter(id => validHotelIds.has(id));
    const savedNotes = Object.fromEntries(Object.entries(personalData.favoriteNotes).filter(([id]) => validHotelIds.has(id)));
    const recent = personalData.recentlyViewedIds.filter(id => validHotelIds.has(id));
    const compared = personalData.compareIds.filter(id => validHotelIds.has(id)).slice(0, 3);
    const validPersonalData = {
      favorites: savedFavorites,
      favoriteNotes: savedNotes,
      recentlyViewedIds: recent,
      compareIds: compared
    };
    setFavorites(savedFavorites);
    setFavoriteNotes(savedNotes);
    setRecentlyViewedIds(recent);
    setCompareIds(compared);
    localStorage.setItem(personalDataKey(activeProfileId), JSON.stringify(validPersonalData));
    localStorage.setItem('at_favs', JSON.stringify(savedFavorites));
    localStorage.setItem('at_favorite_notes', JSON.stringify(savedNotes));
    localStorage.setItem('at_recent_hotels', JSON.stringify(recent));
    localStorage.setItem('at_compare_hotels', JSON.stringify(compared));
    if (sBook) {
      const bookingsWithCurrentHotels = JSON.parse(sBook).map(booking => {
        const status = booking.status || 'confirmed_demo';
        const history = booking.statusHistory || [{
          status: status === 'cancelled_demo' ? 'cancelled_demo' : status,
          changedAt: booking.createdAt || booking.date,
          changedBy: 'Система',
          note: 'История статусов восстановлена для ранее созданной демо-заявки.'
        }];
        return { ...booking, status, statusHistory: history };
      });
      setBookings(bookingsWithCurrentHotels);
      localStorage.setItem('at_books', JSON.stringify(bookingsWithCurrentHotels));
    }
    if (sLogs) setLogs(JSON.parse(sLogs));
    if (sBulkPriceChange) setLastBulkPriceChange(JSON.parse(sBulkPriceChange));
    if (sTheme) setTheme(sTheme);
    setCustomPromos(savedPromos && typeof savedPromos === 'object' && !Array.isArray(savedPromos) ? savedPromos : {});
  }, []);

  useEffect(() => () => {
    clearTimeout(toastTimerRef.current);
    clearTimeout(preferenceTimerRef.current);
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest('/api/auth/me', { cache: 'no-store' })
      .then(data => {
        if (!active) return;
        if (!['demo', 'backend', 'unavailable'].includes(data.mode)) {
          throw new Error('Сервер не сообщил режим работы');
        }
        setBackendMode(data.mode);
        setBackendAuthMethod(data.authMethod || 'email');
        setBackendUser(data.mode === 'backend' ? data.user : null);
        if (data.mode === 'unavailable') {
          setBackendError('Backend не настроен. Добавьте DATABASE_URL и выполните миграции базы данных.');
          setUsers([]);
          setCurrentUserId('');
        }
      })
      .catch(error => {
        if (!active) return;
        setBackendMode('unavailable');
        setBackendError(error.message);
        setBackendUser(null);
        setUsers([]);
        setCurrentUserId('');
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (backendMode !== 'backend') return;
    let active = true;
    setPreferencesLoaded(false);
    const userRequests = backendUser
      ? [
          apiRequest('/api/bookings'),
          backendUser.role === 'admin' ? apiRequest('/api/admin/users') : Promise.resolve({ users: [backendUser] }),
          backendUser.role === 'admin' ? apiRequest('/api/admin/audit') : Promise.resolve({ logs: [] }),
          apiRequest('/api/account/preferences'),
          backendUser.role === 'admin' ? apiRequest('/api/admin/catalog') : Promise.resolve({ batch: null })
        ]
      : [Promise.resolve({ bookings: [], pendingInvitations: [] }), Promise.resolve({ users: [] }), Promise.resolve({ logs: [] }), Promise.resolve({ preferences: EMPTY_PERSONAL_DATA }), Promise.resolve({ batch: null })];

    Promise.all([apiRequest('/api/catalog', { cache: 'no-store' }), ...userRequests])
      .then(([catalogData, bookingData, userData, auditData, preferenceData, priceBatchData]) => {
        if (!active) return;
        setHotels(catalogData.hotels);
        setDestinationDirectory(catalogData.destinationDirectory);
        setBookings(bookingData.bookings);
        setBackendPendingInvitations(bookingData.pendingInvitations);
        setUsers(userData.users);
        setLogs(auditData.logs);
        setFavorites(preferenceData.preferences.favorites);
        setFavoriteNotes(preferenceData.preferences.favoriteNotes);
        setRecentlyViewedIds(preferenceData.preferences.recentlyViewedIds);
        setCompareIds(preferenceData.preferences.compareIds);
        if (backendUser) setTheme(preferenceData.preferences.theme);
        preferencesRef.current = preferenceData.preferences;
        setLastBulkPriceChange(priceBatchData.batch);
        setPreferencesLoaded(true);
        setBackendError('');
      })
      .catch(error => {
        if (!active) return;
        setPreferencesLoaded(false);
        setBackendError(error.message);
      });
    return () => { active = false; };
  }, [backendMode, backendUser?.id, backendUser?.role]);

  useEffect(() => {
    if (backendMode !== 'backend' || !backendUser) return undefined;
    let active = true;
    apiRequest('/api/reviews', { cache: 'no-store' })
      .then(({ reviews }) => {
        if (!active) return;
        const reviewsByHotel = new Map();
        (reviews || []).forEach(review => {
          const hotelId = String(review.hotelId);
          if (!reviewsByHotel.has(hotelId)) reviewsByHotel.set(hotelId, []);
          reviewsByHotel.get(hotelId).push(review);
        });
        setHotels(current => {
          const updated = current.map(hotel => {
            const hotelReviews = reviewsByHotel.get(String(hotel.id)) || [];
            const published = hotelReviews.filter(review => review.status === 'published');
            const rating = published.length
              ? Number((published.reduce((sum, review) => sum + Number(review.rating || 0), 0) / published.length).toFixed(1))
              : null;
            return { ...hotel, reviews: hotelReviews, rating };
          });
          localStorage.setItem('at_hotels_v2', JSON.stringify(updated));
          return updated;
        });
        setActiveHotel(current => {
          if (!current) return current;
          const hotelReviews = reviewsByHotel.get(String(current.id)) || [];
          const published = hotelReviews.filter(review => review.status === 'published');
          const rating = published.length
            ? Number((published.reduce((sum, review) => sum + Number(review.rating || 0), 0) / published.length).toFixed(1))
            : null;
          return { ...current, reviews: hotelReviews, rating };
        });
      })
      .catch(error => {
        if (active) {
          setBackendError(error.message);
          pushToast(`Не удалось загрузить отзывы: ${error.message}`);
        }
      });
    return () => { active = false; };
  }, [backendMode, backendUser?.id]);

  useEffect(() => {
    if (backendMode === 'backend' && backendUser && preferencesLoaded && preferencesRef.current.theme !== theme) {
      savePersonalData('theme', theme);
    }
  }, [theme, backendMode, backendUser?.id, preferencesLoaded]);

  useEffect(() => {
    if (theme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    localStorage.setItem('at_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!mounted || backendMode === 'checking' || !router.isReady) return;

    const [routePath, routeQuery = ''] = router.asPath.split('?');
    const query = new URLSearchParams(routeQuery);
    const routeTab = PATH_TABS[routePath] || (backendUser?.role === 'admin' ? 'admin-dash' : 'catalog');
    const wantsAdmin = routeTab.startsWith('admin-');
    if (backendMode !== 'demo' && wantsAdmin && backendUser?.role !== 'admin') {
      setActiveTab('profile');
      setActiveHotel(null);
      setCheckoutStep(0);
      router.replace('/account');
      return;
    }
    const routeRole = wantsAdmin ? 'admin' : 'user';
    const hotelId = query.get('hotel');
    const routeHotel = hotelId ? hotels.find(hotel => hotel.id === hotelId) : null;
    const routeSection = query.get('section') === 'reviews' ? 'reviews' : 'info';
    const parsedStep = Number(query.get('step'));
    const routeStep = Number.isInteger(parsedStep) && parsedStep >= 0 && parsedStep <= 2 ? parsedStep : 0;

    setActiveTab(routeTab);
    if (backendMode === 'demo') setDemoRole(routeRole);
    setModalTab(routeSection);
    setCheckoutStep(routeHotel ? routeStep : 0);

    if (!hotelId) {
      setActiveHotel(null);
    } else if (hotels.length > 0) {
      setActiveHotel(routeHotel || null);
    }
  }, [router.asPath, router.isReady, mounted, hotels, backendMode, backendUser?.role]);

  // -- ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ --
  const pushToast = (msg) => {
    clearTimeout(toastTimerRef.current);
    setToast(msg);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  };

  const getPriceAlerts = () => {
    const userId = currentUser?.id || 'guest';
    return loadJSON(`${TRAVEL_ALERTS_KEY}_${userId}`, []);
  };

  const isPriceAlertEnabled = hotelId => getPriceAlerts().some(alert => alert.hotelId === hotelId);

  const togglePriceAlert = hotel => {
    if (!hotel) return;
    const userId = currentUser?.id || 'guest';
    const alertKey = `${TRAVEL_ALERTS_KEY}_${userId}`;
    const alerts = loadJSON(alertKey, []);
    const existing = alerts.find(alert => alert.hotelId === hotel.id);
    const next = existing
      ? alerts.filter(alert => alert.hotelId !== hotel.id)
      : [{
          id: `alert-${hotel.id}-${Date.now()}`,
          hotelId: hotel.id,
          hotelName: hotel.name,
          targetPrice: Math.round((Number(hotel.price) || 0) * 0.9),
          createdAt: new Date().toISOString()
        }, ...alerts];
    saveJSON(alertKey, next);
    pushToast(existing ? 'Слежение за ценой отключено' : `Отслеживаем цену отеля. Цель: ${formatMoney(Math.round(hotel.price * 0.9))} ₸`);
  };

  useEffect(() => {
    if (!mounted || !currentUser) return;
    const alertsKey = `${TRAVEL_ALERTS_KEY}_${currentUser.id}`;
    const alerts = loadJSON(alertsKey, []);
    const triggered = [];
    const nextAlerts = alerts.map(alert => {
      if (alert.triggeredAt) return alert;
      const hotel = hotels.find(item => item.id === alert.hotelId);
      const price = Number(hotel?.price) || 0;
      if (!price || price > Number(alert.targetPrice)) return alert;
      triggered.push({ ...alert, hotelName: hotel.name, price });
      return { ...alert, triggeredAt: new Date().toISOString(), lastPrice: price };
    });
    if (!triggered.length) return;
    try {
      saveJSON(alertsKey, nextAlerts);
    } catch (error) {
      console.error('[price-alerts] save failed', error);
      pushToast('Не удалось сохранить уведомление о снижении цены');
      return;
    }
    window.dispatchEvent(new Event('astana-price-alerts-updated'));
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        triggered.forEach(alert => new Notification('Цена на отель снизилась', {
          body: `${alert.hotelName}: ${formatMoney(alert.price)} ₸ (цель ${formatMoney(alert.targetPrice)} ₸)`,
          tag: alert.id
        }));
      } catch (error) {
        console.error('[price-alerts] browser notification failed', error);
        pushToast('Цена достигла цели, но браузер не показал уведомление');
      }
    }
  }, [mounted, hotels, currentUser?.id]);

  const writeRoute = ({ tab = activeTab, hotel = activeHotel, section = modalTab, step = checkoutStep } = {}) => {
    const pathname = TAB_PATHS[tab] || TAB_PATHS.catalog;
    const query = {};
    if (hotel?.id) query.hotel = hotel.id;
    if (hotel && section === 'reviews') query.section = 'reviews';
    if (hotel && step > 0) query.step = String(step);

    const currentPath = router.asPath.split('?')[0];
    router.push({ pathname, query }, undefined, { shallow: currentPath === pathname });
  };

  const refreshBackendBookings = async () => {
    const data = await apiRequest('/api/bookings');
    setBookings(data.bookings);
    setBackendPendingInvitations(data.pendingInvitations);
    return data;
  };

  const refreshBackendUsers = async (user = backendUser) => {
    if (user?.role === 'admin') {
      const data = await apiRequest('/api/admin/users');
      setUsers(data.users);
      return data.users;
    }
    if (user) setUsers([user]);
    else setUsers([]);
    return [];
  };

  const refreshBackendCatalog = async () => {
    const data = await apiRequest('/api/catalog', { cache: 'no-store' });
    setHotels(data.hotels);
    setDestinationDirectory(data.destinationDirectory);
    return data;
  };

  const refreshBackendPreferences = async (user = backendUser) => {
    if (!user) {
      preferencesRef.current = EMPTY_PERSONAL_DATA;
      setFavorites([]);
      setFavoriteNotes({});
      setRecentlyViewedIds([]);
      setCompareIds([]);
      return EMPTY_PERSONAL_DATA;
    }
    const data = await apiRequest('/api/account/preferences', { cache: 'no-store' });
    preferencesRef.current = data.preferences;
    setFavorites(data.preferences.favorites);
    setFavoriteNotes(data.preferences.favoriteNotes);
    setRecentlyViewedIds(data.preferences.recentlyViewedIds);
    setCompareIds(data.preferences.compareIds);
    return data.preferences;
  };

  const refreshBackendAudit = async () => {
    if (backendUser?.role !== 'admin') return;
    const data = await apiRequest('/api/admin/audit', { cache: 'no-store' });
    setLogs(data.logs);
  };

  const navigateToTab = (tab) => {
    if (tab.startsWith('admin-') && (backendMode !== 'demo' && backendUser?.role !== 'admin')) {
      pushToast('Для панели администратора нужен подтверждённый аккаунт администратора');
      return false;
    }
    setActiveTab(tab);
    if (backendMode === 'demo') setDemoRole(tab.startsWith('admin-') ? 'admin' : 'user');
    setActiveHotel(null);
    setCheckoutStep(0);
    setModalTab('info');
    writeRoute({ tab, hotel: null, section: 'info', step: 0 });
    return true;
  };

  const updateGuestCounts = (nextAdults, nextChildren) => {
    setAdults(nextAdults);
    setChildren(nextChildren);
    setTravelerDetails(previous => createTravelerDrafts(nextAdults, nextChildren, currentUser, previous));
    setTourConfig(config => ({
      ...config,
      adults: nextAdults,
      children: nextChildren,
      pax: nextAdults + nextChildren
    }));
  };

  const openHotel = (hotel, tripOptions = {}) => {
    const selectedAdults = tripOptions.adults ?? adults;
    const selectedChildren = tripOptions.children ?? children;
    const selectedNights = tripOptions.nights ?? tourConfig.nights;
    const selectedCheckIn = tripOptions.departureDate ?? checkInDate ?? '';
    const selectedCheckOut = tripOptions.checkOutDate ?? addNightsToDate(selectedCheckIn, selectedNights);
    setActiveHotel(hotel);
    setCreatedBookingId('');
    setTravelerDetails(previous => createTravelerDrafts(selectedAdults, selectedChildren, currentUser, previous));
    setModalTab('info');
    setCheckoutStep(0);
    setTourConfig(config => ({
      ...config,
      adults: selectedAdults,
      children: selectedChildren,
      pax: selectedAdults + selectedChildren,
      nights: selectedNights,
      departureDate: selectedCheckIn,
      checkOutDate: selectedCheckOut,
      datePrice: hotel.price,
      mealPlan: tripOptions.mealPlan || hotel.mealPlans?.[0] || hotel.meal,
      roomType: hotel.roomTypes?.[0] || 'Вариант размещения'
    }));
    const updatedRecent = [hotel.id, ...recentlyViewedIds.filter(id => id !== hotel.id)].slice(0, 8);
    setRecentlyViewedIds(updatedRecent);
    savePersonalData('recentlyViewedIds', updatedRecent);
    writeRoute({ hotel, section: 'info', step: 0 });
  };

  const closeHotel = () => {
    setActiveHotel(null);
    setCheckoutStep(0);
    setModalTab('info');
    writeRoute({ hotel: null, section: 'info', step: 0 });
  };

  const changeModalTab = (section) => {
    setModalTab(section);
    writeRoute({ section });
  };

  const changeCheckoutStep = (step) => {
    setCheckoutStep(step);
    writeRoute({ step });
  };

  const logAction = (action, details, type = 'СИСТЕМА', subjectUserId = '') => {
    if (backendMode === 'backend') return;
    const newLog = { id: Date.now(), time: new Date().toLocaleString('ru-RU'), action, details, type, subjectUserId };
    const newLogs = [newLog, ...logs];
    setLogs(newLogs);
    localStorage.setItem('at_logs', JSON.stringify(newLogs));
  };

  const syncHotels = (newH) => {
    if (backendMode === 'backend') {
      pushToast('Изменения каталога должны быть сохранены через серверную операцию');
      return;
    }
    setHotels(newH);
    localStorage.setItem('at_hotels_v2', JSON.stringify(newH));
  };
  const applyServerReviewChange = ({ hotelId, review, rating, removedReviewId }) => {
    const updateHotel = hotel => {
      if (String(hotel.id) !== String(hotelId)) return hotel;
      const currentReviews = hotel.reviews || [];
      const reviews = removedReviewId
        ? currentReviews.filter(item => item.id !== removedReviewId)
        : review
          ? [...currentReviews.filter(item => item.id !== review.id), review]
          : currentReviews;
      return { ...hotel, reviews, rating: rating || null };
    };
    setHotels(current => current.map(updateHotel));
    setActiveHotel(current => current && String(current.id) === String(hotelId) ? updateHotel(current) : current);
  };
  const syncUsers = (newU) => { setUsers(newU); localStorage.setItem('at_users', JSON.stringify(newU)); };
  const queueBackendPreferencesWrite = preferences => {
    preferenceWriteRef.current = preferenceWriteRef.current.catch(() => {}).then(() => apiRequest('/api/account/preferences', {
      method: 'PUT',
      body: JSON.stringify(preferences)
    })).then(({ preferences: savedPreferences }) => {
      if (preferencesRef.current !== preferences) return;
      preferencesRef.current = savedPreferences;
      setFavorites(savedPreferences.favorites);
      setFavoriteNotes(savedPreferences.favoriteNotes);
      setRecentlyViewedIds(savedPreferences.recentlyViewedIds);
      setCompareIds(savedPreferences.compareIds);
      if (savedPreferences.theme !== theme) setTheme(savedPreferences.theme);
    }).catch(error => {
      if (preferencesRef.current !== preferences) return;
      pushToast(error.message);
      refreshBackendPreferences().catch(refreshError => pushToast(refreshError.message));
    });
  };
  const savePersonalData = (field, value, userId = currentUserId) => {
    if (backendMode === 'backend') {
      if (!currentUser) {
        pushToast('Войдите в аккаунт, чтобы сохранять личные списки');
        return null;
      }
      const current = {
        ...preferencesRef.current
      };
      const updated = { ...current, [field]: value };
      preferencesRef.current = updated;
      if (field === 'favoriteNotes') {
        clearTimeout(preferenceTimerRef.current);
        preferenceTimerRef.current = window.setTimeout(
          () => queueBackendPreferencesWrite(preferencesRef.current),
          350
        );
      } else {
        queueBackendPreferencesWrite(updated);
      }
      return updated;
    }
    const data = readPersonalData(userId) || { ...EMPTY_PERSONAL_DATA };
    const updated = { ...data, [field]: value };
    localStorage.setItem(personalDataKey(userId), JSON.stringify(updated));
    const legacyKeys = {
      favorites: 'at_favs',
      favoriteNotes: 'at_favorite_notes',
      recentlyViewedIds: 'at_recent_hotels',
      compareIds: 'at_compare_hotels'
    };
    localStorage.setItem(legacyKeys[field], JSON.stringify(value));
    return updated;
  };
  const loadPersonalData = userId => {
    const data = readPersonalData(userId) || { ...EMPTY_PERSONAL_DATA };
    const validHotelIds = new Set(hotels.map(hotel => hotel.id));
    const next = {
      favorites: data.favorites.filter(id => validHotelIds.has(id)),
      favoriteNotes: Object.fromEntries(Object.entries(data.favoriteNotes).filter(([id]) => validHotelIds.has(id))),
      recentlyViewedIds: data.recentlyViewedIds.filter(id => validHotelIds.has(id)),
      compareIds: data.compareIds.filter(id => validHotelIds.has(id)).slice(0, 3)
    };
    setFavorites(next.favorites);
    setFavoriteNotes(next.favoriteNotes);
    setRecentlyViewedIds(next.recentlyViewedIds);
    setCompareIds(next.compareIds);
    localStorage.setItem(personalDataKey(userId), JSON.stringify(next));
  };
  const syncDestinationDirectory = directory => {
    if (backendMode === 'backend') {
      apiRequest('/api/admin/destinations', {
        method: 'PUT',
        body: JSON.stringify({ directory })
      }).then(data => setDestinationDirectory(data.destinationDirectory))
        .catch(error => pushToast(error.message));
      return;
    }
    setDestinationDirectory(directory);
    localStorage.setItem(DESTINATION_DIRECTORY_KEY, JSON.stringify(directory));
  };
  const parseDestinationAliases = value => String(value || '')
    .split(/[,\n;]/)
    .map(alias => alias.trim())
    .filter(Boolean);
  const mergeDestinationAliases = (existingAliases, candidates, canonicalName, findOwner) => {
    const aliases = [...(existingAliases || [])];
    const knownKeys = new Set([canonicalName, ...aliases].map(normalizeDestinationKey));
    for (const candidate of candidates) {
      const key = normalizeDestinationKey(candidate);
      if (!key || knownKeys.has(key)) continue;
      const owner = findOwner(candidate);
      if (owner && owner.name !== canonicalName) {
        return { aliases, conflict: owner };
      }
      aliases.push(candidate);
      knownKeys.add(key);
    }
    return { aliases, conflict: null };
  };
  const addDestinationCountry = (value, aliasesText = '') => {
    const name = String(value || '').trim();
    if (!name) {
      pushToast('Введите название страны');
      return '';
    }
    const aliases = parseDestinationAliases(aliasesText);
    const existing = findDestinationCountry(destinationDirectory, name);
    if (existing) {
      const merged = mergeDestinationAliases(
        existing.aliases,
        [name, ...aliases],
        existing.name,
        alias => findDestinationCountry(destinationDirectory, alias)
      );
      if (merged.conflict) {
        pushToast(`Вариант «${merged.conflict.name}» уже используется другой страной`);
        return '';
      }
      if (merged.aliases.length === existing.aliases.length) {
        pushToast(`Страна «${existing.name}» уже есть в справочнике`);
        return existing.name;
      }
      syncDestinationDirectory(destinationDirectory.map(country => country.name === existing.name
        ? { ...country, aliases: merged.aliases }
        : country));
      pushToast(`Варианты названия добавлены к стране «${existing.name}»`);
      return existing.name;
    }

    const merged = mergeDestinationAliases(
      [],
      aliases,
      name,
      alias => findDestinationCountry(destinationDirectory, alias)
    );
    if (merged.conflict) {
      pushToast(`Вариант «${merged.conflict.name}» уже используется другой страной`);
      return '';
    }
    syncDestinationDirectory([...destinationDirectory, { name, aliases: merged.aliases, cities: [] }]);
    pushToast(`Страна «${name}» добавлена`);
    return name;
  };
  const addDestinationCity = (countryValue, value, aliasesText = '') => {
    const country = findDestinationCountry(destinationDirectory, countryValue);
    const name = String(value || '').trim();
    if (!country) {
      pushToast('Сначала выберите страну');
      return '';
    }
    if (!name) {
      pushToast('Введите название города');
      return '';
    }
    const aliases = parseDestinationAliases(aliasesText);
    const existing = findDestinationCity(destinationDirectory, country.name, name);
    const updatedAliases = mergeDestinationAliases(
      existing?.aliases || [],
      [name, ...aliases],
      existing?.name || name,
      alias => findDestinationCity(destinationDirectory, country.name, alias)
    );
    if (updatedAliases.conflict) {
      pushToast(`Вариант «${updatedAliases.conflict.name}» уже используется другим городом в этой стране`);
      return '';
    }

    const cities = existing
      ? country.cities.map(city => city.name === existing.name
        ? { ...city, aliases: updatedAliases.aliases }
        : city)
      : [...country.cities, { name, aliases: updatedAliases.aliases }];
    const changed = !existing || updatedAliases.aliases.length !== existing.aliases.length;
    if (!changed) {
      pushToast(`Город «${existing.name}» уже есть в справочнике`);
      return existing.name;
    }
    syncDestinationDirectory(destinationDirectory.map(item => item.name === country.name
      ? { ...item, cities }
      : item));
    pushToast(existing
      ? `Варианты названия добавлены к городу «${existing.name}»`
      : `Город «${name}» добавлен в «${country.name}»`);
    return existing?.name || name;
  };
  const setHotelArchived = (hotelId, archived) => {
    if (role !== 'admin') {
      pushToast('Только администратор может управлять каталогом');
      return false;
    }
    const hotel = hotels.find(item => item.id === hotelId);
    if (!hotel) {
      pushToast('Отель не найден');
      return false;
    }
    if (backendMode === 'backend') {
      return (async () => {
        try {
          await apiRequest(`/api/admin/catalog/${encodeURIComponent(hotelId)}`, {
            method: 'PATCH',
            body: JSON.stringify({ action: 'archive', archived })
          });
          await refreshBackendCatalog();
          await refreshBackendAudit();
          if (archived && activeHotel?.id === hotelId) closeHotel();
          pushToast(archived ? 'Отель скрыт из каталога, история сохранена' : 'Отель снова опубликован');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    const updated = hotels.map(item => item.id === hotelId
      ? { ...item, status: archived ? 'archived' : 'published' }
      : item);
    syncHotels(updated);
    if (archived && activeHotel?.id === hotelId) closeHotel();
    logAction(archived ? 'Архивирование отеля' : 'Публикация отеля', `${hotel.name} ${archived ? 'перемещён в архив' : 'возвращён в каталог'}`, 'СИСТЕМА');
    pushToast(archived ? 'Отель скрыт из каталога, история сохранена' : 'Отель снова опубликован');
    return true;
  };

  const createPromo = ({ code, discountPercent, minTotal, label }) => {
    if (role !== 'admin') {
      pushToast('Только администратор может управлять промокодами');
      return false;
    }
    const normalizedCode = String(code || '').trim().toUpperCase();
    const percent = Number(discountPercent);
    const minimum = minTotal === '' ? 0 : Number(minTotal);
    const normalizedLabel = String(label || '').trim();
    if (!/^[A-Z0-9_-]{3,24}$/.test(normalizedCode)) {
      pushToast('Код: от 3 до 24 символов A–Z, цифр, дефиса или подчёркивания');
      return false;
    }
    if (promotions[normalizedCode]) {
      pushToast('Промокод с таким кодом уже существует');
      return false;
    }
    if (!Number.isInteger(percent) || percent < 1 || percent > 50) {
      pushToast('Скидка должна быть целым числом от 1 до 50%');
      return false;
    }
    if (!Number.isFinite(minimum) || minimum < 0 || minimum > 1000000000) {
      pushToast('Проверьте минимальную сумму заказа');
      return false;
    }
    if (normalizedLabel.length < 3 || normalizedLabel.length > 100) {
      pushToast('Название акции должно быть от 3 до 100 символов');
      return false;
    }
    const next = {
      ...customPromos,
      [normalizedCode]: {
        code: normalizedCode,
        discountPercent: percent,
        ...(minimum > 0 ? { minTotal: minimum } : {}),
        label: normalizedLabel,
        active: true
      }
    };
    try {
      saveJSON('at_custom_promos', next);
      setCustomPromos(next);
      logAction('Создание промокода', `Создан промокод ${normalizedCode} со скидкой ${percent}%`, 'СКИДКИ');
      pushToast(`Промокод ${normalizedCode} создан`);
      return true;
    } catch (error) {
      console.error('[promotions] save failed', error);
      pushToast('Не удалось сохранить промокод в этом браузере');
      return false;
    }
  };

  const deletePromo = code => {
    if (role !== 'admin' || !customPromos[code]) {
      pushToast('Этот промокод нельзя удалить');
      return false;
    }
    const next = { ...customPromos };
    delete next[code];
    try {
      saveJSON('at_custom_promos', next);
      setCustomPromos(next);
      logAction('Удаление промокода', `Удалён промокод ${code}`, 'СКИДКИ');
      pushToast(`Промокод ${code} удалён`);
      return true;
    } catch (error) {
      console.error('[promotions] delete failed', error);
      pushToast('Не удалось удалить промокод');
      return false;
    }
  };

  const normalizePhone = phone => String(phone || '').replace(/\D/g, '');
  const phonesMatch = (firstPhone, secondPhone) => {
    const a = normalizePhone(firstPhone);
    const b = normalizePhone(secondPhone);
    if (!a || !b) return false;
    if (a === b) return true;
    const tailA = a.length >= 10 ? a.slice(-10) : a;
    const tailB = b.length >= 10 ? b.slice(-10) : b;
    return tailA.length === 10 && tailA === tailB;
  };

  const switchAccount = (userId) => {
    if (backendMode === 'backend') {
      pushToast('Переключение демо-профилей отключено: войдите по подтверждённому телефону');
      return false;
    }
    if (!userId) {
      setCurrentUserId('');
      localStorage.setItem('at_current_user_id', '');
      loadPersonalData('');
      pushToast('Вы вышли из аккаунта');
      return true;
    }

    const targetUser = touristUsers.find(user => user.id === userId);
    if (!targetUser) {
      pushToast('Аккаунт не найден');
      return false;
    }
    if (targetUser.isBanned) {
      pushToast('Этот аккаунт заблокирован модератором');
      return false;
    }

    setCurrentUserId(targetUser.id);
    localStorage.setItem('at_current_user_id', targetUser.id);
    loadPersonalData(targetUser.id);
    logAction('Вход в аккаунт', `Активный профиль: ${targetUser.name}`, 'СИСТЕМА', targetUser.id);
    pushToast(`Вы вошли как ${targetUser.name}`);
    return true;
  };

  const loginWithPhone = (phone) => {
    if (backendMode !== 'demo') {
      pushToast('Вход выполняется только через одноразовый код');
      return false;
    }
    const digits = normalizePhone(phone);
    if (digits.length < 10) {
      pushToast('Введите корректный номер телефона');
      return false;
    }

    const foundUser = touristUsers.find(user => phonesMatch(user.phone, phone));
    if (!foundUser) {
      pushToast('Аккаунт с таким номером не найден. Создайте новый профиль!');
      return false;
    }

    return switchAccount(foundUser.id);
  };

  const registerAccount = ({ name, phone, email = '' }) => {
    if (backendMode !== 'demo') {
      pushToast('Регистрация выполняется только после подтверждения телефона');
      return false;
    }
    const trimmedName = String(name || '').trim();
    const trimmedPhone = String(phone || '').trim();
    const trimmedEmail = String(email || '').trim();

    if (trimmedName.length < 2) {
      pushToast('Укажите имя (минимум 2 символа)');
      return false;
    }
    if (normalizePhone(trimmedPhone).length < 10) {
      pushToast('Введите корректный номер телефона');
      return false;
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      pushToast('Введите корректный email');
      return false;
    }
    if (touristUsers.some(user => phonesMatch(user.phone, trimmedPhone))) {
      pushToast('Аккаунт с таким номером уже существует. Войдите по номеру!');
      return false;
    }

    const newUser = {
      id: `u-${Date.now()}`,
      name: trimmedName,
      phone: trimmedPhone,
      email: trimmedEmail,
      ltv: 0,
      status: 'Standard',
      isBanned: false,
      createdAt: new Date().toLocaleDateString('ru-RU')
    };

    const updatedUsers = [...users, newUser];
    syncUsers(updatedUsers);
    setCurrentUserId(newUser.id);
    localStorage.setItem('at_current_user_id', newUser.id);
    loadPersonalData(newUser.id);
    logAction('Регистрация', `Создан аккаунт: ${newUser.name} (${newUser.phone})`, 'СИСТЕМА', newUser.id);
    pushToast(`Добро пожаловать, ${newUser.name}!`);
    return true;
  };

  const loginWithCredentials = async ({ email, password }) => {
    if (backendMode !== 'backend') return false;
    try {
      return await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
    } catch (error) {
      pushToast(error.message);
      return false;
    }
  };

  const registerWithCredentials = async ({ name, phone, email, password }) => {
    if (backendMode !== 'backend') return false;
    try {
      return await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, phone, email, password })
      });
    } catch (error) {
      pushToast(error.message);
      return false;
    }
  };

  const requestPhoneCode = async ({ phone, intent }) => {
    if (backendMode !== 'backend') {
      pushToast(backendError || 'Backend не настроен для входа по SMS');
      return null;
    }
    try {
      return await apiRequest('/api/auth/start', {
        method: 'POST',
        body: JSON.stringify({ phone, intent })
      });
    } catch (error) {
      pushToast(error.message);
      return null;
    }
  };

  const verifyPhoneCode = async details => {
    try {
      const data = await apiRequest('/api/auth/verify', {
        method: 'POST',
        body: JSON.stringify(details)
      });
      await Promise.all([
        refreshBackendBookings(),
        refreshBackendUsers(data.user)
      ]);
      setCurrentUserId('');
      setBackendUser(data.user);
      setBackendMode('backend');
      setBackendError('');
      if (data.user.role === 'admin') {
        setActiveTab('admin-dash');
        router.replace('/admin/dashboard');
      } else {
        setActiveTab('profile');
        router.replace('/account');
      }
      pushToast(`Добро пожаловать, ${data.user.name}`);
      return true;
    } catch (error) {
      pushToast(error.message);
      return false;
    }
  };

  const verifyEmailCode = async details => {
    try {
      const data = await apiRequest('/api/auth/email/verify', {
        method: 'POST',
        body: JSON.stringify(details)
      });
      await Promise.all([
        refreshBackendBookings(),
        refreshBackendUsers(data.user)
      ]);
      setCurrentUserId('');
      setBackendUser(data.user);
      setBackendMode('backend');
      setBackendError('');
      setAdminViewMode(data.user.role === 'admin');
      pushToast(data.user.role === 'admin'
        ? `Почта подтверждена. Добро пожаловать, администратор ${data.user.name}`
        : `Почта подтверждена. Добро пожаловать, ${data.user.name}`);
      return true;
    } catch (error) {
      pushToast(error.message);
      return false;
    }
  };

  const logoutBackend = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
      setBackendUser(null);
      setBookings([]);
      setBackendPendingInvitations([]);
      setUsers([]);
      setActiveTab('profile');
      setActiveHotel(null);
      router.replace('/account');
      pushToast('Вы вышли из аккаунта');
      return true;
    } catch (error) {
      pushToast(error.message);
      return false;
    }
  };

  const updateCurrentProfile = ({ name, phone, email = '' }) => {
    if (!currentUser) return false;

    const trimmedName = String(name || '').trim();
    const trimmedPhone = String(phone || '').trim();
    const trimmedEmail = String(email || '').trim();

    if (backendMode === 'backend') {
      if (trimmedPhone !== currentUser.phone) {
        pushToast('Номер привязан к SMS-подтверждению; самостоятельная смена телефона отключена');
        return false;
      }
      return (async () => {
        try {
          const data = await apiRequest('/api/account/profile', {
            method: 'PATCH',
            body: JSON.stringify({ name: trimmedName, email: trimmedEmail })
          });
          setBackendUser(data.user);
          await refreshBackendUsers(data.user);
          pushToast('Профиль обновлён');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }

    if (trimmedName.length < 2) {
      pushToast('Укажите имя (минимум 2 символа)');
      return false;
    }
    if (normalizePhone(trimmedPhone).length < 10) {
      pushToast('Введите корректный номер телефона');
      return false;
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      pushToast('Введите корректный email');
      return false;
    }
    if (touristUsers.some(user => user.id !== currentUser.id && phonesMatch(user.phone, trimmedPhone))) {
      pushToast('Этот номер телефона уже привязан к другому аккаунту');
      return false;
    }

    const updatedUsers = users.map(user => (
      user.id === currentUser.id
        ? { ...user, name: trimmedName, phone: trimmedPhone, email: trimmedEmail }
        : user
    ));
    syncUsers(updatedUsers);

    const updatedUser = updatedUsers.find(user => user.id === currentUser.id);
    logAction('Профиль', `Обновлён профиль ${trimmedName}`, 'СИСТЕМА', currentUser.id);
    pushToast('Профиль обновлён');
    return true;
  };

  const deleteCurrentAccount = () => {
    if (backendMode === 'backend') {
      if (!currentUser || currentUser.role !== 'user') {
        pushToast('Удалить можно только туристический аккаунт');
        return false;
      }
      return (async () => {
        try {
          await apiRequest('/api/account', { method: 'DELETE' });
          setBackendUser(null);
          setBookings([]);
          setBackendPendingInvitations([]);
          setUsers([]);
          router.replace('/account');
          pushToast('Аккаунт и связанные поездки удалены');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    if (role !== 'user' || !currentUser) {
      pushToast('Удалить можно только активный демо-профиль туриста');
      return false;
    }
    const userId = currentUser.id;
    const updatedBookings = bookings
      .filter(booking => booking.user?.id !== userId)
      .map(booking => {
        const revokedInviteIds = [];
        const shareInvites = (booking.shareInvites || []).map(invite => {
          const belongsToDeletedUser = invite.acceptedByUserId === userId
            || phonesMatch(invite.phone, currentUser.phone);
          if (!belongsToDeletedUser || !['pending', 'accepted'].includes(invite.status)) return invite;
          revokedInviteIds.push(invite.id);
          return { ...invite, status: 'revoked', acceptedByUserId: '', acceptedAt: '' };
        });
        return revokedInviteIds.length
          ? {
              ...booking,
              shareInvites,
              shareHistory: [
                ...(booking.shareHistory || []),
                ...revokedInviteIds.map(inviteId => ({
                  inviteId,
                  action: 'profile_deleted',
                  changedAt: new Date().toISOString(),
                  changedByUserId: userId
                }))
              ]
            }
          : booking;
      });
    const updatedHotels = hotels.map(hotel => {
      const reviews = (hotel.reviews || []).filter(review => review.userId !== userId);
      return reviews.length === (hotel.reviews || []).length
        ? hotel
        : { ...hotel, reviews, rating: getReviewAverage(reviews) };
    });
    const updatedLogs = logs.filter(log =>
      log.subjectUserId !== userId
      && !(currentUser.phone && String(log.details || '').includes(currentUser.phone))
      && !(currentUser.name && String(log.details || '').includes(currentUser.name))
    );
    const deletionLog = {
      id: Date.now(),
      time: new Date().toLocaleString('ru-RU'),
      action: 'Удаление демо-профиля',
      details: 'Пользователь удалил свой демо-профиль и связанные локальные данные',
      type: 'СИСТЕМА'
    };
    const finalLogs = [deletionLog, ...updatedLogs];
    syncUsers(users.filter(user => user.id !== userId));
    syncHotels(updatedHotels);
    setBookings(updatedBookings);
    localStorage.setItem('at_books', JSON.stringify(updatedBookings));
    setLogs(finalLogs);
    localStorage.setItem('at_logs', JSON.stringify(finalLogs));
    localStorage.removeItem(personalDataKey(userId));
    setCurrentUserId('');
    localStorage.setItem('at_current_user_id', '');
    loadPersonalData('');
    pushToast('Демо-профиль и связанные данные удалены из этого браузера');
    return true;
  };

  const respondToBookingInvite = (bookingId, inviteId, response) => {
    if (backendMode === 'backend') {
      if (!currentUser || !['accepted', 'declined'].includes(response)) return false;
      return (async () => {
        try {
          await apiRequest(`/api/bookings/${bookingId}/invites/${inviteId}`, {
            method: 'POST',
            body: JSON.stringify({ action: response === 'accepted' ? 'accept' : 'decline' })
          });
          await refreshBackendBookings();
          pushToast(response === 'accepted' ? 'Поездка появилась в разделе «Со мной поделились»' : 'Приглашение отклонено');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    if (role !== 'user' || !currentUser || !['accepted', 'declined'].includes(response)) {
      pushToast('Войти в туристический демо-профиль необходимо, чтобы ответить на приглашение');
      return false;
    }
    if (currentUser.isBanned) {
      pushToast('Аккаунт ограничен модератором и не может принимать приглашения');
      return false;
    }
    const booking = bookings.find(item => item.id === bookingId);
    const invite = booking?.shareInvites?.find(item => item.id === inviteId);
    if (!booking || !invite || invite.status !== 'pending') {
      pushToast('Приглашение больше недоступно');
      return false;
    }
    if (!phonesMatch(invite.phone, currentUser.phone)) {
      pushToast('Приглашение предназначено для другого номера телефона');
      return false;
    }
    if (['cancelled_demo', 'rejected_demo'].includes(booking.status)) {
      pushToast('Поездка отменена или отклонена; приглашение принять нельзя');
      return false;
    }
    const changedAt = new Date().toISOString();
    const updatedBookings = bookings.map(item => item.id !== bookingId ? item : {
      ...item,
      shareInvites: item.shareInvites.map(currentInvite => currentInvite.id === inviteId
        ? {
            ...currentInvite,
            status: response,
            acceptedByUserId: response === 'accepted' ? currentUser.id : '',
            acceptedAt: response === 'accepted' ? changedAt : ''
          }
        : currentInvite),
      shareHistory: [
        ...(item.shareHistory || []),
        {
          inviteId,
          action: response,
          changedAt,
          changedByUserId: currentUser.id
        }
      ]
    });
    setBookings(updatedBookings);
    localStorage.setItem('at_books', JSON.stringify(updatedBookings));
    logAction(
      response === 'accepted' ? 'Принято приглашение в поездку' : 'Отклонено приглашение в поездку',
      `${currentUser.name} ${response === 'accepted' ? 'принял(а)' : 'отклонил(а)'} приглашение к заявке ${bookingId}`,
      'СИСТЕМА',
      currentUser.id
    );
    pushToast(response === 'accepted' ? 'Поездка появилась в разделе «Со мной поделились»' : 'Приглашение отклонено');
    return true;
  };

  const manageBookingInvite = (bookingId, inviteId, action) => {
    if (backendMode === 'backend') {
      if (!currentUser || !['revoked', 'pending'].includes(action)) return false;
      return (async () => {
        try {
          await apiRequest(`/api/bookings/${bookingId}/invites/${inviteId}`, {
            method: 'POST',
            body: JSON.stringify({ action: action === 'pending' ? 'resend' : 'revoke' })
          });
          await refreshBackendBookings();
          pushToast(action === 'pending' ? 'Приглашение отправлено повторно' : 'Доступ к поездке отозван');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    if (role !== 'user' || !currentUser || !['revoked', 'pending'].includes(action)) {
      pushToast('Управлять приглашениями может только владелец демо-заявки');
      return false;
    }
    const booking = bookings.find(item => item.id === bookingId);
    const invite = booking?.shareInvites?.find(item => item.id === inviteId);
    if (booking?.user?.id !== currentUser.id || !invite) {
      pushToast('Управлять этим приглашением может только владелец заявки');
      return false;
    }
    const isResend = action === 'pending';
    const allowed = isResend
      ? ['declined', 'revoked'].includes(invite.status)
      : ['pending', 'accepted'].includes(invite.status);
    if (!allowed || ['cancelled_demo', 'rejected_demo'].includes(booking.status)) {
      pushToast('Это приглашение сейчас нельзя изменить');
      return false;
    }
    const changedAt = new Date().toISOString();
    const updatedBookings = bookings.map(item => item.id !== bookingId ? item : {
      ...item,
      shareInvites: item.shareInvites.map(currentInvite => currentInvite.id === inviteId
        ? {
            ...currentInvite,
            status: action,
            acceptedByUserId: '',
            acceptedAt: '',
            updatedAt: changedAt
          }
        : currentInvite),
      shareHistory: [
        ...(item.shareHistory || []),
        {
          inviteId,
          action: isResend ? 'resent' : 'revoked',
          changedAt,
          changedByUserId: currentUser.id
        }
      ]
    });
    setBookings(updatedBookings);
    localStorage.setItem('at_books', JSON.stringify(updatedBookings));
    logAction(
      isResend ? 'Повторное приглашение в поездку' : 'Отозвано приглашение в поездку',
      `Приглашение ${inviteId} для заявки ${bookingId} ${isResend ? 'отправлено повторно' : 'отозвано'}`,
      'СИСТЕМА',
      currentUser.id
    );
    pushToast(isResend ? 'Приглашение отправлено повторно' : 'Доступ к поездке отозван');
    return true;
  };

  const handleRoleSwitch = () => {
    const newRole = role === 'admin' ? 'user' : 'admin';
    if (backendMode === 'backend') setAdminViewMode(newRole === 'admin');
    navigateToTab(newRole === 'admin' ? 'admin-dash' : 'catalog');
    pushToast(`Режим: ${newRole === 'admin' ? 'АДМИНИСТРАТОР' : 'ТУРИСТ'}`);
  };

  const toggleFav = (h) => {
    const isFav = favorites.includes(h.id);
    const newFavs = isFav ? favorites.filter(id => id !== h.id) : [...favorites, h.id];
    setFavorites(newFavs);
    savePersonalData('favorites', newFavs);
    pushToast(isFav ? 'Удалено из избранного' : 'Добавлено в избранное!');
  };

  const clearFavorites = () => {
    setFavorites([]);
    savePersonalData('favorites', []);
    pushToast('Избранное очищено');
  };

  const clearRecentlyViewed = () => {
    setRecentlyViewedIds([]);
    savePersonalData('recentlyViewedIds', []);
    pushToast('История просмотров очищена');
  };

  const updateFavoriteNote = (hotelId, note) => {
    const updated = { ...favoriteNotes, [hotelId]: note };
    setFavoriteNotes(updated);
    savePersonalData('favoriteNotes', updated);
  };

  const toggleCompare = (hotel) => {
    if (compareIds.includes(hotel.id)) {
      const updated = compareIds.filter(id => id !== hotel.id);
      setCompareIds(updated);
      savePersonalData('compareIds', updated);
      pushToast('Убрано из сравнения');
      return;
    }

    if (compareIds.length >= 3) {
      pushToast('Можно сравнить не больше 3 отелей');
      return;
    }

    const updated = [...compareIds, hotel.id];
    setCompareIds(updated);
    savePersonalData('compareIds', updated);
    pushToast('Добавлено к сравнению');
  };

  const clearCompare = () => {
    setCompareIds([]);
    savePersonalData('compareIds', []);
  };

  const resetFilters = () => {
    setSearch('');
    setDestinationQuery('');
    setAppliedDestination('');
    setCheckInDate('');
    setCheckOutDate('');
    setAdults(2);
    setChildren(0);
    setFilterCountry('ALL');
    setFilterCity('ALL');
    setFilterMeal('ALL');
    setFavoritesOnly(false);
    setMaxPrice(4000000);
    setSortOrder('recommended');
    setQuickFilters([]);
    setTourConfig(config => ({
      ...config,
      pax: 2,
      adults: 2,
      children: 0,
      nights: 7,
      departureDate: '',
      checkOutDate: ''
    }));
  };

  const handleCatalogSearch = (event) => {
    event.preventDefault();
    const guestCount = adults + children;
    if (guestCount < 1 || guestCount > 5) {
      pushToast('Выберите от 1 до 5 гостей для демо-расчёта');
      return;
    }

    if (Boolean(checkInDate) !== Boolean(checkOutDate)) {
      pushToast('Укажите обе даты поездки');
      return;
    }

    const nights = checkInDate && checkOutDate
      ? Math.round((new Date(`${checkOutDate}T00:00:00`) - new Date(`${checkInDate}T00:00:00`)) / 86400000)
      : tourConfig.nights;
    if (!Number.isFinite(nights) || nights < 1) {
      pushToast('Дата выезда должна быть позже даты заезда');
      return;
    }

    setAppliedDestination(destinationQuery.trim());
    setFilterCountry('ALL');
    setFilterCity('ALL');
    setTourConfig(config => ({
      ...config,
      pax: guestCount,
      adults,
      children,
      nights,
      departureDate: checkInDate || config.departureDate || '',
      checkOutDate: checkOutDate || ''
    }));
  };

  const confirmBooking = async () => {
    if (backendMode === 'unavailable') {
      pushToast(backendError || 'Backend не настроен: заявка не сохранена');
      return;
    }
    if (backendMode !== 'backend' && role !== 'user') {
      pushToast('Переключитесь в режим туриста, чтобы создать демо-заявку');
      return;
    }
    if (!currentUser) {
      pushToast('Войдите в аккаунт для оформления демо-бронирования');
      return;
    }
    if (currentUser.isBanned) {
      pushToast('Ваш аккаунт ограничен модератором');
      return;
    }
    const latestHotel = hotels.find(hotel => hotel.id === activeHotel?.id);
    if (!latestHotel) {
      pushToast('Этот отель больше недоступен. Выберите другой вариант.');
      closeHotel();
      return;
    }
    if (latestHotel.status === 'archived') {
      pushToast('Отель снят с публикации. Выберите другой вариант.');
      closeHotel();
      return;
    }
    if (Number(tourConfig.datePrice) !== Number(latestHotel.price)) {
      setActiveHotel(latestHotel);
      setTourConfig(config => ({ ...config, datePrice: latestHotel.price }));
      changeCheckoutStep(0);
      pushToast('Цена изменилась. Проверьте обновлённый демо-расчёт перед оформлением.');
      return;
    }
    const today = new Date().toLocaleDateString('sv-SE');
    const departureDate = tourConfig.departureDate || '';
    const checkOutDate = tourConfig.checkOutDate || '';
    const calculatedNights = departureDate && checkOutDate
      ? Math.round((new Date(`${checkOutDate}T00:00:00`) - new Date(`${departureDate}T00:00:00`)) / 86400000)
      : 0;
    if (!departureDate || !checkOutDate || departureDate < today || calculatedNights < 1
      || calculatedNights !== Number(tourConfig.nights)) {
      pushToast('Проверьте даты заезда, выезда и длительность поездки');
      changeCheckoutStep(0);
      return;
    }
    if (!Number.isInteger(tourConfig.nights) || tourConfig.nights < 1
      || !Number.isInteger(tourConfig.pax) || tourConfig.pax < 1 || tourConfig.pax > 5) {
      pushToast('Для демо-заявки выберите от 1 до 5 гостей');
      changeCheckoutStep(0);
      return;
    }
    const savedTravelers = travelerDetails.map(traveler => ({
      ...traveler,
      name: String(traveler.name || '').trim(),
      phone: String(traveler.phone || '').trim()
    }));
    if (savedTravelers.length !== tourConfig.pax || savedTravelers.some(traveler => !traveler.name)) {
      pushToast('Укажите имя каждого участника поездки');
      changeCheckoutStep(0);
      return;
    }
    if (savedTravelers.some(traveler => traveler.phone && normalizePhone(traveler.phone).length < 10)) {
      pushToast('Проверьте телефон участника: для приглашения нужно не менее 10 цифр');
      changeCheckoutStep(0);
      return;
    }
    if (tourConfig.forOther) {
      if (!String(tourConfig.recipientName || '').trim() || !String(tourConfig.recipientPhone || '').trim()) {
        pushToast('Укажите ФИО и телефон получателя билета');
        return;
      }
    }
    const smartPricing = calculateSmartTourPrice({
      basePrice: tourConfig.datePrice || activeHotel.price,
      nights: tourConfig.nights,
      adults: tourConfig.adults ?? tourConfig.pax,
      children: tourConfig.children ?? 0,
      flightClass: tourConfig.class,
      departureDate: tourConfig.departureDate || '',
      country: activeHotel.country,
      mealPlan: tourConfig.mealPlan || activeHotel.mealPlans?.[0] || activeHotel.meal,
      baseMealPlan: activeHotel.meal,
      promoCode: tourConfig.promoCode || '',
      promotions
    });
    const finalPrice = smartPricing.total;
    let bookingId;
    do {
      bookingId = `PNR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    } while (bookings.some(booking => booking.id === bookingId));
    const createdAt = new Date().toISOString();
    const inviteGroups = new Map();
    savedTravelers.forEach(traveler => {
      const phoneDigits = normalizePhone(traveler.phone);
      if (phoneDigits.length < 10 || phonesMatch(traveler.phone, currentUser.phone)) return;
      const phoneKey = phoneDigits.slice(-10);
      const group = inviteGroups.get(phoneKey) || { phone: traveler.phone, travelerIds: [] };
      group.travelerIds.push(traveler.id);
      inviteGroups.set(phoneKey, group);
    });
    const shareInvites = Array.from(inviteGroups.values(), (invite, index) => ({
      id: `${bookingId}-invite-${index + 1}`,
      phone: invite.phone,
      travelerIds: invite.travelerIds,
      status: 'pending',
      invitedByUserId: currentUser.id,
      createdAt
    }));
    const newBooking = {
      id: bookingId,
      recipient: tourConfig.forOther
        ? {
            forOther: true,
            fullName: String(tourConfig.recipientName || '').trim(),
            phone: String(tourConfig.recipientPhone || '').trim()
          }
        : null,
      pricingBreakdown: smartPricing,
      hotel: {
        id: latestHotel.id,
        name: latestHotel.name,
        country: latestHotel.country,
        city: latestHotel.city,
        image: latestHotel.image,
        meal: tourConfig.mealPlan || latestHotel.meal,
        stars: latestHotel.stars
      },
      price: finalPrice,
      date: new Date().toLocaleDateString('ru-RU'),
      createdAt,
      user: currentUser,
      status: 'pending_demo',
      statusHistory: [{
        status: 'pending_demo',
        changedAt: createdAt,
        changedBy: currentUser.name,
        note: 'Демо-заявка создана. Подтверждение отеля и оплата не выполнялись.'
      }],
      paymentMode: 'demo',
      trip: { ...tourConfig },
      travelers: savedTravelers,
      shareInvites,
      shareHistory: shareInvites.map(invite => ({
        inviteId: invite.id,
        action: 'created',
        changedAt: createdAt,
        changedByUserId: currentUser.id
      }))
    };
    if (backendMode === 'backend') {
      try {
        const result = await apiRequest('/api/bookings', {
          method: 'POST',
          body: JSON.stringify({
            hotel: {
              id: latestHotel.id,
              name: latestHotel.name,
              country: latestHotel.country,
              city: latestHotel.city,
              image: latestHotel.image || '',
              meal: tourConfig.mealPlan || latestHotel.meal || '',
              stars: Number(latestHotel.stars) || 0,
              price: Number(tourConfig.datePrice || latestHotel.price)
            },
            trip: {
              pax: Number(tourConfig.pax),
              adults: Number(tourConfig.adults),
              children: Number(tourConfig.children),
              nights: Number(tourConfig.nights),
              class: Number(tourConfig.class),
              departureDate,
              checkOutDate,
              mealPlan: tourConfig.mealPlan || '',
              roomType: tourConfig.roomType || ''
            },
            price: finalPrice,
            travelers: savedTravelers
          })
        });
        setCreatedBookingId(result.booking.id);
        await refreshBackendBookings();
        changeCheckoutStep(2);
        pushToast('Заявка сохранена на сервере. Оплата не производилась.');
      } catch (error) {
        pushToast(error.message);
      }
      return;
    }
    const newBooks = [newBooking, ...bookings];
    setBookings(newBooks);
    localStorage.setItem('at_books', JSON.stringify(newBooks));
    setCreatedBookingId(bookingId);

    logAction('Демо-бронирование', `Пользователь ${currentUser.name} оформил демо-тур в ${activeHotel.name} за ${formatMoney(finalPrice)} ₸`, 'ПОКУПКА', currentUser.id);
    
    changeCheckoutStep(2); // Show Voucher
    pushToast('Демо-бронирование оформлено. Оплата не производилась.');
  };

  const cancelBooking = (bookingId, cancellationDetails = {}) => {
    if (backendMode === 'backend') {
      return (async () => {
        try {
          await apiRequest(`/api/bookings/${bookingId}`, {
            method: 'PATCH',
            body: JSON.stringify({
              action: 'cancel',
              reason: cancellationDetails.reason || 'Причина не указана',
              note: cancellationDetails.note || ''
            })
          });
          await refreshBackendBookings();
          pushToast('Заявка отменена');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    const booking = bookings.find(item => item.id === bookingId);
    if (!booking) {
      pushToast('Заявка не найдена');
      return;
    }
    if (role !== 'admin' && booking.user?.id !== currentUser?.id) {
      pushToast('Вы можете отменить только свою заявку');
      return;
    }
    if (booking.status === 'cancelled_demo') {
      pushToast('Заявка уже отменена');
      return;
    }
    if (!['pending_demo', 'confirmed_demo'].includes(booking.status)) {
      pushToast('Заявку в этом статусе отменить нельзя');
      return;
    }
    const cancellation = {
      cancelledAt: new Date().toISOString(),
      cancelledBy: String(cancellationDetails.cancelledBy || (role === 'admin' ? 'Администратор' : currentUser?.name || 'Пользователь')),
      reason: String(cancellationDetails.reason || '').trim() || 'Причина не указана',
      note: String(cancellationDetails.note || '').trim()
    };
    const cancellationHistory = [...(booking.cancellationHistory || []), cancellation];
    const statusHistory = [...(booking.statusHistory || []), {
      status: 'cancelled_demo',
      changedAt: cancellation.cancelledAt,
      changedBy: cancellation.cancelledBy,
      note: cancellation.reason
    }];
    const revokedPendingInvites = (booking.shareInvites || [])
      .filter(invite => invite.status === 'pending')
      .map(invite => ({
        inviteId: invite.id,
        action: 'revoked',
        changedAt: cancellation.cancelledAt,
        changedByUserId: booking.user?.id || ''
      }));
    const updated = bookings.map(item => item.id === bookingId
      ? {
          ...item,
          statusBeforeCancellation: item.status,
          status: 'cancelled_demo',
          cancellation,
          cancellationHistory,
          statusHistory,
          shareInvites: (item.shareInvites || []).map(invite => invite.status === 'pending' ? { ...invite, status: 'revoked' } : invite),
          shareHistory: [...(item.shareHistory || []), ...revokedPendingInvites]
        }
      : item);
    setBookings(updated);
    localStorage.setItem('at_books', JSON.stringify(updated));
    logAction(
      'Отмена демо-брони',
      `Демо-бронирование ${bookingId} отменено. Причина: ${cancellation.reason}${cancellation.note ? `. Комментарий: ${cancellation.note}` : ''}`,
      'ПОКУПКА',
      booking.user?.id || ''
    );
    pushToast('Демо-бронирование отменено');
  };

  const restoreBooking = (bookingId) => {
    if (backendMode === 'backend') {
      return (async () => {
        try {
          await apiRequest(`/api/bookings/${bookingId}`, {
            method: 'PATCH',
            body: JSON.stringify({ action: 'restore' })
          });
          await refreshBackendBookings();
          pushToast('Заявка восстановлена');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    if (role !== 'admin') {
      pushToast('Восстановить демо-заявку может только администратор');
      return;
    }
    const booking = bookings.find(item => item.id === bookingId);
    if (!booking) {
      pushToast('Заявка не найдена');
      return;
    }
    if (booking.status !== 'cancelled_demo') {
      pushToast('Заявка уже активна');
      return;
    }
    const restoredStatus = booking.statusBeforeCancellation === 'rejected_demo'
      ? 'pending_demo'
      : booking.statusBeforeCancellation || 'pending_demo';
    const updated = bookings.map(item => item.id === bookingId
      ? {
          ...item,
          status: restoredStatus,
          statusHistory: [...(item.statusHistory || []), {
            status: restoredStatus,
            changedAt: new Date().toISOString(),
            changedBy: 'Администратор',
            note: 'Демо-заявка восстановлена.'
          }]
        }
      : item);
    setBookings(updated);
    localStorage.setItem('at_books', JSON.stringify(updated));
    logAction('Восстановление демо-брони', `Демо-бронирование ${bookingId} восстановлено`, 'ПОКУПКА', booking.user?.id || '');
    pushToast('Демо-заявка восстановлена');
  };

  const setBookingStatus = (bookingId, nextStatus) => {
    if (backendMode === 'backend') {
      return (async () => {
        try {
          await apiRequest(`/api/bookings/${bookingId}`, {
            method: 'PATCH',
            body: JSON.stringify({ action: 'set_status', status: nextStatus })
          });
          await refreshBackendBookings();
          pushToast('Статус заявки обновлён');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    if (role !== 'admin') {
      pushToast('Изменять статус может только администратор');
      return false;
    }
    const booking = bookings.find(item => item.id === bookingId);
    if (!booking) {
      pushToast('Заявка не найдена');
      return false;
    }
    if (nextStatus === 'cancelled_demo') {
      cancelBooking(bookingId, { reason: 'Отменено администратором', cancelledBy: 'Администратор' });
      return true;
    }
    const transitions = {
      pending_demo: ['confirmed_demo', 'rejected_demo'],
      confirmed_demo: ['pending_demo', 'completed_demo', 'rejected_demo'],
      rejected_demo: ['pending_demo'],
      completed_demo: []
    };
    if (!transitions[booking.status]?.includes(nextStatus)) {
      pushToast('Нельзя изменить заявку в выбранный статус');
      return false;
    }
    if (nextStatus === 'completed_demo'
      && (!booking.trip?.checkOutDate || booking.trip.checkOutDate >= new Date().toLocaleDateString('sv-SE'))) {
      pushToast('Завершить поездку можно только после даты выезда');
      return false;
    }
    const changedAt = new Date().toISOString();
    const updated = bookings.map(item => item.id === bookingId ? {
      ...item,
      status: nextStatus,
      statusHistory: [...(item.statusHistory || []), {
        status: nextStatus,
        changedAt,
        changedBy: 'Администратор',
        note: 'Статус изменён в демо-панели.'
      }]
    } : item);
    setBookings(updated);
    localStorage.setItem('at_books', JSON.stringify(updated));
    logAction('Изменение статуса заявки', `Заявка ${bookingId}: ${nextStatus}`, 'ПОКУПКА', booking.user?.id || '');
    pushToast('Статус демо-заявки обновлён');
    return true;
  };
  // -- МАССОВОЕ УПРАВЛЕНИЕ ЦЕНАМИ --
  const applyBulkPrice = () => {
    if (role !== 'admin') {
      pushToast('Изменять цены может только администратор');
      return;
    }
    if (!Number.isFinite(bulkConfig.percent) || bulkConfig.percent < -90 || bulkConfig.percent > 500) {
      pushToast('Укажите изменение цены от -90% до 500%');
      return;
    }
    if (bulkConfig.percent === 0) {
      pushToast('Укажите изменение цены, отличное от 0%');
      return;
    }
    const affectedHotels = hotels.filter(h => bulkConfig.country === 'ALL' || h.country === bulkConfig.country);
    if (affectedHotels.length === 0) {
      pushToast('Для выбранной страны нет отелей в каталоге');
      return;
    }
    if (backendMode === 'backend') {
      return (async () => {
        try {
          const data = await apiRequest('/api/admin/catalog', {
            method: 'POST',
            body: JSON.stringify({
              action: 'bulk_price',
              country: bulkConfig.country,
              percent: bulkConfig.percent
            })
          });
          setLastBulkPriceChange(data.batch);
          await refreshBackendCatalog();
          await refreshBackendAudit();
          pushToast('Цены успешно обновлены');
        } catch (error) {
          pushToast(error.message);
        }
      })();
    }
    const multiplier = 1 + (bulkConfig.percent / 100);
    const priceChanges = affectedHotels.map(hotel => ({
      id: hotel.id,
      oldPrice: hotel.price,
      newPrice: Math.round(hotel.price * multiplier)
    }));
    const newHotels = hotels.map(h => {
      if (bulkConfig.country === 'ALL' || h.country === bulkConfig.country) {
        return { ...h, price: Math.round(h.price * multiplier) };
      }
      return h;
    });
    syncHotels(newHotels);
    const change = {
      changedAt: new Date().toISOString(),
      country: bulkConfig.country,
      percent: bulkConfig.percent,
      priceChanges
    };
    setLastBulkPriceChange(change);
    localStorage.setItem('at_last_bulk_price_change', JSON.stringify(change));
    const example = affectedHotels[0];
    logAction(
      'Изменение цен',
      `${affectedHotels.length} отелей (${bulkConfig.country}) · ${bulkConfig.percent}%. Пример: ${example.name}, ${formatMoney(example.price)} → ${formatMoney(Math.round(example.price * multiplier))} ₸`,
      'СИСТЕМА'
    );
    pushToast('Цены успешно обновлены!');
  };

  const undoBulkPrice = () => {
    if (role !== 'admin') {
      pushToast('Отменить изменение цен может только администратор');
      return;
    }
    if (!lastBulkPriceChange?.priceChanges?.length) {
      pushToast('Нет массового изменения для отмены');
      return;
    }
    if (backendMode === 'backend') {
      if (!lastBulkPriceChange.id) {
        pushToast('Для отмены войдите повторно и загрузите историю с сервера');
        return;
      }
      return (async () => {
        try {
          await apiRequest('/api/admin/catalog', {
            method: 'POST',
            body: JSON.stringify({ action: 'undo_bulk_price', batchId: lastBulkPriceChange.id })
          });
          setLastBulkPriceChange(null);
          await refreshBackendCatalog();
          await refreshBackendAudit();
          pushToast('Предыдущее массовое изменение цен отменено');
        } catch (error) {
          pushToast(error.message);
        }
      })();
    }
    const conflicts = lastBulkPriceChange.priceChanges.filter(change => {
      const hotel = hotels.find(item => item.id === change.id);
      return !hotel || Number(hotel.price) !== Number(change.newPrice);
    });
    if (conflicts.length) {
      pushToast('Отмена невозможна: часть цен уже изменена отдельно. История сохранена.');
      return;
    }
    const previousPrices = new Map(lastBulkPriceChange.priceChanges.map(change => [change.id, change.oldPrice]));
    const updated = hotels.map(hotel => previousPrices.has(hotel.id)
      ? { ...hotel, price: previousPrices.get(hotel.id) }
      : hotel);
    syncHotels(updated);
    setLastBulkPriceChange(null);
    localStorage.removeItem('at_last_bulk_price_change');
    logAction('Отмена массового изменения цен', `Восстановлены прежние цены для ${previousPrices.size} отелей`, 'СИСТЕМА');
    pushToast('Предыдущее массовое изменение цен отменено');
  };

  // -- СОХРАНЕНИЕ / РЕДАКТИРОВАНИЕ ОТЕЛЯ В АДМИНКЕ --
  const handleSaveHotel = () => {
    if (role !== 'admin') {
      pushToast('Управлять каталогом может только администратор');
      return false;
    }
    const name = String(hotelForm.name || '').trim();
    const selectedCountry = findDestinationCountry(destinationDirectory, hotelForm.country);
    const selectedCity = selectedCountry
      ? findDestinationCity(destinationDirectory, selectedCountry.name, hotelForm.city)
      : null;
    const country = selectedCountry?.name || '';
    const city = selectedCity?.name || '';
    const price = Number(hotelForm.price);
    const stars = Number(hotelForm.stars);
    if (!name) {
      pushToast('Введите название отеля');
      return false;
    }
    if (!country || !city) {
      pushToast('Выберите страну и город из справочника');
      return false;
    }
    if (!Number.isFinite(price) || price <= 0) {
      pushToast('Цена должна быть больше нуля');
      return false;
    }
    if (!Number.isInteger(stars) || stars < 3 || stars > 5) {
      pushToast('Выберите категорию отеля от 3 до 5 звёзд');
      return false;
    }

    const normalizedForm = { ...hotelForm, name, country, city, price, stars };
    const gallery = String(hotelForm.gallery || '').split(/\r?\n/).map(url => url.trim()).filter(Boolean);
    const image = String(hotelForm.image || '').trim();
    const isValidImage = value =>
      /^https?:\/\/\S+$/i.test(value)
      || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(value);
    if (!isValidImage(image)) {
      pushToast('Укажите основное фото по ссылке http(s) или в формате image Base64');
      return false;
    }
    if (gallery.some(url => !isValidImage(url))) {
      pushToast('Проверьте ссылки дополнительных фото: поддерживаются http(s) и image Base64');
      return false;
    }
    const photoUrls = [image, ...gallery].filter(Boolean);

    if (backendMode === 'backend') {
      return (async () => {
        try {
          const hotel = { ...normalizedForm, image, gallery };
          if (editingHotelId) {
            await apiRequest(`/api/admin/catalog/${encodeURIComponent(editingHotelId)}`, {
              method: 'PUT',
              body: JSON.stringify({ action: 'save', hotel })
            });
          } else {
            await apiRequest('/api/admin/catalog/create', {
              method: 'POST',
              body: JSON.stringify({ hotel })
            });
          }
          await refreshBackendCatalog();
          await refreshBackendAudit();
          pushToast(editingHotelId ? 'Информация об отеле успешно обновлена' : 'Новый отель добавлен в каталог');
          setEditingHotelId(null);
          setHotelForm({ name: '', price: 0, image: '', country: 'ОАЭ', city: 'Дубай', meal: 'Ultra All Inclusive', beach: 'Песчаный', stars: 5, description: '', gallery: '' });
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    
    if (editingHotelId) {
      const updated = hotels.map(h => {
        if (h.id !== editingHotelId) return h;
        const photos = photoUrls.map(url => h.photos?.find(photo => photo.url === url) || { url, alt: name });
        return {
          ...h,
          ...normalizedForm,
          image,
          gallery,
          photos,
        };
      });
      const updatedHotel = updated.find(hotel => hotel.id === editingHotelId);
      if (!updatedHotel) {
        pushToast('Отель не найден, обновление отменено');
        return false;
      }
      syncHotels(updated);
      pushToast('Информация об отеле успешно обновлена!');
      logAction('Редактирование', `Изменены данные отеля: ${name}`, 'СИСТЕМА');
      setEditingHotelId(null);
    } else {
      const newH = { 
        id: `h-custom-${Date.now()}`, 
        ...normalizedForm,
        status: 'published',
        image,
        gallery,
        photos: photoUrls.map(url => ({ url, alt: name })),
        rating: null,
        roomsLeft: null,
        viewers: null,
        reviews: [] 
      };
      syncHotels([newH, ...hotels]);
      pushToast('Новый отель добавлен в базу!'); 
      logAction('Создание', `Добавлен новый отель: ${name}`, 'СИСТЕМА');
    }
    setHotelForm({name:'', price:0, image:'', country:'ОАЭ', city:'Дубай', meal:'Ultra All Inclusive', beach: 'Песчаный', stars: 5, description: '', gallery: ''});
    return true;
  };

  const handleEditHotel = (hotel) => {
    setEditingHotelId(hotel.id);
    setHotelForm({
      name: hotel.name,
      price: hotel.price,
      image: hotel.image,
      gallery: (hotel.photos?.slice(1).map(photo => photo.url) || hotel.gallery || []).join('\n'),
      country: hotel.country,
      city: hotel.city,
      meal: hotel.meal,
      beach: hotel.beach,
      stars: hotel.stars,
      description: hotel.description || ''
    });
  };

  // -- ФУНКЦИИ МОДЕРАЦИИ (CRM / ОТЗЫВЫ) --
  const updateTouristUserName = async (userId, value) => {
    if (role !== 'admin') {
      pushToast('Управлять пользователями может только администратор');
      return false;
    }
    const name = String(value || '').trim();
    if (name.length < 2 || name.length > 100) {
      pushToast('Имя должно содержать от 2 до 100 символов');
      return false;
    }
    const selectedUser = users.find(user => user.id === userId);
    if (!selectedUser) {
      pushToast('Пользователь не найден');
      return false;
    }
    if (backendMode === 'backend') {
      try {
        await apiRequest(`/api/admin/users/${userId}`, {
          method: 'PATCH',
          body: JSON.stringify({ name })
        });
        await refreshBackendUsers();
        pushToast('Имя пользователя обновлено');
        return true;
      } catch (error) {
        pushToast(error.message);
        return false;
      }
    }
    syncUsers(users.map(user => user.id === userId ? { ...user, name } : user));
    logAction('Редактирование пользователя', `Изменено имя аккаунта на «${name}»`, 'МОДЕРАЦИЯ', userId);
    pushToast('Имя пользователя обновлено');
    return true;
  };

  const toggleBlockUser = (userId) => {
    if (role !== 'admin') {
      pushToast('Управлять пользователями может только администратор');
      return;
    }
    const selectedUser = users.find(user => user.id === userId);
    if (!selectedUser || selectedUser.status === 'Staff') {
      pushToast('Служебную учётную запись нельзя блокировать');
      return;
    }
    const isBanned = !selectedUser.isBanned;
    if (backendMode === 'backend') {
      return (async () => {
        try {
          await apiRequest(`/api/admin/users/${userId}`, {
            method: 'PATCH',
            body: JSON.stringify({ isBanned })
          });
          await refreshBackendUsers();
          pushToast(isBanned ? 'Пользователь заблокирован' : 'Пользователь разблокирован');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    const updated = users.map(user => user.id === userId ? { ...user, isBanned } : user);
    syncUsers(updated);
    logAction('Модерация', `Пользователь ${selectedUser.name} ${isBanned ? 'ЗАБЛОКИРОВАН' : 'РАЗБЛОКИРОВАН'}`, 'МОДЕРАЦИЯ', selectedUser.id);
    if (isBanned && currentUserId === userId) {
      setCurrentUserId('');
      localStorage.setItem('at_current_user_id', '');
    }
    pushToast(isBanned ? 'Пользователь заблокирован' : 'Пользователь разблокирован');
  };

  const submitReview = async (hotelId, rating, text) => {
    const reviewText = text.trim();
    const reviewRating = Number(rating);
    if (backendMode !== 'backend' && role !== 'user') {
      pushToast('Переключитесь в режим туриста, чтобы оставить отзыв');
      return false;
    }
    if (!currentUser) {
      pushToast('Войдите в аккаунт, чтобы оставить отзыв');
      return false;
    }
    if (currentUser.isBanned) {
      pushToast('Ваш аккаунт ограничен модератором');
      return false;
    }
    if (!reviewText) {
      pushToast('Напишите текст отзыва');
      return false;
    }
    if (!Number.isInteger(reviewRating) || reviewRating < 1 || reviewRating > 5) {
      pushToast('Выберите оценку от 1 до 5');
      return false;
    }
    if (!hotels.some(hotel => hotel.id === hotelId)) {
      pushToast('Не удалось найти выбранный отель');
      return false;
    }
    if (hotels.find(hotel => hotel.id === hotelId)?.status === 'archived') {
      pushToast('Этот отель снят с публикации');
      return false;
    }
    if (hotels.find(hotel => hotel.id === hotelId)?.reviews?.some(review => review.userId === currentUser.id)) {
      pushToast('Вы уже отправили отзыв об этом отеле');
      return false;
    }
    if (backendMode === 'backend') {
      return (async () => {
        try {
          await apiRequest('/api/reviews', {
            method: 'POST',
            body: JSON.stringify({ hotelId, rating: reviewRating, text: reviewText })
          });
          await refreshBackendCatalog();
          await refreshBackendAudit();
          pushToast('Отзыв отправлен на проверку модератору');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }

    const completedStay = bookings.find(booking =>
      String(booking.hotel?.id) === String(hotelId)
      && booking.status === 'completed_demo'
      && (
        booking.user?.id === currentUser.id
        || booking.shareInvites?.some(invite => invite.acceptedByUserId === currentUser.id && invite.status === 'accepted')
      )
    );
    if (!completedStay) {
      pushToast('Оставить отзыв можно после завершённой поездки в этот отель');
      return false;
    }

    if (backendMode === 'backend') {
      try {
        const data = await apiRequest('/api/reviews', {
          method: 'POST',
          body: JSON.stringify({ hotelId, rating: reviewRating, text: reviewText })
        });
        applyServerReviewChange({ hotelId, review: data.review, rating: data.rating });
        logAction('Новый отзыв', `${currentUser.name} оставил отзыв об отеле ${activeHotel?.name || hotelId}`, 'СИСТЕМА', currentUser.id);
        pushToast('Подтверждённый отзыв отправлен на модерацию');
        return true;
      } catch (error) {
        pushToast(error.message);
        return false;
      }
    }

    const review = {
      id: `review-${Date.now()}`,
      userId: currentUser.id,
      author: currentUser.name,
      date: new Date().toLocaleDateString('ru-RU'),
      rating: reviewRating,
      text: reviewText,
      likes: 0,
      status: 'pending_review',
      verifiedStay: true,
      verifiedBookingId: completedStay.id
    };
    const newHotels = hotels.map(hotel => {
      if (hotel.id !== hotelId) return hotel;
      const reviews = [...(hotel.reviews || []), review];
      return { ...hotel, reviews };
    });
    syncHotels(newHotels);
    if (String(activeHotel?.id) === String(hotelId)) setActiveHotel(newHotels.find(hotel => String(hotel.id) === String(hotelId)));
    logAction('Новый отзыв', `${currentUser.name} оставил отзыв об отеле ${activeHotel?.name || hotelId}`, 'СИСТЕМА', currentUser.id);
    pushToast('Отзыв отправлен на проверку модератору');
    return true;
  };

  const moderateReview = async (hotelId, reviewId, status) => {
    if (role !== 'admin') {
      pushToast('Модерировать отзывы может только администратор');
      return false;
    }
    if (!['published', 'rejected'].includes(status)) {
      pushToast('Неизвестный статус отзыва');
      return false;
    }
    const hotel = hotels.find(item => item.id === hotelId);
    if (!hotel?.reviews?.some(review => review.id === reviewId)) {
      pushToast('Отзыв не найден');
      return false;
    }
    if (backendMode === 'backend') {
      return (async () => {
        try {
          await apiRequest(`/api/reviews/${encodeURIComponent(reviewId)}`, {
            method: 'PATCH',
            body: JSON.stringify({ action: 'moderate', status })
          });
          await refreshBackendCatalog();
          await refreshBackendAudit();
          pushToast(status === 'published' ? 'Отзыв опубликован' : 'Отзыв отклонён');
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    const newHotels = hotels.map(item => {
      if (item.id !== hotelId) return item;
      const reviews = item.reviews.map(review =>
        review.id === reviewId ? { ...review, status } : review
      );
      return { ...item, reviews, rating: getReviewAverage(reviews) };
    });
    syncHotels(newHotels);
    if (activeHotel?.id === hotelId) setActiveHotel(newHotels.find(item => item.id === hotelId));
    logAction(
      status === 'published' ? 'Публикация отзыва' : 'Отклонение отзыва',
      `Отзыв ${reviewId} ${status === 'published' ? 'опубликован' : 'отклонён'}`,
      'МОДЕРАЦИЯ'
    );
    pushToast(status === 'published' ? 'Отзыв опубликован' : 'Отзыв отклонён');
    return true;
  };

  const deleteReview = async (hotelId, reviewId) => {
    if (role !== 'admin') {
      pushToast('Удалять отзывы может только администратор');
      return;
    }
    const hotel = hotels.find(item => item.id === hotelId);
    if (!hotel?.reviews?.some(review => review.id === reviewId)) {
      pushToast('Отзыв не найден');
      return;
    }
    if (backendMode === 'backend') {
      return (async () => {
        try {
          await apiRequest(`/api/reviews/${encodeURIComponent(reviewId)}`, { method: 'DELETE' });
          await refreshBackendCatalog();
          await refreshBackendAudit();
          pushToast('Отзыв удалён');
        } catch (error) {
          pushToast(error.message);
        }
      })();
    }
    const newHotels = hotels.map(h => {
      if (h.id === hotelId) {
        const reviews = (h.reviews || []).filter(r => r.id !== reviewId);
        return { ...h, reviews, rating: getReviewAverage(reviews) };
      }
      return h;
    });
    syncHotels(newHotels);
    if (activeHotel?.id === hotelId) setActiveHotel(newHotels.find(h => h.id === hotelId));
    logAction('Удаление отзыва', `Отзыв удален модератором (Отель ID: ${hotelId})`, 'МОДЕРАЦИЯ');
    pushToast('Отзыв удален');
  };

  const replyToReview = async (hotelId, reviewId) => {
    if (role !== 'admin') {
      pushToast('Отвечать на отзывы может только администратор');
      return;
    }
    const reply = String(adminReplyText[reviewId] || '').trim();
    if (!reply) {
      pushToast('Введите текст ответа');
      return;
    }
    const hotel = hotels.find(item => item.id === hotelId);
    if (!hotel?.reviews?.some(review => review.id === reviewId)) {
      pushToast('Отзыв не найден');
      return;
    }
    if (backendMode === 'backend') {
      return (async () => {
        try {
          await apiRequest(`/api/reviews/${encodeURIComponent(reviewId)}`, {
            method: 'PATCH',
            body: JSON.stringify({ action: 'reply', text: reply })
          });
          await refreshBackendCatalog();
          await refreshBackendAudit();
          setAdminReplyText({ ...adminReplyText, [reviewId]: '' });
          pushToast('Ответ опубликован');
        } catch (error) {
          pushToast(error.message);
        }
      })();
    }
    const newHotels = hotels.map(h => {
      if (h.id === hotelId) {
        return {
          ...h, reviews: (h.reviews || []).map(r => r.id === reviewId ? { ...r, adminReply: reply } : r)
        };
      }
      return h;
    });
    syncHotels(newHotels);
    if(activeHotel?.id === hotelId) setActiveHotel(newHotels.find(h => h.id === hotelId));
    setAdminReplyText({...adminReplyText, [reviewId]: ''});
    logAction('Ответ на отзыв', `Администратор ответил на отзыв в ${hotelId}`, 'МОДЕРАЦИЯ');
    pushToast('Ответ опубликован');
  };

  const likeReview = async (hotelId, reviewId) => {
    if (backendMode === 'backend') {
      if (!currentUser) {
        pushToast('Войдите в аккаунт, чтобы отметить отзыв');
        navigateToTab('profile');
        return false;
      }
      return (async () => {
        try {
          const data = await apiRequest(`/api/reviews/${encodeURIComponent(reviewId)}/like`, { method: 'POST' });
          if (!data.liked) {
            pushToast(data.message);
            return false;
          }
          await refreshBackendCatalog();
          return true;
        } catch (error) {
          pushToast(error.message);
          return false;
        }
      })();
    }
    const actorId = currentUser?.id || 'guest';
    let alreadyLiked = false;
    const newHotels = hotels.map(h => {
      if (h.id === hotelId) return {
        ...h,
        reviews: h.reviews.map(r => {
          if (r.id !== reviewId || !getPublishedReviews([r]).length) return r;
          const likedBy = r.likedBy || [];
          if (likedBy.includes(actorId)) {
            alreadyLiked = true;
            return r;
          }
          return { ...r, likes: (Number(r.likes) || 0) + 1, likedBy: [...likedBy, actorId] };
        })
      };
      return h;
    });
    if (alreadyLiked) {
      pushToast('Вы уже отметили этот отзыв');
      return;
    }
    syncHotels(newHotels);
    if(activeHotel?.id === hotelId) setActiveHotel(newHotels.find(h => h.id === hotelId));
  };


  if (!mounted || backendMode === 'checking') {
    return (
      <div className="min-h-screen bg-slate-50 p-4 sm:p-8" role="status" aria-label="Загружаем каталог отелей">
        <div className="mx-auto max-w-7xl animate-pulse space-y-6">
          <div className="h-16 rounded-2xl bg-white" />
          <div className="h-56 rounded-3xl bg-indigo-200" />
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map(item => (
              <div key={item} className="overflow-hidden rounded-3xl bg-white">
                <div className="h-56 bg-slate-200" />
                <div className="space-y-3 p-5">
                  <div className="h-4 w-1/3 rounded bg-slate-200" />
                  <div className="h-6 w-2/3 rounded bg-slate-200" />
                  <div className="h-4 w-full rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // -- ЛОГИКА ФИЛЬТРАЦИИ КАТАЛОГА --
  const filteredCatalog = hotels.filter(h => {
    const countryDestination = findDestinationCountry(destinationDirectory, h.country);
    const cityDestination = countryDestination
      ? findDestinationCity(destinationDirectory, countryDestination.name, h.city)
      : null;
    const destinationAliases = [
      ...(countryDestination?.aliases || []),
      ...(cityDestination?.aliases || [])
    ].join(' ');
    const searchableText = [
      h.name,
      h.city,
      h.country,
      h.locationDescription || '',
      destinationAliases,
      ...(h.demoMealPlans || getDemoMealPlans(h.country)),
      ...(h.demoTourServices || getDemoTourServices(h))
    ].join(' ').toLowerCase();
    const matchesSearch = searchableText.includes(search.trim().toLowerCase());
    const matchesDestination = !appliedDestination
      || searchableText.includes(appliedDestination.toLowerCase());
    const matchesCountry = filterCountry === 'ALL' || h.country === filterCountry;
    const matchesCity = filterCity === 'ALL' || h.city === filterCity;
    const matchesMeal = filterMeal === 'ALL' || mealPlansMatch(h, filterMeal);
    const matchesFavorite = !favoritesOnly || favorites.includes(h.id);
    const matchesPrice = h.price <= maxPrice;
    const demoServices = (h.demoTourServices || getDemoTourServices(h)).join(' ');
    const matchesQuickFilters = quickFilters.every(filter => {
      if (filter === 'beach') return /пляж|побереж|лагун|остров/i.test(`${h.beach} ${h.locationDescription || ''}`);
      if (filter === 'pool') return (h.amenities || []).some(amenity => /бассейн/i.test(amenity));
      if (filter === 'breakfast') return [...(h.demoMealPlans || getDemoMealPlans(h.country)), ...(h.mealPlans || []), h.meal].some(meal => /завтрак|breakfast|полупансион|полный пансион|bb|hb|fb/i.test(meal));
      if (filter === 'wifi') return /wi-?fi/i.test(demoServices);
      if (filter === 'cleaning') return /уборк|housekeep|cleaning/i.test(demoServices);
      if (filter === 'transfer') return /трансфер|transfer/i.test(demoServices);
      if (filter === 'budget') return h.price <= 1000000;
      return true;
    });
    return h.status !== 'archived' && matchesSearch && matchesDestination && matchesCountry && matchesCity && matchesMeal && matchesFavorite && matchesPrice && matchesQuickFilters;
  }).sort((a, b) => {
    if (sortOrder === 'price-asc') return a.price - b.price;
    if (sortOrder === 'price-desc') return b.price - a.price;
    return 0;
  });
  const favoriteHotels = hotels.filter(hotel => favorites.includes(hotel.id));
  const recentlyViewedHotels = recentlyViewedIds
    .map(id => hotels.find(hotel => hotel.id === id))
    .filter(Boolean);
  const comparedHotels = compareIds
    .map(id => hotels.find(hotel => hotel.id === id))
    .filter(Boolean);

  const filteredLogs = logs.filter(l => logFilter === 'ALL' || l.type === logFilter);
  const allReviews = hotels.flatMap(h => (h.reviews || []).map(r => ({
    ...r,
    status: r.status || 'published',
    hotelName: h.name,
    hotelId: h.id
  })));
  const pendingBookingInvitations = backendMode === 'backend'
    ? backendPendingInvitations
    : backendMode === 'demo' && role === 'user' && currentUser
    ? bookings.flatMap(booking => (booking.shareInvites || [])
      .filter(invite => invite.status === 'pending'
        && !['cancelled_demo', 'rejected_demo'].includes(booking.status)
        && phonesMatch(invite.phone, currentUser.phone))
      .map(invite => ({ booking, invite })))
    : [];
  const sharedTrips = backendMode === 'backend' && currentUser
    ? bookings.flatMap(booking => (booking.shareInvites || [])
      .filter(invite => invite.status === 'accepted' && invite.acceptedByUserId === currentUser.id)
      .map(invite => ({ booking, invite })))
    : backendMode === 'demo' && role === 'user' && currentUser
    ? bookings.flatMap(booking => (booking.shareInvites || [])
      .filter(invite => invite.status === 'accepted' && invite.acceptedByUserId === currentUser.id)
      .map(invite => ({ booking, invite })))
    : [];
  const app = {
    role, backendMode, backendAuthMethod, backendError, activeTab, setActiveTab: navigateToTab, hotels, favorites, bookings, users, touristUsers, currentUser,
    travelerDetails, setTravelerDetails, pendingBookingInvitations, sharedTrips,
    respondToBookingInvite, manageBookingInvite,
    destinationDirectory, addDestinationCountry, addDestinationCity,
    switchAccount, loginWithPhone, registerAccount, updateCurrentProfile, deleteCurrentAccount,
    requestPhoneCode, verifyPhoneCode, verifyEmailCode, logoutBackend, loginWithCredentials, registerWithCredentials,
    search, setSearch, filterCountry, setFilterCountry, filterCity, setFilterCity,
    filterMeal, setFilterMeal, favoritesOnly, setFavoritesOnly, maxPrice, setMaxPrice, sortOrder, setSortOrder,
    quickFilters, setQuickFilters,
    destinationQuery, setDestinationQuery, checkInDate, setCheckInDate,
    checkOutDate, setCheckOutDate, adults, children, updateGuestCounts,
    appliedDestination, setAppliedDestination, handleCatalogSearch,
    toast, activeHotel, setActiveHotel, createdBookingId, openHotel, closeHotel, pushToast,
    modalTab, setModalTab: changeModalTab, tinderIndex, setTinderIndex, adminReplyText, setAdminReplyText,
    logFilter, setLogFilter, tourConfig, setTourConfig, checkoutStep, setCheckoutStep: changeCheckoutStep,
    bulkConfig, setBulkConfig, lastBulkPriceChange, undoBulkPrice, editingHotelId, setEditingHotelId, hotelForm, setHotelForm,
    COUNTRIES, CITIES, MEAL_TYPES, formatMoney, filteredCatalog, favoriteHotels, favoriteNotes,
    recentlyViewedHotels, comparedHotels, compareIds, filteredLogs, allReviews,
    pushToast, toggleFav, clearFavorites, clearRecentlyViewed, updateFavoriteNote, toggleCompare, clearCompare,
    resetFilters, confirmBooking, cancelBooking, restoreBooking, setBookingStatus, applyBulkPrice, handleSaveHotel, handleEditHotel,
    syncHotels, setHotelArchived, logAction, toggleBlockUser, updateTouristUserName, deleteReview, moderateReview, replyToReview, likeReview, submitReview,
    togglePriceAlert, isPriceAlertEnabled, promotions, customPromos, createPromo, deletePromo
  };

  const activePriceAlerts = getPriceAlerts();

  return (
    <div className="app-shell min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-300">
      <Head><title>Astana Premium Travel | App</title></Head>
      {role === 'user' && <PromoBar />}

      {/* HEADER */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/80 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
          <button type="button" aria-label="На главную" className="flex shrink-0 items-center gap-2 text-left" onClick={() => navigateToTab(role === 'admin' ? 'admin-dash' : 'catalog')}>
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-indigo-900 font-bold text-white shadow-lg shadow-indigo-950/15 sm:h-10 sm:w-10">
              <Plane className="w-5 h-5" />
            </div>
            <div className="hidden min-w-0 sm:block">
              <h1 className="text-sm font-black leading-none tracking-tight text-indigo-700 sm:text-base">ASTANA TRAVEL</h1>
              <span className="mt-1 block text-[9px] font-bold tracking-[0.12em] text-slate-500">TRAVEL STUDIO · NQZ</span>
            </div>
          </button>

          <nav aria-label="Основная навигация" className="flex min-w-0 items-center justify-end gap-1 sm:gap-2">
            <label className="sr-only" htmlFor="mobile-navigation">Навигация</label>
            <select
              id="mobile-navigation"
              value={activeTab}
              onChange={event => navigateToTab(event.target.value)}
              className={`${role === 'user' ? 'hidden' : 'lg:hidden'} w-[7.1rem] shrink-0 rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800 sm:w-auto sm:max-w-36 sm:text-xs`}
            >
              {role === 'user' ? (
                <>
                  <option value="catalog">Каталог</option>
                  <option value="favorites">Избранное</option>
                  <option value="trip-finder">Подбор тура</option>
                  <option value="shared-trips">Выбрать вместе</option>
                  <option value="my-trips">Мои поездки</option>
                  <option value="compare">Сравнение ({compareIds.length})</option>
                  <option value="recent">Недавно смотрели</option>
                  <option value="profile">{currentUser ? `Кабинет (${currentUser.name.split(' ')[0]})` : 'Войти'}</option>
                  <option value="support">Поддержка</option>
                </>
              ) : activeTab.startsWith('admin-') ? (
                <>
                  <option value="admin-dash">Дашборд</option>
                  <option value="admin-bookings">Заявки и брони</option>
                  <option value="admin-hotels">Управление отелями</option>
                  <option value="admin-crm">CRM и пользователи</option>
                  <option value="admin-mod">Модерация</option>
                  <option value="admin-promos">Промокоды</option>
                  <option value="admin-support">Поддержка</option>
                  <option disabled>Пользовательская часть</option>
                  <option value="catalog">Выбор туров</option>
                </>
              ) : (
                <>
                  <option value="catalog">Выбор туров</option>
                  <option value="favorites">Избранное</option>
                  <option value="trip-finder">Подбор тура</option>
                  <option value="compare">Сравнение ({compareIds.length})</option>
                  <option value="recent">Недавно смотрели</option>
                  <option value="profile">{currentUser ? `Кабинет (${currentUser.name.split(' ')[0]})` : 'Войти'}</option>
                  <option value="shared-trips">Выбрать вместе</option>
                  <option value="my-trips">Мои поездки</option>
                  <option value="support">Поддержка</option>
                  <option disabled>Админ-панель</option>
                  <option value="admin-dash">Открыть админ-панель</option>
                </>
              )}
            </select>
            {role === 'user' || !activeTab.startsWith('admin-') ? (
              <>
                <button onClick={() => navigateToTab('catalog')} className={`hidden lg:block rounded-xl px-3 py-2 text-xs font-bold transition ${activeTab==='catalog'?'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Каталог</button>
                <button onClick={() => navigateToTab('favorites')} aria-label="Избранное" className={`hidden lg:flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition ${activeTab==='favorites'?'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                  <Heart className="w-4 h-4" />
                  <span className="hidden md:inline">Избранное</span>
                  {favorites.length > 0 && <span className="text-xs">{favorites.length}</span>}
                </button>
                <button onClick={() => navigateToTab('trip-finder')} className={`hidden lg:block rounded-xl px-3 py-2 text-xs font-bold transition ${activeTab==='trip-finder'?'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Подбор тура</button>
                <button onClick={() => navigateToTab('shared-trips')} className={`hidden lg:block rounded-xl px-3 py-2 text-xs font-bold transition ${activeTab==='shared-trips'?'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Вместе</button>
                <button onClick={() => navigateToTab('my-trips')} className={`hidden lg:block rounded-xl px-3 py-2 text-xs font-bold transition ${activeTab==='my-trips'?'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Мои поездки</button>
                <button onClick={() => navigateToTab('compare')} className={`hidden xl:block rounded-xl px-3 py-2 text-xs font-bold transition ${activeTab==='compare'?'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Сравнение ({compareIds.length})</button>
                <button onClick={() => navigateToTab('recent')} className={`hidden xl:block rounded-xl px-3 py-2 text-xs font-bold transition ${activeTab==='recent'?'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Недавно смотрели</button>
                <button onClick={() => navigateToTab('profile')} className={`hidden lg:flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${activeTab==='profile'?'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}><User className="h-4 w-4"/> {currentUser ? currentUser.name.split(' ')[0] : 'Войти'}</button>
                <button onClick={() => navigateToTab('support')} aria-label="Поддержка" title="Поддержка" className={`hidden lg:grid h-9 w-9 place-items-center rounded-xl transition ${activeTab==='support'?'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}><LifeBuoy className="h-4 w-4" /></button>
                {role === 'admin' && (
                  <button onClick={() => navigateToTab('admin-dash')} className="hidden rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700 xl:block">
                    Админ-панель
                  </button>
                )}
              </>
            ) : (
              <>
                <button onClick={() => navigateToTab('admin-dash')} className={`hidden lg:block rounded-xl px-2.5 py-2 text-xs font-bold ${activeTab==='admin-dash'?'bg-indigo-700 text-white':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Обзор</button>
                <button onClick={() => navigateToTab('admin-bookings')} className={`hidden lg:block rounded-xl px-2.5 py-2 text-xs font-bold ${activeTab==='admin-bookings'?'bg-indigo-700 text-white':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Заявки</button>
                <button onClick={() => navigateToTab('admin-hotels')} className={`hidden lg:block rounded-xl px-2.5 py-2 text-xs font-bold ${activeTab==='admin-hotels'?'bg-indigo-700 text-white':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Каталог</button>
                <button onClick={() => navigateToTab('admin-crm')} className={`hidden lg:block rounded-xl px-2.5 py-2 text-xs font-bold ${activeTab==='admin-crm'?'bg-indigo-700 text-white':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Клиенты</button>
                <button onClick={() => navigateToTab('admin-mod')} className={`hidden lg:block rounded-xl px-2.5 py-2 text-xs font-bold ${activeTab==='admin-mod'?'bg-indigo-700 text-white':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Отзывы</button>
                <button onClick={() => navigateToTab('admin-promos')} className={`hidden lg:block rounded-xl px-2.5 py-2 text-xs font-bold ${activeTab==='admin-promos'?'bg-indigo-700 text-white':'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>Промокоды</button>
                <span aria-hidden="true" className="mx-1 hidden h-7 border-l border-slate-300 xl:block dark:border-slate-700" />
                <button onClick={() => navigateToTab('catalog')} className="hidden rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-bold text-indigo-700 hover:bg-indigo-100 xl:block dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300">
                  Пользовательская часть
                </button>
              </>
            )}
            
            {/* СМЕНА РОЛЕЙ И ТЕМЫ */}
            <div className="flex items-center gap-2 pl-4 border-l border-slate-200 dark:border-slate-700 ml-2">
              {backendMode === 'demo' ? (
                <button onClick={handleRoleSwitch} aria-label={`Режим сайта: ${role === 'admin' ? 'администратор' : 'пользователь'}. Нажмите, чтобы переключить`} className={`hidden rounded-xl border px-3 py-2 text-[10px] font-black uppercase transition-colors xl:flex xl:items-center xl:gap-1 ${role === 'admin' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                  {role === 'admin' ? <ShieldAlert className="w-4 h-4" /> : <Users className="w-4 h-4" />}
                  {role === 'admin' ? 'Режим: Администратор' : 'Режим: Пользователь'}
                </button>
              ) : backendMode === 'backend' ? (
                backendUser?.role === 'admin' ? (
                  <button
                    type="button"
                    onClick={handleRoleSwitch}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-black uppercase text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    {role === 'admin' ? 'Админ · в режим туриста' : 'Турист · открыть админку'}
                  </button>
                ) : (
                  <span className="hidden rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-black uppercase text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 sm:inline-flex">
                      {currentUser ? 'Аккаунт подтверждён' : 'Вход'}
                  </span>
                )
              ) : (
                  <span className="hidden rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-black uppercase text-amber-700 sm:inline-flex">Backend не настроен</span>
              )}
              {role === 'user' && (
                <button
                  type="button"
                  onClick={() => navigateToTab('profile')}
                  aria-label={`Уведомления: ${activePriceAlerts.length} слежений`}
                  className="relative p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  <Bell className="w-4 h-4" />
                  {activePriceAlerts.length > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[9px] font-black text-white">
                      {activePriceAlerts.length}
                    </span>
                  )}
                </button>
              )}
              <button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label={theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему'} className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </button>
            </div>
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex="-1" className="flex-grow w-full max-w-7xl mx-auto p-4 sm:p-6">
        <details className={`mb-5 rounded-xl border px-3 py-2 text-xs ${backendMode === 'backend' ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100' : 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100'}`}>
          <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{backendMode === 'backend' ? 'Аккаунт и заявки защищены' : backendMode === 'unavailable' ? 'Backend недоступен' : 'Демо-режим'} · нажмите для подробностей</span>
          </summary>
          <span className="mt-2 block pl-6 leading-relaxed">
            {backendMode === 'backend'
              ? 'Сервер включён: аккаунты и заявки сохраняются. Каталог, цены, наличие и оплата пока демонстрационные.'
              : backendMode === 'unavailable'
                ? `Backend недоступен: ${backendError || 'проверьте DATABASE_URL и миграции'}. В production демо-вход и переключение роли отключены.`
                : 'Демо-режим: данные сохраняются в этом браузере. Цены, наличие и оплата не подключены.'}
          </span>
        </details>
        {/* === РЕЖИМ ТУРИСТА (B2C) === */}
        <div key={`${role}:${activeTab}`} className="page-transition">
          {role === 'admin' && activeTab.startsWith('admin-')
            ? <AdminWorkspace app={app} />
            : <UserWorkspace app={app} />}
        </div>

      </main>

      {role === 'user' && (
        <nav aria-label="Быстрая навигация" className="fixed inset-x-2 bottom-3 z-40 grid grid-cols-7 rounded-2xl border border-white/60 bg-white/95 p-1 shadow-2xl backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/95 lg:hidden">
          {[
            { tab: 'catalog', label: 'Поиск', icon: Plane },
            { tab: 'trip-finder', label: 'Подбор', icon: Sparkles },
            { tab: 'shared-trips', label: 'Вместе', icon: Users },
            { tab: 'my-trips', label: 'Поездки', icon: CalendarDays },
            { tab: 'favorites', label: 'Избранное', icon: Heart },
            { tab: 'profile', label: 'Кабинет', icon: User },
            { tab: 'support', label: 'Помощь', icon: LifeBuoy }
          ].map(({ tab, label, icon: Icon }) => (
            <button
              key={tab}
              type="button"
              onClick={() => navigateToTab(tab)}
              className={`flex min-h-14 flex-col items-center justify-center rounded-xl text-[10px] font-bold ${
                activeTab === tab
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-500 dark:text-slate-300'
              }`}
            >
              <Icon className={`mb-1 h-4 w-4 ${tab === 'favorites' && activeTab === tab ? 'fill-current' : ''}`} />
              {label}
            </button>
          ))}
        </nav>
      )}

      {/* === МОДАЛЬНОЕ ОКНО ОТЕЛЯ (ИНФО И ОТЗЫВЫ) === */}
      <HotelBookingModal app={app} />

      {/* TOAST ALERTS */}
      {toast && (
        <div role="status" aria-live="polite" className="fixed bottom-6 right-6 z-[100] flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-bold text-white shadow-2xl animate-in slide-in-from-bottom-5 dark:bg-white dark:text-slate-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-400"/>
          {toast}
        </div>
      )}
    </div>
  );
}