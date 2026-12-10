import { useEffect, useState } from 'react';
import {
  AlertTriangle, Download, Edit3, LogIn, LogOut, MessageSquare, Share2,
  PlusCircle, ShoppingBag, Star, UserCheck, UserPlus
} from 'lucide-react';
import { getBookingStatusLabel } from '../../utils/booking';
import TravelPerks from './TravelPerks';

const CANCELLATION_REASONS = [
  { value: 'changed_plans', label: 'Изменились планы' },
  { value: 'wrong_dates', label: 'Ошибка в датах или данных' },
  { value: 'found_another', label: 'Нашёл другой вариант' },
  { value: 'price', label: 'Не подходит цена' },
  { value: 'other', label: 'Другая причина' }
];

const formatDateTime = value => {
  if (!value) return 'Дата не указана';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('ru-RU');
};

const INVITE_STATUS_LABELS = {
  pending: 'Ожидает принятия',
  accepted: 'Принято',
  declined: 'Отклонено',
  revoked: 'Доступ отозван'
};

const maskPhone = value => {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : 'телефон скрыт';
};

export default function AccountWorkspace({ app }) {
  const {
    currentUser, touristUsers, switchAccount, loginWithPhone,
    registerAccount, updateCurrentProfile, deleteCurrentAccount, bookings, hotels,
    favorites, favoriteNotes, compareIds, recentlyViewedHotels,
    formatMoney, cancelBooking, openHotel, setActiveTab,
    pendingBookingInvitations = [], sharedTrips = [], respondToBookingInvite, manageBookingInvite,
    backendMode, backendError, requestPhoneCode, verifyPhoneCode, logoutBackend,
    loginWithCredentials, registerWithCredentials, requestPasswordReset, confirmPasswordReset,
    backendAuthMethod = 'email'
  } = app;

  const [authTab, setAuthTab] = useState('login');
  const [loginMethod, setLoginMethod] = useState('email');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginPhone, setLoginPhone] = useState('');
  const [regForm, setRegForm] = useState({ name: '', phone: '', email: '', password: '' });
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', phone: '', email: '' });
  const [cancellationBookingId, setCancellationBookingId] = useState(null);
  const [cancellationReason, setCancellationReason] = useState(CANCELLATION_REASONS[0].value);
  const [cancellationNote, setCancellationNote] = useState('');
  const [authChallenge, setAuthChallenge] = useState(null);
  const [smsDelivery, setSmsDelivery] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [resetMode, setResetMode] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetChallenge, setResetChallenge] = useState(null);
  const [resetCode, setResetCode] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [pendingEmailPassword, setPendingEmailPassword] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setResendCooldown(current => Math.max(0, current - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    setLoginMethod(backendAuthMethod === 'sms' ? 'sms' : 'email');
  }, [backendAuthMethod]);

  useEffect(() => {
    if (currentUser) {
      setEditForm({
        name: currentUser.name || '',
        phone: currentUser.phone || '',
        email: currentUser.email || ''
      });
      setIsEditingProfile(false);
      setShowCreateForm(false);
    }
  }, [currentUser?.id, currentUser?.name, currentUser?.phone, currentUser?.email]);

  const currentUserBookings = currentUser
    ? bookings.filter(booking => booking.user?.id === currentUser.id)
    : [];

  const currentUserReviews = currentUser
    ? hotels.flatMap(hotel =>
        (hotel.reviews || [])
          .filter(review => review.userId === currentUser.id)
          .map(review => ({ ...review, hotel }))
      )
    : [];
  const activeDemoValue = currentUserBookings
    .filter(booking => ['pending_demo', 'confirmed_demo'].includes(booking.status))
    .reduce((sum, booking) => sum + (Number(booking.price) || 0), 0);

  const handleLoginSubmit = async event => {
    event.preventDefault();
    if (backendMode === 'backend' && backendAuthMethod === 'sms') {
      const challenge = await requestPhoneCode({ phone: loginPhone, intent: 'login' });
      if (challenge) {
        setAuthChallenge({ ...challenge, intent: 'login' });
        setSmsDelivery(challenge.delivery);
      }
    } else if (backendMode === 'backend' && loginMethod === 'email') {
      const challenge = await loginWithCredentials({ email: loginEmail, password: loginPassword });
      if (challenge?.verificationRequired) {
        setAuthChallenge({ ...challenge, intent: 'login' });
        setSmsDelivery(challenge.delivery);
        setPendingEmailPassword(loginPassword);
        setResendCooldown(60);
        setLoginEmail('');
        setLoginPassword('');
      }
    } else if (backendMode === 'backend') {
      const challenge = await requestPhoneCode({ phone: loginPhone, intent: 'login' });
      if (challenge) {
        setAuthChallenge({ ...challenge, intent: 'login' });
        setSmsDelivery(challenge.delivery);
      }
    } else if (backendMode === 'demo' && loginWithPhone(loginPhone)) {
      setLoginPhone('');
    }
  };

  const handleRegisterSubmit = async event => {
    event.preventDefault();
    if (backendMode === 'backend' && backendAuthMethod === 'sms') {
      const challenge = await requestPhoneCode({ phone: regForm.phone, intent: 'register' });
      if (challenge) {
        setAuthChallenge({ ...challenge, intent: 'register' });
        setSmsDelivery(challenge.delivery);
      }
    } else if (backendMode === 'backend') {
      const challenge = await registerWithCredentials(regForm);
      if (challenge?.verificationRequired) {
        setAuthChallenge({ ...challenge, intent: 'register' });
        setSmsDelivery(challenge.delivery);
        setPendingEmailPassword(regForm.password);
        setResendCooldown(60);
      }
    } else if (backendMode === 'backend-sms') {
      const challenge = await requestPhoneCode({ phone: regForm.phone, intent: 'register' });
      if (challenge) {
        setAuthChallenge({ ...challenge, intent: 'register' });
        setSmsDelivery(challenge.delivery);
      }
    } else if (backendMode === 'demo' && registerAccount(regForm)) {
      setRegForm({ name: '', phone: '', email: '' });
      setShowCreateForm(false);
    }
  };

  const handleVerificationSubmit = async event => {
    event.preventDefault();
    const success = authChallenge.email
      ? await app.verifyEmailCode({
          email: authChallenge.email,
          code: verificationCode,
          intent: authChallenge.intent
        })
      : await verifyPhoneCode({
          phone: authChallenge.phone,
          code: verificationCode,
          intent: authChallenge.intent,
          ...(authChallenge.intent === 'register' ? { name: regForm.name, email: regForm.email } : {})
        });
    if (success) {
      setAuthChallenge(null);
      setVerificationCode('');
      setPendingEmailPassword('');
      setResendCooldown(0);
      setLoginPhone('');
      setRegForm({ name: '', phone: '', email: '', password: '' });
      setSmsDelivery('');
      setShowCreateForm(false);
    }
  };

  const clearPasswordReset = () => {
    setResetMode('');
    setResetChallenge(null);
    setResetCode('');
    setResetPassword('');
    setResetConfirmPassword('');
    setResetError('');
  };

  const handleResetRequestSubmit = async event => {
    event.preventDefault();
    setResetError('');
    const challenge = await requestPasswordReset?.({ email: resetEmail });
    if (challenge?.resetRequired) {
      setResetChallenge(challenge);
      setResetMode('confirm');
      setResendCooldown(60);
    }
  };

  const handleResetConfirmSubmit = async event => {
    event.preventDefault();
    setResetError('');
    if (resetPassword !== resetConfirmPassword) {
      setResetError('Пароли не совпадают');
      return;
    }
    const success = await confirmPasswordReset?.({
      email: resetChallenge.email,
      code: resetCode,
      newPassword: resetPassword
    });
    if (success) {
      clearPasswordReset();
      setResetEmail('');
      setLoginEmail('');
      setLoginPassword('');
    }
  };

  const handleProfileSave = async event => {
    event.preventDefault();
    if (await updateCurrentProfile(editForm)) {
      setIsEditingProfile(false);
    }
  };

  const downloadBookings = () => {
    const date = new Date().toISOString().slice(0, 10);
    app.downloadBookings?.(currentUserBookings, `astana-travel-bookings-${date}.csv`);
  };

  const printVoucher = booking => {
    const popup = window.open('', '_blank', 'width=720,height=860');
    if (!popup) {
      pushToast('Разрешите всплывающие окна, чтобы распечатать ваучер');
      return;
    }
    const escapeHtml = value => String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    const code = booking.voucher?.code || `AT-${String(booking.id).replace(/-/g, '').slice(0, 12).toUpperCase()}`;
    const travelersHtml = (booking.travelers || [])
      .map(person => `<li>${escapeHtml(person.name)} (${person.type === 'child' ? 'ребёнок' : 'взрослый'})</li>`)
      .join('');
    popup.document.write(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Ваучер ${escapeHtml(code)}</title><style>body{font-family:Arial,sans-serif;padding:32px;color:#0f172a;max-width:680px;margin:auto}.box{border:1px solid #cbd5e1;border-radius:16px;padding:24px}.tag{display:inline-block;padding:6px 12px;border-radius:999px;background:#eef2ff;color:#3730a3;font-weight:bold;font-size:12px}h1{margin:12px 0 4px;font-size:22px}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:14px}.note{margin-top:18px;font-size:12px;color:#64748b}@media print{button{display:none}}</style></head><body><div class="box"><span class="tag">ASTANA TRAVEL · ${escapeHtml(code)}</span><h1>${escapeHtml(booking.hotel?.name || 'Отель')}</h1><p style="color:#475569;margin-top:0">${escapeHtml(booking.hotel?.country || '')}${booking.hotel?.city ? `, ${escapeHtml(booking.hotel.city)}` : ''}</p><div class="row"><span>Статус</span><strong>${escapeHtml(getBookingStatusLabel(booking.status))}</strong></div><div class="row"><span>Даты</span><strong>${escapeHtml(booking.trip?.departureDate || '—')} — ${escapeHtml(booking.trip?.checkOutDate || '—')} (${escapeHtml(booking.trip?.nights || 0)} ноч.)</strong></div><div class="row"><span>Гости</span><strong>${escapeHtml(booking.trip?.adults || 0)} взр., ${escapeHtml(booking.trip?.children || 0)} дет.</strong></div><div class="row"><span>Стоимость (демо)</span><strong>${escapeHtml(formatMoney(booking.price))} ₸</strong></div><div class="row"><span>Покупатель</span><strong>${escapeHtml(booking.user?.name || currentUser?.name || '')}</strong></div>${travelersHtml ? `<h3 style="margin:16px 0 6px;font-size:14px">Участники</h3><ul style="margin:0;padding-left:18px;font-size:13px">${travelersHtml}</ul>` : ''}<p class="note">Демо-ваучер для презентации и проверки. Реальное бронирование и оплата не выполнялись.</p><button onclick="window.print()" style="margin-top:16px;padding:10px 18px;border:none;border-radius:10px;background:#4f46e5;color:#fff;font-weight:bold;cursor:pointer">Печать / Сохранить PDF</button></div></body></html>`);
    popup.document.close();
  };

  const downloadPersonalData = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      profile: currentUser,
      bookings: currentUserBookings,
      sharedTrips: sharedTrips.map(({ booking, invite }) => ({
        bookingId: booking.id,
        status: booking.status,
        hotel: {
          name: booking.hotel?.name || '',
          country: booking.hotel?.country || '',
          city: booking.hotel?.city || ''
        },
        trip: {
          departureDate: booking.trip?.departureDate || '',
          checkOutDate: booking.trip?.checkOutDate || '',
          nights: booking.trip?.nights || 0
        },
        travelers: (booking.travelers || [])
          .filter(person => invite.travelerIds?.includes(person.id))
          .map(({ name, type }) => ({ name, type }))
      })),
      reviews: currentUserReviews.map(({ hotel, ...review }) => ({
        ...review,
        hotelName: hotel.name,
        hotelId: hotel.id
      })),
      favorites,
      favoriteNotes,
      comparedHotelIds: compareIds,
      recentlyViewedHotelIds: recentlyViewedHotels.map(hotel => hotel.id)
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `astana-travel-profile-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!currentUser) {
    return (
      <div className="max-w-3xl mx-auto space-y-6 animate-in fade-in">
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-indigo-500">Личный кабинет</p>
              <h2 className="text-2xl font-black mt-1">Вход или регистрация</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {backendMode === 'backend'
                  ? backendAuthMethod === 'sms'
                    ? 'Вход и регистрация подтверждаются одноразовым кодом. Пароль не нужен.'
                    : 'Подтверждайте email кодом из письма при каждой регистрации и авторизации.'
                  : 'Войдите в профиль, чтобы сохранять демо-заявки и отзывы.'}
              </p>
            </div>
            <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 self-start">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setAuthChallenge(null);
                  setVerificationCode('');
                  clearPasswordReset();
                }}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition ${authTab === 'login' ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
              >
                Вход
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setAuthChallenge(null);
                  setVerificationCode('');
                  clearPasswordReset();
                }}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition ${authTab === 'register' ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
              >
                Регистрация
              </button>
            </div>
          </div>

          {backendMode === 'unavailable' ? (
            <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
              <p className="font-bold">Серверная авторизация пока недоступна.</p>
              <p className="mt-1 text-xs">{backendError || 'Настройте PostgreSQL и выполните миграции.'}</p>
            </div>
          ) : authChallenge ? (
            <form onSubmit={handleVerificationSubmit} className="mt-6 space-y-4">
              <p className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
                {authChallenge.email
                  ? smsDelivery === 'console'
                    ? `Локальный email-режим: код для ${authChallenge.email} выведен в консоль Next.js.`
                    : `Мы отправили код подтверждения на ${authChallenge.email}.`
                  : smsDelivery === 'console'
                    ? `Локальный код выведен в консоль Next.js для ${authChallenge.phone}.`
                    : smsDelivery === 'telegram'
                      ? 'Откройте бота в Telegram, чтобы получить код. Ссылка действует 5 минут.'
                      : `Введите шестизначный код, отправленный на ${authChallenge.phone}.`}
              </p>
              {smsDelivery === 'telegram' && authChallenge.telegramUrl && (
                <a
                  href={authChallenge.telegramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex rounded-xl bg-sky-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-sky-700"
                >
                  Открыть Telegram и получить код
                </a>
              )}
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                {authChallenge.email ? 'Код из письма' : 'Код подтверждения'}
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={verificationCode}
                  onChange={event => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-lg tracking-[0.35em] dark:border-slate-700 dark:bg-slate-950"
                  placeholder="••••••"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-indigo-700">
                  {authChallenge.email ? 'Подтвердить email и войти' : 'Подтвердить телефон'}
                </button>
                {authChallenge.email && pendingEmailPassword && (
                  <button
                    type="button"
                    disabled={resendCooldown > 0}
                    onClick={async () => {
                      const resent = await loginWithCredentials({ email: authChallenge.email, password: pendingEmailPassword });
                      if (resent?.verificationRequired) {
                        setSmsDelivery(resent.delivery);
                        setResendCooldown(60);
                        pushToast('Новый код отправлен на почту');
                      }
                    }}
                    className="rounded-xl border border-indigo-200 px-4 py-3 text-sm font-bold text-indigo-700 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300"
                  >
                    {resendCooldown > 0 ? `Отправить повторно (${resendCooldown}с)` : 'Отправить код повторно'}
                  </button>
                )}
                <button type="button" onClick={() => {
                  setAuthChallenge(null);
                  setVerificationCode('');
                }} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold dark:border-slate-700">
                  Изменить данные
                </button>
              </div>
            </form>
          ) : authTab === 'login' && resetMode === 'request' ? (
            <form onSubmit={handleResetRequestSubmit} className="mt-6 space-y-4">
              <p className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
                Введите email, на который зарегистрирован аккаунт. Мы отправим шестизначный код для сброса пароля.
              </p>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Email
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={resetEmail}
                  onChange={event => setResetEmail(event.target.value)}
                  placeholder="name@example.com"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-indigo-700">
                  Отправить код сброса
                </button>
                <button type="button" onClick={clearPasswordReset} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold dark:border-slate-700">
                  Назад ко входу
                </button>
              </div>
            </form>
          ) : authTab === 'login' && resetMode === 'confirm' && resetChallenge ? (
            <form onSubmit={handleResetConfirmSubmit} className="mt-6 space-y-4">
              <p className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
                {resetChallenge.delivery === 'console'
                  ? `Локальный email-режим: код сброса для ${resetChallenge.email} выведен в консоль Next.js.`
                  : `Мы отправили код сброса пароля на ${resetChallenge.email}.`}
              </p>
              {resetError && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {resetError}
                </p>
              )}
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Код из письма
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={resetCode}
                  onChange={event => setResetCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-lg tracking-[0.35em] dark:border-slate-700 dark:bg-slate-950"
                  placeholder="••••••"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Новый пароль
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={resetPassword}
                    onChange={event => setResetPassword(event.target.value)}
                    placeholder="Минимум 8 символов"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Повторите новый пароль
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={resetConfirmPassword}
                    onChange={event => setResetConfirmPassword(event.target.value)}
                    placeholder="Повторите пароль"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-indigo-700">
                  Сохранить новый пароль
                </button>
                <button
                  type="button"
                  disabled={resendCooldown > 0}
                  onClick={async () => {
                    const resent = await requestPasswordReset?.({ email: resetChallenge.email });
                    if (resent?.resetRequired) {
                      setResetChallenge(resent);
                      setResendCooldown(60);
                      pushToast('Новый код сброса отправлен на почту');
                    }
                  }}
                  className="rounded-xl border border-indigo-200 px-4 py-3 text-sm font-bold text-indigo-700 disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300"
                >
                  {resendCooldown > 0 ? `Отправить повторно (${resendCooldown}с)` : 'Отправить код повторно'}
                </button>
                <button type="button" onClick={() => setResetMode('request')} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold dark:border-slate-700">
                  Изменить email
                </button>
                <button type="button" onClick={clearPasswordReset} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold dark:border-slate-700">
                  Назад ко входу
                </button>
              </div>
            </form>
          ) : authTab === 'login' ? (
            <div className="mt-6 space-y-4">
              {backendMode === 'backend' && backendAuthMethod !== 'sms' && (
                <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                  <button type="button" onClick={() => setLoginMethod('email')} className={`rounded-lg px-3 py-2 text-xs font-bold ${loginMethod === 'email' ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900' : 'text-slate-500'}`}>Email и пароль</button>
                  <button type="button" onClick={() => setLoginMethod('sms')} className={`rounded-lg px-3 py-2 text-xs font-bold ${loginMethod === 'sms' ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900' : 'text-slate-500'}`}>SMS-код</button>
                </div>
              )}
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {backendMode === 'backend' && backendAuthMethod !== 'sms' && loginMethod === 'email' ? (
                  <>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                      Email
                      <input type="email" required autoComplete="email" value={loginEmail} onChange={event => setLoginEmail(event.target.value)} placeholder="name@example.com" className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500" />
                    </label>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                      Пароль
                      <input type="password" required autoComplete="current-password" value={loginPassword} onChange={event => setLoginPassword(event.target.value)} placeholder="Минимум 8 символов" className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500" />
                    </label>
                  </>
                ) : (
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                    Номер телефона
                    <input type="tel" required value={loginPhone} onChange={event => setLoginPhone(event.target.value)} placeholder="+7 777 123 45 67" className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500" />
                  </label>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <button type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-6 py-3 text-sm font-bold text-white transition">
                    <LogIn className="w-4 h-4" />
                    {backendMode === 'backend'
                        ? (backendAuthMethod !== 'sms' && loginMethod === 'email' ? 'Войти по email' : 'Отправить SMS-код')
                      : 'Войти в демо-профиль'}
                  </button>
                  {backendMode === 'backend' && backendAuthMethod !== 'sms' && loginMethod === 'email' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(loginEmail);
                        setResetMode('request');
                        setResetError('');
                      }}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                    >
                      Забыли пароль?
                    </button>
                  )}
                </div>
              </form>
            </div>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Имя и фамилия
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={regForm.name}
                    onChange={event => setRegForm({ ...regForm, name: event.target.value })}
                    placeholder="Например: Айдана Нурланова"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Номер телефона
                  <input
                    type="tel"
                    required
                    value={regForm.phone}
                    onChange={event => setRegForm({ ...regForm, phone: event.target.value })}
                    placeholder="+7 707 111 22 33"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500"
                  />
                </label>
              </div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Email {backendMode === 'backend' ? '' : '(необязательно)'}
                <input
                  type="email"
                  required={backendMode === 'backend' && backendAuthMethod !== 'sms'}
                  value={regForm.email}
                  onChange={event => setRegForm({ ...regForm, email: event.target.value })}
                  placeholder="name@example.com"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500"
                />
              </label>
              {backendMode === 'backend' && backendAuthMethod !== 'sms' && (
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Пароль
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={regForm.password}
                    onChange={event => setRegForm({ ...regForm, password: event.target.value })}
                    placeholder="Минимум 8 символов"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm outline-none focus:border-indigo-500"
                  />
                </label>
              )}
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-6 py-3 text-sm font-bold text-white transition"
              >
                <UserPlus className="w-4 h-4" />
                {backendMode === 'backend'
                  ? backendAuthMethod === 'sms' ? 'Создать аккаунт по SMS-коду' : 'Создать аккаунт по email'
                  : 'Создать демо-аккаунт'}
              </button>
            </form>
          )}
        </div>

        {backendMode === 'demo' && <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-indigo-500" />
                Быстрый вход в демо-аккаунты
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Выберите готовый профиль туриста в один клик.</p>
            </div>
            <span className="text-xs font-bold text-slate-400">{touristUsers.length} профилей</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {touristUsers.map(user => (
              <button
                key={user.id}
                type="button"
                onClick={() => switchAccount(user.id)}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-left hover:border-indigo-400 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 shrink-0 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 flex items-center justify-center font-black">
                    {user.name[0]}
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate flex items-center gap-1.5">
                      {user.name}
                      {user.isBanned && (
                        <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white">Бан</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{user.phone}</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white">Войти</span>
              </button>
            ))}
          </div>
        </div>}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in">
      {currentUser.isBanned && (
        <div className="bg-rose-500 text-white p-4 rounded-2xl font-bold flex items-center gap-3">
          <AlertTriangle className="w-6 h-6 shrink-0" />
          Ваш аккаунт ограничен модератором. Вы не можете оставлять отзывы.
        </div>
      )}

      {/* КАРТОЧКА ПРОФИЛЯ */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 shrink-0 bg-indigo-100 dark:bg-indigo-900/50 rounded-full flex items-center justify-center text-2xl font-black text-indigo-600 dark:text-indigo-400">
              {currentUser.name[0]}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-bold">{currentUser.name}</h2>
                <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 px-2.5 py-0.5 text-xs font-black text-amber-700 dark:text-amber-300">
                  {backendMode === 'backend'
                    ? currentUser.role === 'admin' ? 'Администратор' : 'Телефон подтверждён'
                    : 'Демо-профиль туриста'}
                </span>
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {currentUser.phone}
                {currentUser.email ? ` • ${currentUser.email}` : ''}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Активные заявки: <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(activeDemoValue)} ₸</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditingProfile(prev => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {isEditingProfile ? 'Закрыть' : 'Редактировать'}
            </button>
            <button
              type="button"
              onClick={() => backendMode === 'backend' ? logoutBackend() : switchAccount('')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              Выйти
            </button>
            <button type="button" onClick={downloadPersonalData} className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
              Скачать мои данные
            </button>
            {(backendMode === 'demo' || currentUser.role === 'user') && (
              <button
                type="button"
                onClick={() => {
                  const message = backendMode === 'backend'
                    ? 'Удалить аккаунт, заявки и доступы к поездкам? Это действие нельзя отменить.'
                    : 'Удалить демо-профиль, его локальные заявки, отзывы и списки в этом браузере? Это действие нельзя отменить.';
                  if (window.confirm(message)) deleteCurrentAccount();
                }}
                className="rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40"
              >
                Удалить профиль
              </button>
            )}
          </div>
        </div>

        {isEditingProfile && (
          <form onSubmit={handleProfileSave} className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs font-bold text-slate-500">
              Имя
              <input
                type="text"
                required
                minLength={2}
                value={editForm.name}
                onChange={event => setEditForm({ ...editForm, name: event.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs font-bold text-slate-500">
              Телефон
              <input
                type="tel"
                required
                value={editForm.phone}
                onChange={event => setEditForm({ ...editForm, phone: event.target.value })}
                disabled={backendMode === 'backend'}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-sm text-slate-900 dark:text-white"
              />
              {backendMode === 'backend' && <span className="mt-1 block font-normal">Подтверждённый телефон нельзя изменить без повторной проверки номера.</span>}
            </label>
            <label className="text-xs font-bold text-slate-500">
              Email
              <input
                type="email"
                value={editForm.email}
                onChange={event => setEditForm({ ...editForm, email: event.target.value })}
                placeholder="name@example.com"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <div className="sm:col-span-3 flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsEditingProfile(false)}
                className="rounded-xl px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2 text-xs font-bold text-white transition"
              >
                Сохранить изменения
              </button>
            </div>
          </form>
        )}
      </div>

      <TravelPerks app={app} />

      {backendMode === 'demo' && <>
      {/* ПЕРЕКЛЮЧЕНИЕ И СОЗДАНИЕ АККАУНТОВ */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-base">Аккаунты туристов</h3>
            <p className="text-xs text-slate-500 mt-0.5">Переключайтесь между профилями или создайте новый аккаунт.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateForm(prev => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 px-3.5 py-2 text-xs font-bold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 transition"
          >
            <PlusCircle className="w-4 h-4" />
            {showCreateForm ? 'Скрыть форму' : 'Новый аккаунт'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {touristUsers.map(user => {
            const isActive = user.id === currentUser.id;
            return (
              <button
                key={user.id}
                type="button"
                onClick={() => !isActive && switchAccount(user.id)}
                className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-left transition ${
                  isActive
                    ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:border-indigo-500'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-indigo-300'
                }`}
              >
                <span className="w-7 h-7 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center">
                  {user.name[0]}
                </span>
                <span>
                  <span className="block text-xs font-bold leading-tight">
                    {user.name}
                    {user.isBanned && <span className="ml-1.5 text-[10px] text-rose-500">(Бан)</span>}
                  </span>
                  <span className="block text-[10px] text-slate-500">{user.status}</span>
                </span>
              </button>
            );
          })}
        </div>

        {showCreateForm && (
          <form onSubmit={handleRegisterSubmit} className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs font-bold text-slate-500">
              Имя и фамилия
              <input
                type="text"
                required
                minLength={2}
                value={regForm.name}
                onChange={event => setRegForm({ ...regForm, name: event.target.value })}
                placeholder="Имя туриста"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs font-bold text-slate-500">
              Телефон
              <input
                type="tel"
                required
                value={regForm.phone}
                onChange={event => setRegForm({ ...regForm, phone: event.target.value })}
                placeholder="+7 707 111 22 33"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs font-bold text-slate-500">
              Email (необязательно)
              <input
                type="email"
                value={regForm.email}
                onChange={event => setRegForm({ ...regForm, email: event.target.value })}
                placeholder="name@example.com"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2.5 text-xs font-bold text-white transition"
              >
                <UserPlus className="w-4 h-4" />
                Создать и переключиться
              </button>
            </div>
          </form>
        )}
      </div>
      </>}

      <section className="space-y-4 rounded-3xl border border-indigo-100 bg-indigo-50/60 p-5 dark:border-indigo-900/60 dark:bg-indigo-950/20">
        <div className="flex items-start gap-3">
          <Share2 className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <div>
            <h3 className="text-lg font-bold">Приглашения и поездки со мной</h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {backendMode === 'backend'
                ? 'Приглашения синхронизируются между устройствами. Для принятия нужен подтверждённый номер; поездку можно только просматривать.'
                : 'Демо-приглашения видны только в этом браузере. Принятое приглашение даёт просмотр поездки, а покупатель может отозвать доступ.'}
            </p>
          </div>
        </div>

        {pendingBookingInvitations.length > 0 && (
          <div className="space-y-3">
            <h4 className="text-sm font-bold">Нужно ответить ({pendingBookingInvitations.length})</h4>
            {pendingBookingInvitations.map(({ booking, invite }) => (
              <article key={invite.id} className="rounded-2xl border border-indigo-100 bg-white p-4 dark:border-indigo-900 dark:bg-slate-900">
                <p className="font-bold">{booking.hotel?.name || 'Поездка'} · приглашение от {booking.user?.name || 'пользователя'}</p>
                <p className="mt-1 text-xs text-slate-500">{booking.hotel?.country || ''}{booking.hotel?.city ? `, ${booking.hotel.city}` : ''} · {booking.trip?.nights || '—'} ночей · заявка {booking.id}</p>
                <p className="mt-2 text-xs text-slate-500">Участники: {(booking.travelers || []).filter(person => invite.travelerIds?.includes(person.id)).map(person => person.name).join(', ') || 'состав не указан'}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => respondToBookingInvite(booking.id, invite.id, 'accepted')} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-700">Принять</button>
                  <button type="button" onClick={() => respondToBookingInvite(booking.id, invite.id, 'declined')} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Отклонить</button>
                </div>
              </article>
            ))}
          </div>
        )}

        {sharedTrips.length > 0 && (
          <div className="space-y-3">
            <h4 className="text-sm font-bold">Со мной поделились ({sharedTrips.length})</h4>
            {sharedTrips.map(({ booking, invite }) => (
              <article key={invite.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h5 className="font-bold">{booking.hotel?.name || 'Поездка'}</h5>
                    <p className="mt-1 text-xs text-slate-500">{booking.hotel?.country || ''}{booking.hotel?.city ? `, ${booking.hotel.city}` : ''} · {booking.trip?.nights || '—'} ночей · заявка {booking.id}</p>
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Вы в поездке: {(booking.travelers || []).filter(person => invite.travelerIds?.includes(person.id)).map(person => person.name).join(', ') || currentUser.name}</p>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">{getBookingStatusLabel(booking.status)}</span>
                </div>
                <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800">Только просмотр: сумма, контакты покупателя и управление заявкой недоступны. Это демо-запись, не билет.</p>
              </article>
            ))}
          </div>
        )}

        {pendingBookingInvitations.length === 0 && sharedTrips.length === 0 && (
          <p className="rounded-xl bg-white/80 p-3 text-xs text-slate-500 dark:bg-slate-900/80">Пока приглашений нет. Чтобы поделиться поездкой, покупатель укажет ваш телефон в списке участников при оформлении.</p>
        )}
        {backendMode === 'demo' && <p className="text-[10px] text-slate-500">Демо-приглашения видны только в этом браузере; телефон не подтверждается SMS и данные не синхронизируются между устройствами.</p>}
      </section>

      {/* МОИ ДЕМО-БРОНИРОВАНИЯ */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <h3 className="text-xl font-bold">{backendMode === 'backend' ? 'Мои заявки' : 'Мои демо-бронирования'} ({currentUserBookings.length})</h3>
        {currentUserBookings.length > 0 && (
          <button
            type="button"
            onClick={downloadBookings}
            className="inline-flex items-center gap-2 text-sm font-bold text-indigo-600 transition hover:text-indigo-700 dark:text-indigo-400"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Скачать заявки
          </button>
        )}
      </div>
      {currentUserBookings.length === 0 ? (
        <div className="text-center py-10 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
          <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 font-medium">{backendMode === 'backend' ? 'Заявок пока нет' : 'У этого аккаунта пока нет демо-заявок'}</p>
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className="mt-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-bold text-white transition"
          >
            Выбрать отель
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {currentUserBookings.map(b => {
            const lastCancellation = b.cancellationHistory?.[b.cancellationHistory.length - 1] || b.cancellation;
            const selectedReason = CANCELLATION_REASONS.find(reason => reason.value === cancellationReason);
            const canCancel = ['pending_demo', 'confirmed_demo'].includes(b.status);
            return (
              <article key={b.id} className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
                  <div className="flex min-w-0 items-center gap-4">
                    <img src={b.hotel?.image || ''} className="w-20 h-20 rounded-xl object-cover" alt={b.hotel?.name || 'Отель'} />
                    <div className="min-w-0">
                      <h4 className="font-bold text-lg leading-tight">{b.hotel?.name || 'Отель удалён из каталога'}</h4>
                      <p className="text-xs text-slate-500 mt-1">Заявка {b.id} · Создана {b.date || '—'}</p>
                      <p className="text-xs text-slate-500 mt-1">{b.hotel?.country || 'Страна не указана'}, {b.hotel?.city || 'город не указан'} · {b.trip?.pax || 2} гостей · {b.trip?.nights || 7} ночей</p>
                      <p className="mt-1 text-xs font-bold text-amber-700 dark:text-amber-400">
                        {b.paymentMode === 'demo' || backendMode === 'demo'
                          ? 'Демо-заявка — бронирование отеля и оплата не выполнялись'
                          : 'Заявка на сайте — бронирование отеля и оплата не выполнялись'}
                      </p>
                    </div>
                  </div>
                  <div className="w-full text-right sm:w-auto">
                    <p className="font-black text-xl text-indigo-600 dark:text-indigo-400">{formatMoney(b.price)} ₸</p>
                    <span className={`text-[10px] px-2 py-1 rounded-md font-bold mt-1 inline-block ${b.status === 'cancelled_demo' || b.status === 'rejected_demo' ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300'}`}>
                      {getBookingStatusLabel(b.status)}
                    </span>
                    {canCancel && cancellationBookingId !== b.id && (
                      <button type="button" onClick={() => {
                        setCancellationBookingId(b.id);
                        setCancellationReason(CANCELLATION_REASONS[0].value);
                        setCancellationNote('');
                      }} className="ml-2 mt-2 text-xs font-bold text-rose-600 hover:underline">
                        Отменить демо-бронирование
                      </button>
                    )}
                    <button type="button" onClick={() => printVoucher(b)} className="ml-3 mt-2 text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400">
                      Ваучер / PDF
                    </button>
                  </div>
                </div>

                {(b.travelers?.length > 0 || b.shareInvites?.length > 0) && (
                  <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
                    <h5 className="text-sm font-bold">Участники и приглашения</h5>
                    {b.travelers?.length > 0 && (
                      <ul className="mt-2 grid gap-1 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                        {b.travelers.map(person => {
                          const invite = (b.shareInvites || []).find(item => item.travelerIds?.includes(person.id));
                          return <li key={person.id}>{person.name} · {person.type === 'child' ? 'ребёнок' : 'взрослый'} · {invite ? INVITE_STATUS_LABELS[invite.status] || invite.status : 'без приглашения'}</li>;
                        })}
                      </ul>
                    )}
                    {(b.shareInvites || []).map(invite => (
                      <div key={invite.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
                        <p>{maskPhone(invite.phone)} · {INVITE_STATUS_LABELS[invite.status] || invite.status}</p>
                        <div className="flex gap-2">
                          {['declined', 'revoked'].includes(invite.status) && canCancel && (
                            <button type="button" onClick={() => manageBookingInvite(b.id, invite.id, 'pending')} className="font-bold text-indigo-600 hover:underline dark:text-indigo-400">Пригласить снова</button>
                          )}
                          {['pending', 'accepted'].includes(invite.status) && (
                            <button type="button" onClick={() => manageBookingInvite(b.id, invite.id, 'revoked')} className="font-bold text-rose-600 hover:underline">Отозвать доступ</button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {b.status === 'cancelled_demo' && (
                  <div className="mt-4 rounded-xl border border-rose-100 bg-rose-50 p-4 text-sm dark:border-rose-900/50 dark:bg-rose-950/20">
                    <p className="font-bold text-rose-700 dark:text-rose-300">
                      Отменено {formatDateTime(lastCancellation?.cancelledAt)}
                      {lastCancellation?.cancelledBy ? ` · ${lastCancellation.cancelledBy}` : ''}
                    </p>
                    <p className="mt-1 text-slate-700 dark:text-slate-300">Причина: {lastCancellation?.reason || 'не указана'}</p>
                    {lastCancellation?.note && <p className="mt-1 text-slate-600 dark:text-slate-400">Комментарий: {lastCancellation.note}</p>}
                  </div>
                )}

                {b.statusHistory?.length > 0 && (
                  <details className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <summary className="cursor-pointer text-xs font-bold text-indigo-600 dark:text-indigo-400">История заявки</summary>
                    <ol className="mt-3 space-y-2">
                      {b.statusHistory.map((entry, index) => (
                        <li key={`${b.id}-status-${index}`} className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                          <p className="font-bold">{getBookingStatusLabel(entry.status)}</p>
                          <p className="mt-1 text-slate-500">{formatDateTime(entry.changedAt)} · {entry.changedBy || 'Система'}</p>
                          {entry.note && <p className="mt-1 text-slate-600 dark:text-slate-400">{entry.note}</p>}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}

                {cancellationBookingId === b.id && canCancel && (
                  <form onSubmit={event => {
                    event.preventDefault();
                    cancelBooking(b.id, {
                      cancelledBy: currentUser.name,
                      reason: selectedReason?.label || 'Причина не указана',
                      note: cancellationNote
                    });
                    setCancellationBookingId(null);
                    setCancellationNote('');
                  }} className="mt-4 space-y-3 rounded-xl border border-rose-100 bg-rose-50 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
                    <h5 className="font-bold text-rose-800 dark:text-rose-200">Почему отменяете заявку?</h5>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300" htmlFor={`cancel-reason-${b.id}`}>Причина отмены</label>
                    <select id={`cancel-reason-${b.id}`} required value={cancellationReason} onChange={event => setCancellationReason(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900">
                      {CANCELLATION_REASONS.map(reason => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
                    </select>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300" htmlFor={`cancel-note-${b.id}`}>Комментарий {cancellationReason === 'other' ? '(обязательно)' : '(необязательно)'}</label>
                    <textarea id={`cancel-note-${b.id}`} value={cancellationNote} onChange={event => setCancellationNote(event.target.value)} maxLength="500" required={cancellationReason === 'other'} rows="2" placeholder="Добавьте подробность, если нужно" className="w-full resize-y rounded-lg border border-slate-200 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
                    <div className="flex flex-wrap justify-end gap-2">
                      <button type="button" onClick={() => setCancellationBookingId(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold dark:border-slate-700">Оставить заявку</button>
                      <button type="submit" className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700">Подтвердить отмену</button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* МОИ ОТЗЫВЫ */}
      <div className="pt-2 space-y-4">
        <h3 className="text-xl font-bold flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-indigo-500" />
          Мои отзывы ({currentUserReviews.length})
        </h3>
        {currentUserReviews.length === 0 ? (
          <div className="text-center py-8 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500">
            Вы ещё не оставляли отзывов с этого аккаунта.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {currentUserReviews.map(review => (
              <div key={review.id} className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openHotel(review.hotel)}
                    className="font-bold text-sm text-indigo-600 dark:text-indigo-400 hover:underline text-left"
                  >
                    {review.hotel.name}
                  </button>
                  <span className="flex items-center gap-1 text-xs font-bold text-amber-500 shrink-0">
                    <Star className="w-3.5 h-3.5 fill-amber-500" />
                    {review.rating}
                  </span>
                </div>
                <p className="text-xs text-slate-400">{review.date}</p>
                {review.status === 'pending_review' && (
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Ожидает проверки модератором</p>
                )}
                {review.status === 'rejected' && (
                  <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">Не опубликован</p>
                )}
                {review.verifiedStay && (
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Подтверждённая демо-поездка</p>
                )}
                <p className="text-sm text-slate-700 dark:text-slate-300">{review.text}</p>
                {review.adminReply && (
                  <p className="text-xs bg-slate-50 dark:bg-slate-800 rounded-xl p-2.5 text-slate-600 dark:text-slate-300 border-l-2 border-indigo-500">
                    <span className="font-bold text-indigo-600 dark:text-indigo-400">Ответ администрации:</span> {review.adminReply}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
