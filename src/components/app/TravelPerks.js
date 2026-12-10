import { useEffect, useState } from 'react';
import { Bell, Gift, Star, Wallet, X } from 'lucide-react';
import {
  TRAVEL_ALERTS_KEY,
  TRAVEL_GIFT_CERTS_KEY,
  TRAVEL_LOYALTY_KEY,
  createGiftCertificate,
  loadJSON,
  saveJSON
} from '../../utils/travelExperience';
import { formatMoney } from '../../utils/format';
import { getBookingStatusLabel } from '../../utils/booking';

export default function TravelPerks({ app }) {
  const { backendMode, currentUser, bookings, hotels, pushToast, userState = {}, saveUserState } = app;
  const userId = currentUser?.id || 'guest';
  const alertKey = `${TRAVEL_ALERTS_KEY}_${userId}`;
  const loyaltyKey = `${TRAVEL_LOYALTY_KEY}_${userId}`;
  const certificateKey = `${TRAVEL_GIFT_CERTS_KEY}_${userId}`;
  const isBackend = backendMode === 'backend' && typeof saveUserState === 'function';
  const [alerts, setAlerts] = useState(() => (isBackend ? (userState.travelAlerts || []) : loadJSON(alertKey, [])));
  const [targetDrafts, setTargetDrafts] = useState(() => Object.fromEntries(
    (isBackend ? (userState.travelAlerts || []) : loadJSON(alertKey, [])).map(alert => [alert.id, String(alert.targetPrice)])
  ));
  const [loyalty, setLoyalty] = useState(() => (
    isBackend ? (userState.travelLoyalty || { points: 0, level: 'Стартовый' }) : loadJSON(loyaltyKey, { points: 0, level: 'Стартовый' })
  ));
  const [certificates, setCertificates] = useState(() => (
    isBackend ? (userState.travelCertificates || []) : loadJSON(certificateKey, [])
  ));
  const [certificateValue, setCertificateValue] = useState(100000);
  const [recipient, setRecipient] = useState('');

  useEffect(() => {
    if (!isBackend) return;
    const nextAlerts = userState.travelAlerts || [];
    setAlerts(nextAlerts);
    setTargetDrafts(Object.fromEntries(nextAlerts.map(alert => [alert.id, String(alert.targetPrice)])));
    setLoyalty(userState.travelLoyalty || { points: 0, level: 'Стартовый' });
    setCertificates(userState.travelCertificates || []);
  }, [isBackend, userState.travelAlerts, userState.travelLoyalty, userState.travelCertificates]);

  const completedValue = (bookings || [])
    .filter(booking => booking.user?.id === userId && booking.status === 'completed_demo')
    .reduce((sum, booking) => sum + (Number(booking.price) || 0), 0);
  const earnedPoints = loyalty.points || Math.floor(completedValue / 10000);
  const bookingUpdates = (bookings || [])
    .filter(booking => booking.user?.id === userId || booking.ownerUserId === userId)
    .slice(0, 4);

  useEffect(() => {
    const refreshAlerts = () => {
      const next = loadJSON(alertKey, []);
      setAlerts(next);
      setTargetDrafts(Object.fromEntries(next.map(alert => [alert.id, String(alert.targetPrice)])));
    };
    window.addEventListener('astana-price-alerts-updated', refreshAlerts);
    return () => window.removeEventListener('astana-price-alerts-updated', refreshAlerts);
  }, [alertKey]);

  const persistState = (key, localKey, value) => {
    if (isBackend) {
      return saveUserState(key, value).catch(error => {
        pushToast(error.message);
      });
    }
    saveJSON(localKey, value);
    return Promise.resolve();
  };

  const removeAlert = alertId => {
    const next = alerts.filter(alert => alert.id !== alertId);
    setAlerts(next);
    setTargetDrafts(current => {
      const drafts = { ...current };
      delete drafts[alertId];
      return drafts;
    });
    persistState('travelAlerts', alertKey, next);
  };

  const updateAlertTarget = async (alertId, value) => {
    const targetPrice = Number(value);
    const targetAlert = alerts.find(alert => alert.id === alertId);
    if (!targetAlert) return;
    if (!Number.isFinite(targetPrice) || targetPrice < 1000) {
      setTargetDrafts(current => ({ ...current, [alertId]: String(targetAlert.targetPrice) }));
      pushToast('Укажите целевую цену не меньше 1 000 ₸');
      return;
    }
    const hotel = hotels.find(item => item.id === targetAlert?.hotelId);
    const currentPrice = Number(hotel?.price) || 0;
    const reached = currentPrice > 0 && currentPrice <= targetPrice;
    const next = alerts.map(alert => alert.id === alertId
      ? {
          ...alert,
          targetPrice,
          triggeredAt: reached ? new Date().toISOString() : null,
          lastPrice: reached ? currentPrice : null
        }
      : alert);
    try {
      await persistState('travelAlerts', alertKey, next);
      setAlerts(next);
      setTargetDrafts(current => ({ ...current, [alertId]: String(targetPrice) }));
      pushToast(reached ? 'Цена уже достигла цели' : 'Целевая цена обновлена');
      if (reached && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('Цена на отель достигла цели', {
          body: `${hotel.name}: ${formatMoney(currentPrice)} ₸`,
          tag: alertId
        });
      }
    } catch (error) {
      console.error('[travel-perks] price alert update failed', error);
      pushToast('Не удалось сохранить целевую цену');
    }
  };

  const issueCertificate = event => {
    event.preventDefault();
    const certificate = createGiftCertificate(certificateValue, recipient);
    const next = [certificate, ...certificates];
    setCertificates(next);
    persistState('travelCertificates', certificateKey, next);
    setRecipient('');
    pushToast(`Сертификат ${certificate.code} создан`);
  };

  const enableNotifications = async () => {
    if (!('Notification' in window)) {
      pushToast('Браузер не поддерживает уведомления');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      pushToast(permission === 'granted' ? 'Уведомления браузера включены' : 'Разрешение на уведомления не получено');
    } catch (error) {
      console.error('[travel-perks] notification permission failed', error);
      pushToast('Не удалось включить уведомления браузера');
    }
  };

  return (
    <section className="grid grid-cols-1 gap-5 xl:grid-cols-2 2xl:grid-cols-4">
      <div className="rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-5 dark:border-amber-900 dark:from-amber-950/40 dark:to-slate-900">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-amber-600">Astana Rewards</p>
            <h3 className="mt-1 text-xl font-black">Бонусный баланс</h3>
          </div>
          <Star className="h-7 w-7 fill-amber-400 text-amber-400" />
        </div>
        <p className="mt-5 text-3xl font-black text-slate-900 dark:text-white">{earnedPoints} баллов</p>
        <p className="mt-1 text-xs text-slate-500">
          1 балл за каждые 10 000 ₸ завершённой демо-поездки. Баллы не являются денежным эквивалентом.
        </p>
        <button
          type="button"
          onClick={() => {
            const next = { points: earnedPoints, level: earnedPoints >= 500 ? 'Premium' : earnedPoints >= 100 ? 'Explorer' : 'Стартовый' };
            setLoyalty(next);
            persistState('travelLoyalty', loyaltyKey, next);
            pushToast(`Статус обновлён: ${next.level}`);
          }}
          className="mt-4 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950"
        >
          Обновить статус
        </button>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-indigo-500">Следим за ценой</p>
            <h3 className="mt-1 text-xl font-black">Цена и уведомления</h3>
          </div>
          <Bell className="h-6 w-6 text-indigo-500" />
        </div>
        <button type="button" onClick={enableNotifications} className="mt-4 w-full rounded-xl border border-indigo-200 px-4 py-2.5 text-xs font-bold text-indigo-700 dark:border-indigo-900 dark:text-indigo-300">
          Разрешить уведомления браузера
        </button>
        <div className="mt-4 space-y-2">
          {alerts.slice(0, 5).map(alert => {
            const hotel = hotels.find(item => item.id === alert.hotelId);
            return (
              <div key={alert.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold">{hotel?.name || alert.hotelName}</p>
                  <label className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                    Целевая цена
                    <input
                      aria-label={`Целевая цена для ${hotel?.name || alert.hotelName}`}
                      type="number"
                      min="1000"
                      step="1000"
                      value={targetDrafts[alert.id] ?? String(alert.targetPrice)}
                      onChange={event => setTargetDrafts(current => ({ ...current, [alert.id]: event.target.value }))}
                      onBlur={event => updateAlertTarget(alert.id, event.target.value)}
                      className="w-24 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    ₸
                  </label>
                  {alert.lastPrice && <p className="mt-0.5 text-[10px] text-slate-500">Последняя цена: {formatMoney(alert.lastPrice)} ₸</p>}
                  {alert.triggeredAt && <p className="mt-1 text-[10px] font-bold text-emerald-600">Цена достигла цели</p>}
                </div>
                <button type="button" onClick={() => removeAlert(alert.id)} aria-label="Удалить уведомление" className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800">
                  <X className="h-4 w-4" />
                </button>
              </div>
            );
          })}
          {alerts.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-950">Активных слежений нет. Добавляйте отели из карточек каталога.</p>}
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-sky-500">Статусы</p>
          <h3 className="mt-1 text-xl font-black">Заявки и приглашения</h3>
        </div>
        {(app.pendingBookingInvitations || []).length > 0 && (
          <button type="button" onClick={() => app.setActiveTab('profile')} className="mt-4 w-full rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-xs font-bold text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            Новых приглашений: {app.pendingBookingInvitations.length} · открыть кабинет
          </button>
        )}
        <div className="mt-4 space-y-2">
          {bookingUpdates.map(booking => {
            const latestUpdate = booking.statusHistory?.[booking.statusHistory.length - 1];
            return (
              <div key={booking.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
                <p className="truncate text-xs font-bold">{booking.hotel?.name || 'Поездка'}</p>
                <p className="mt-1 text-[11px] text-slate-500">{getBookingStatusLabel(booking.status)}</p>
                {latestUpdate?.note && <p className="mt-1 text-[11px] text-slate-500">{latestUpdate.note}</p>}
              </div>
            );
          })}
          {bookingUpdates.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-950">Заявок пока нет. После оформления здесь появится их статус.</p>}
        </div>
        <p className="mt-3 text-[10px] leading-relaxed text-slate-400">Уведомления о снижении демо-цены показываются, пока сайт открыт. Для настоящих push/email-уведомлений потребуется серверный сервис.</p>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-emerald-500">Подарить путешествие</p>
            <h3 className="mt-1 text-xl font-black">Сертификаты</h3>
          </div>
          <Gift className="h-7 w-7 text-emerald-500" />
        </div>
        <form onSubmit={issueCertificate} className="mt-4 space-y-2">
          <input
            type="text"
            value={recipient}
            onChange={event => setRecipient(event.target.value)}
            placeholder="Имя получателя"
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <label className="block text-xs text-slate-500">
            Номинал
            <div className="mt-1 flex items-center gap-2">
              <Wallet className="h-4 w-4 text-slate-400" />
              <input
                type="number"
                min="10000"
                step="10000"
                value={certificateValue}
                onChange={event => setCertificateValue(Number(event.target.value))}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <span>₸</span>
            </div>
          </label>
          <button type="submit" className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white">Создать демо-сертификат</button>
        </form>
        {certificates.length > 0 && (
          <div className="mt-4 space-y-2">
            {certificates.slice(0, 3).map(certificate => (
              <div key={certificate.code} className="rounded-xl border border-emerald-100 p-3 text-xs dark:border-emerald-900">
                <p className="font-black">{certificate.code}</p>
                <p className="mt-1 text-slate-500">{formatMoney(certificate.value)} ₸{certificate.recipient ? ` · ${certificate.recipient}` : ''}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
