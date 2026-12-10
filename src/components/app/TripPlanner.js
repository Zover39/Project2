import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, CheckCircle2, ClipboardCheck, Download, MapPin, Plane, Plus, Sparkles, Trash2 } from 'lucide-react';
import { loadJSON, saveJSON } from '../../utils/travelExperience';

const PREP_ITEMS = [
  ['passport', 'Проверить срок действия паспорта'],
  ['insurance', 'Оформить туристическую страховку'],
  ['booking', 'Сохранить подтверждение бронирования'],
  ['luggage', 'Проверить багаж и ручную кладь'],
  ['transfer', 'Продумать дорогу из аэропорта']
];

const localDate = value => {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
};

const escapeCalendarText = value => String(value || '')
  .replace(/\\/g, '\\\\')
  .replace(/\r\n|\r|\n/g, '\\n')
  .replace(/,/g, '\\,')
  .replace(/;/g, '\\;');

export default function TripPlanner({ app }) {
  const { bookings, currentUser, sharedTrips = [], pushToast, setActiveTab } = app;
  const ownerId = currentUser?.id;
  const sharedBookingIds = new Set(sharedTrips.map(item => item.booking.id));
  const trips = useMemo(() => bookings.filter(booking => (
    booking.user?.id === ownerId || booking.ownerUserId === ownerId || sharedBookingIds.has(booking.id)
  )), [bookings, ownerId, sharedTrips]);
  const storageKey = `at_trip_plans_${ownerId || 'guest'}`;
  const [plans, setPlans] = useState(() => loadJSON(storageKey, {}));
  const [selectedId, setSelectedId] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('10:00');
  const [eventDetails, setEventDetails] = useState('');
  const selectedTrip = trips.find(trip => trip.id === selectedId) || trips[0] || null;
  const tripPlan = selectedTrip ? plans[selectedTrip.id] || { items: [], checklist: {}, notes: '' } : null;

  useEffect(() => {
    setPlans(loadJSON(storageKey, {}));
  }, [storageKey]);

  useEffect(() => {
    if (!selectedTrip) {
      setSelectedId('');
      setEventDate('');
      return;
    }
    if (selectedId !== selectedTrip.id) setSelectedId(selectedTrip.id);
    if (!eventDate) setEventDate(selectedTrip.trip?.departureDate || '');
  }, [selectedTrip, selectedId, eventDate]);

  const saveTripPlan = (bookingId, patch) => {
    const next = {
      ...plans,
      [bookingId]: { items: [], checklist: {}, notes: '', ...(plans[bookingId] || {}), ...patch }
    };
    try {
      saveJSON(storageKey, next);
      setPlans(next);
      return true;
    } catch (error) {
      console.error('[trip-planner] save failed', error);
      pushToast('Не удалось сохранить план. Проверьте свободное место в браузере.');
      return false;
    }
  };

  const addEvent = event => {
    event.preventDefault();
    const title = eventTitle.trim();
    if (!selectedTrip || !title || !eventDate) {
      pushToast('Выберите поездку, дату и название события');
      return;
    }
    const items = [...(tripPlan.items || []), {
      id: `event-${Date.now()}`,
      title,
      date: eventDate,
      time: eventTime,
      details: eventDetails.trim()
    }].sort((first, second) => `${first.date} ${first.time}`.localeCompare(`${second.date} ${second.time}`));
    if (saveTripPlan(selectedTrip.id, { items })) {
      setEventTitle('');
      setEventDetails('');
      pushToast('Событие добавлено в маршрут');
    }
  };

  const removeEvent = eventId => {
    if (!selectedTrip) return;
    saveTripPlan(selectedTrip.id, { items: tripPlan.items.filter(item => item.id !== eventId) });
  };

  const downloadCalendar = () => {
    if (!selectedTrip || !tripPlan.items.length) {
      pushToast('Сначала добавьте события в маршрут');
      return;
    }
    const calendarEvents = tripPlan.items.map(item => {
      const start = `${item.date.replace(/-/g, '')}T${(item.time || '10:00').replace(':', '')}00`;
      const endDate = new Date(`${item.date}T${item.time || '10:00'}:00`);
      endDate.setHours(endDate.getHours() + 1);
      const end = `${item.date.replace(/-/g, '')}T${String(endDate.getHours()).padStart(2, '0')}${String(endDate.getMinutes()).padStart(2, '0')}00`;
      return [
        'BEGIN:VEVENT',
        `UID:${item.id}@astana-travel`,
        `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
        `DTSTART:${start}`,
        `DTEND:${end}`,
        `SUMMARY:${escapeCalendarText(item.title)}`,
        `DESCRIPTION:${escapeCalendarText(item.details)}`,
        `LOCATION:${escapeCalendarText(`${selectedTrip.hotel?.name || ''}, ${selectedTrip.hotel?.city || ''}`)}`,
        'END:VEVENT'
      ].join('\r\n');
    });
    const content = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Astana Travel//Trip Planner//RU', ...calendarEvents, 'END:VCALENDAR'].join('\r\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `astana-travel-${selectedTrip.id}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!currentUser) {
    return (
      <section className="trip-planner-empty relative isolate overflow-hidden rounded-[2rem] p-6 text-white shadow-2xl sm:p-10 lg:p-12">
        <div aria-hidden="true" className="absolute -right-20 -top-24 h-72 w-72 rounded-full border border-white/10" />
        <div aria-hidden="true" className="absolute -right-8 -top-12 h-48 w-48 rounded-full border border-white/10" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-emerald-100">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />Путешествие начинается с плана
            </span>
            <h2 className="mt-5 text-3xl font-black leading-tight tracking-tight sm:text-4xl lg:text-5xl">
              Соберите поездку, которую захочется вспоминать
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-emerald-50/80 sm:text-base">
              Маршрут по дням, важные заметки и список подготовки — всё в одном удобном месте.
            </p>
            <button type="button" onClick={() => setActiveTab('profile')} className="mt-7 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-black text-indigo-900 shadow-lg transition hover:bg-amber-50">
              Войти и начать планировать <Plane className="h-4 w-4" />
            </button>
            <p className="mt-3 text-[11px] text-emerald-100/65">Ваши планы сохраняются в этом браузере.</p>
          </div>

          <div aria-hidden="true" className="relative mx-auto w-full max-w-sm">
            <div className="absolute -inset-4 rotate-3 rounded-[2rem] border border-white/10 bg-white/5" />
            <div className="relative rounded-[1.75rem] border border-white/15 bg-white/10 p-5 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-100/70">Travel planner</p>
                  <p className="mt-1 text-lg font-black">Всё под рукой</p>
                </div>
                <span className="grid h-10 w-10 place-items-center rounded-2xl bg-amber-300 text-emerald-950"><CalendarDays className="h-5 w-5" /></span>
              </div>
              <div className="mt-5 space-y-3">
                {[
                  ['Отель и даты', 'Детали поездки'],
                  ['План по дням', 'Встречи и экскурсии'],
                  ['Чек-лист', 'Ничего не забыть']
                ].map(([title, detail], index) => (
                  <div key={title} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-emerald-950/20 p-3.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10 text-amber-200">
                      {index === 0 ? <MapPin className="h-4 w-4" /> : index === 1 ? <CalendarDays className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold">{title}</span>
                      <span className="mt-0.5 block text-[10px] text-emerald-50/65">{detail}</span>
                    </span>
                    <Check className="h-4 w-4 text-amber-300" />
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4 text-[10px] text-emerald-50/65">
                <span>Планы, которые вдохновляют</span>
                <Plane className="h-4 w-4 text-amber-300" />
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!trips.length) {
    return (
      <section className="mx-auto max-w-3xl rounded-[2rem] border border-slate-200 bg-white px-6 py-12 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:px-10">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"><MapPin className="h-7 w-7" /></span>
        <h2 className="mt-5 text-2xl font-black tracking-tight">Впереди — новая поездка</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">Выберите отель, чтобы добавить в личный план даты, маршрут, заметки и список подготовки.</p>
        <button type="button" onClick={() => setActiveTab('catalog')} className="mt-6 rounded-2xl bg-indigo-700 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-950/15 transition hover:bg-indigo-800">Найти направление</button>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-indigo-500">Органайзер путешествия</p>
          <h2 className="mt-1 text-2xl font-black">Мои поездки</h2>
          <p className="mt-1 text-sm text-slate-500">Маршрут и заметки сохраняются в этом браузере.</p>
        </div>
        <label className="text-xs font-bold text-slate-500">
          Поездка
          <select
            value={selectedTrip?.id || ''}
            onChange={event => {
              setSelectedId(event.target.value);
              setEventDate(trips.find(trip => trip.id === event.target.value)?.trip?.departureDate || '');
            }}
            className="mt-1 block w-full min-w-56 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {trips.map(trip => <option key={trip.id} value={trip.id}>{trip.hotel?.name || 'Поездка'} · {trip.trip?.departureDate || trip.date}</option>)}
          </select>
        </label>
      </header>

      {selectedTrip && tripPlan && (
        <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
          <div className="space-y-5">
            <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="relative h-44">
                {selectedTrip.hotel?.image && <img src={selectedTrip.hotel.image} alt="" className="h-full w-full object-cover" />}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 to-transparent" />
                <div className="absolute inset-x-5 bottom-4 text-white">
                  <p className="flex items-center gap-1 text-xs font-bold"><MapPin className="h-3.5 w-3.5" />{selectedTrip.hotel?.country}, {selectedTrip.hotel?.city}</p>
                  <h3 className="mt-1 text-xl font-black">{selectedTrip.hotel?.name}</h3>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 p-5 text-sm">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950"><span className="block text-xs text-slate-500">Заезд</span><strong>{localDate(selectedTrip.trip?.departureDate)}</strong></div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950"><span className="block text-xs text-slate-500">Выезд</span><strong>{localDate(selectedTrip.trip?.checkOutDate)}</strong></div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950"><span className="block text-xs text-slate-500">Длительность</span><strong>{selectedTrip.trip?.nights || 0} ночей</strong></div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950"><span className="block text-xs text-slate-500">Статус</span><strong>{selectedTrip.statusLabel || selectedTrip.status || 'Демо-заявка'}</strong></div>
              </div>
            </article>

            <article className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="flex items-center gap-2 font-black"><ClipboardCheck className="h-5 w-5 text-indigo-500" />Чек-лист подготовки</h3>
              <div className="mt-3 space-y-2">
                {PREP_ITEMS.map(([id, label]) => {
                  const checked = Boolean(tripPlan.checklist?.[id]);
                  return (
                    <label key={id} className="flex cursor-pointer items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-950">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={event => saveTripPlan(selectedTrip.id, { checklist: { ...tripPlan.checklist, [id]: event.target.checked } })}
                        className="h-4 w-4 accent-indigo-600"
                      />
                      <span className={checked ? 'text-slate-400 line-through' : ''}>{label}</span>
                      {checked && <Check className="ml-auto h-4 w-4 text-emerald-500" />}
                    </label>
                  );
                })}
              </div>
            </article>

            <label className="block rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <span className="font-black">Личные заметки</span>
              <textarea
                value={tripPlan.notes || ''}
                onChange={event => saveTripPlan(selectedTrip.id, { notes: event.target.value })}
                rows={4}
                maxLength={2000}
                placeholder="Адреса, важные телефоны, что взять с собой..."
                className="mt-3 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <span className="mt-1 block text-right text-[11px] text-slate-400">{(tripPlan.notes || '').length}/2000</span>
            </label>
          </div>

          <article className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="flex items-center gap-2 font-black"><CalendarDays className="h-5 w-5 text-indigo-500" />План по дням</h3>
                <p className="mt-1 text-xs text-slate-500">Добавьте экскурсии, встречи и напоминания.</p>
              </div>
              <button type="button" onClick={downloadCalendar} className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 px-3 py-2 text-xs font-bold text-indigo-700 dark:border-indigo-900 dark:text-indigo-300">
                <Download className="h-4 w-4" />Скачать календарь
              </button>
            </div>

            <form onSubmit={addEvent} className="mt-5 grid gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-950 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-500">Событие
                <input value={eventTitle} onChange={event => setEventTitle(event.target.value)} maxLength={120} required placeholder="Например, экскурсия" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <label className="text-xs font-bold text-slate-500">Дата
                <input type="date" value={eventDate} onChange={event => setEventDate(event.target.value)} required min={selectedTrip.trip?.departureDate} max={selectedTrip.trip?.checkOutDate} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <label className="text-xs font-bold text-slate-500">Время
                <input type="time" value={eventTime} onChange={event => setEventTime(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <label className="text-xs font-bold text-slate-500">Подробности
                <input value={eventDetails} onChange={event => setEventDetails(event.target.value)} maxLength={300} placeholder="Адрес, время встречи..." className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
              </label>
              <button type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-indigo-700 sm:col-span-2">
                <Plus className="h-4 w-4" />Добавить в маршрут
              </button>
            </form>

            <div className="mt-5 space-y-3">
              {!tripPlan.items.length && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">Маршрут пока пуст — добавьте первое событие.</p>}
              {tripPlan.items.map(item => (
                <div key={item.id} className="flex items-start gap-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="min-w-16 rounded-xl bg-indigo-50 px-2 py-2 text-center dark:bg-indigo-950/50">
                    <span className="block text-xs font-black text-indigo-700 dark:text-indigo-300">{item.time}</span>
                    <span className="mt-1 block text-[10px] text-slate-500">{localDate(item.date)}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="break-words font-bold">{item.title}</h4>
                    {item.details && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-500">{item.details}</p>}
                  </div>
                  <button type="button" onClick={() => removeEvent(item.id)} aria-label={`Удалить событие ${item.title}`} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </article>
        </div>
      )}
    </section>
  );
}
