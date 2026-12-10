import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Check, CheckCircle2, ClipboardCheck, Download, ExternalLink, MapPin, Plane, Plus, Printer, Sparkles, Trash2 } from 'lucide-react';
import { loadJSON, saveJSON } from '../../utils/travelExperience';

const PREP_ITEMS = [
  ['passport', 'Проверить срок действия паспорта'],
  ['insurance', 'Оформить туристическую страховку'],
  ['booking', 'Сохранить подтверждение бронирования'],
  ['luggage', 'Проверить багаж и ручную кладь'],
  ['transfer', 'Продумать дорогу из аэропорта']
];
const EMPTY_TRIP_PLAN = {
  items: [],
  checklist: {},
  tasks: [],
  notes: '',
  contact: { name: '', phone: '', details: '' }
};

const normalizeTripPlan = plan => ({
  ...EMPTY_TRIP_PLAN,
  ...plan,
  items: Array.isArray(plan?.items) ? plan.items : [],
  checklist: plan?.checklist && typeof plan.checklist === 'object' ? plan.checklist : {},
  tasks: Array.isArray(plan?.tasks) ? plan.tasks : [],
  contact: { ...EMPTY_TRIP_PLAN.contact, ...(plan?.contact || {}) }
});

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
  const { bookings, currentUser, sharedTrips = [], backendMode, pushToast, setActiveTab } = app;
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
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [loadedTripId, setLoadedTripId] = useState('');
  const [syncStatus, setSyncStatus] = useState('saved');
  const [saveRetry, setSaveRetry] = useState(0);
  const [loadRetry, setLoadRetry] = useState(0);
  const plansRef = useRef(plans);
  const savedPlansRef = useRef({});
  const saveQueueRef = useRef(Promise.resolve());
  const activeTripIdRef = useRef('');
  const pushToastRef = useRef(pushToast);
  pushToastRef.current = pushToast;
  const selectedTrip = trips.find(trip => trip.id === selectedId) || trips[0] || null;
  const tripPlan = selectedTrip && loadedTripId === selectedTrip.id
    ? normalizeTripPlan(plans[selectedTrip.id])
    : null;

  useEffect(() => {
    plansRef.current = plans;
  }, [plans]);

  useEffect(() => {
    activeTripIdRef.current = selectedTrip?.id || '';
  }, [selectedTrip?.id]);

  useEffect(() => {
    if (backendMode === 'backend') return;
    setPlans(loadJSON(storageKey, {}));
    setLoadedTripId('');
  }, [storageKey, backendMode]);

  useEffect(() => {
    let active = true;
    const bookingId = selectedTrip?.id;
    setLoadedTripId('');
    if (!bookingId) return () => { active = false; };

    if (backendMode !== 'backend') {
      const localPlans = loadJSON(storageKey, {});
      const plan = normalizeTripPlan(localPlans[bookingId]);
      savedPlansRef.current[bookingId] = JSON.stringify(plan);
      setPlans(previous => ({ ...previous, [bookingId]: plan }));
      setLoadedTripId(bookingId);
      return () => { active = false; };
    }

    setSyncStatus('loading');
    fetch(`/api/bookings/${encodeURIComponent(bookingId)}/trip-passport`, {
      credentials: 'same-origin',
      cache: 'no-store'
    })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Ошибка загрузки (${response.status})`);
        return normalizeTripPlan(data.passport);
      })
      .then(plan => {
        if (!active) return;
        savedPlansRef.current[bookingId] = JSON.stringify(plan);
        setPlans(previous => ({ ...previous, [bookingId]: plan }));
        setSyncStatus('saved');
        setLoadedTripId(bookingId);
      })
      .catch(error => {
        if (!active) return;
        setSyncStatus('error');
        pushToastRef.current(`Не удалось загрузить паспорт поездки: ${error.message}`);
      });

    return () => { active = false; };
  }, [backendMode, loadRetry, selectedTrip?.id, storageKey]);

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
    const currentPlan = normalizeTripPlan(plansRef.current[bookingId]);
    const nextPlan = normalizeTripPlan({
      ...currentPlan,
      ...patch,
      ...(patch.contact ? { contact: { ...currentPlan.contact, ...patch.contact } } : {})
    });
    const next = { ...plansRef.current, [bookingId]: nextPlan };
    plansRef.current = next;
    setPlans(next);
    if (backendMode === 'backend') {
      setSyncStatus('pending');
      return true;
    }
    try {
      saveJSON(storageKey, next);
      savedPlansRef.current[bookingId] = JSON.stringify(nextPlan);
      return true;
    } catch (error) {
      console.error('[trip-planner] save failed', error);
      pushToastRef.current('Не удалось сохранить план. Проверьте свободное место в браузере.');
      return false;
    }
  };

  useEffect(() => {
    const bookingId = selectedTrip?.id;
    if (backendMode !== 'backend' || !bookingId || loadedTripId !== bookingId) return undefined;
    const plan = normalizeTripPlan(plans[bookingId]);
    const serialized = JSON.stringify(plan);
    if (savedPlansRef.current[bookingId] === serialized) return undefined;

    const timer = window.setTimeout(() => {
      setSyncStatus('saving');
      saveQueueRef.current = saveQueueRef.current.catch(() => {}).then(async () => {
        const response = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/trip-passport`, {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: serialized
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Ошибка сохранения (${response.status})`);
        const savedPlan = normalizeTripPlan(data.passport);
        savedPlansRef.current[bookingId] = JSON.stringify(savedPlan);
        if (activeTripIdRef.current === bookingId) {
          setSyncStatus(JSON.stringify(plansRef.current[bookingId]) === JSON.stringify(savedPlan) ? 'saved' : 'pending');
        }
      }).catch(error => {
        if (activeTripIdRef.current === bookingId) {
          setSyncStatus('error');
          pushToastRef.current(`Не удалось сохранить паспорт поездки: ${error.message}`);
        }
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [backendMode, loadedTripId, plans, saveRetry, selectedTrip?.id]);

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

  const addTask = event => {
    event.preventDefault();
    const title = taskTitle.trim();
    if (!selectedTrip || !title) {
      pushToast('Введите задачу подготовки');
      return;
    }
    if (tripPlan.tasks.length >= 40) {
      pushToast('В паспорте можно сохранить не больше 40 задач');
      return;
    }
    const tasks = [...tripPlan.tasks, {
      id: `task-${Date.now()}`,
      title,
      dueDate: taskDueDate,
      done: false
    }];
    if (saveTripPlan(selectedTrip.id, { tasks })) {
      setTaskTitle('');
      setTaskDueDate('');
    }
  };

  const toggleTask = taskId => {
    if (!selectedTrip) return;
    const tasks = tripPlan.tasks.map(task => task.id === taskId ? { ...task, done: !task.done } : task);
    saveTripPlan(selectedTrip.id, { tasks });
  };

  const downloadPassport = () => {
    window.print();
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
    const calendarTasks = tripPlan.tasks
      .filter(task => task.dueDate)
      .map(task => [
        'BEGIN:VTODO',
        `UID:${task.id}@astana-travel`,
        `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
        `DUE;VALUE=DATE:${task.dueDate.replace(/-/g, '')}`,
        `SUMMARY:${escapeCalendarText(task.title)}`,
        `STATUS:${task.done ? 'COMPLETED' : 'NEEDS-ACTION'}`,
        'END:VTODO'
      ].join('\r\n'));
    const content = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Astana Travel//Trip Planner//RU',
      ...calendarEvents,
      ...calendarTasks,
      'END:VCALENDAR'
    ].join('\r\n');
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
            <p className="mt-3 text-[11px] text-emerald-100/65">Войдите, чтобы вести паспорт путешествия.</p>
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
    <section className="trip-passport-print space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-indigo-500">Паспорт путешествия</p>
          <h2 className="mt-1 text-2xl font-black">Мои поездки</h2>
          <p className="mt-1 text-sm text-slate-500">
            {backendMode === 'backend' ? 'Паспорт синхронизируется с вашим аккаунтом.' : 'Демо-план сохраняется в этом браузере.'}
          </p>
          <p role="status" aria-live="polite" className={`mt-1 text-xs ${syncStatus === 'error' ? 'text-rose-600' : 'text-slate-500'}`}>
            {syncStatus === 'loading' ? 'Загружаем паспорт…'
              : syncStatus === 'saving' ? 'Сохраняем изменения…'
                : syncStatus === 'pending' ? 'Есть несохранённые изменения…'
                  : syncStatus === 'error' ? 'Не удалось синхронизировать паспорт.'
                    : backendMode === 'backend' ? 'Все изменения сохранены.' : 'Изменения сохранены на этом устройстве.'}
            {backendMode === 'backend' && syncStatus === 'error' && (
              <button
                type="button"
                onClick={() => loadedTripId === selectedTrip?.id
                  ? setSaveRetry(value => value + 1)
                  : setLoadRetry(value => value + 1)}
                className="ml-2 font-bold underline"
              >
                Повторить
              </button>
            )}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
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
          <button type="button" onClick={downloadPassport} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700">
            <Printer className="h-4 w-4" />Сохранить в PDF
          </button>
        </div>
      </header>

      {selectedTrip && !tripPlan && (
        <p role="status" className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Загружаем паспорт выбранной поездки…
        </p>
      )}

      {selectedTrip && tripPlan && (
        <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
          <div className="space-y-5">
            {(selectedTrip.shareInvites || []).some(invite => invite.status === 'accepted')
              || sharedTrips.some(item => item.booking.id === selectedTrip.id) ? (
                <p className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-100">
                  Этот паспорт доступен участникам поездки. Изменения синхронизируются для всех приглашённых.
                </p>
              ) : null}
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
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${selectedTrip.hotel?.name || ''}, ${selectedTrip.hotel?.city || ''}, ${selectedTrip.hotel?.country || ''}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mx-5 mb-5 inline-flex items-center gap-2 rounded-xl border border-indigo-200 px-3 py-2 text-xs font-bold text-indigo-700 dark:border-indigo-900 dark:text-indigo-300"
              >
                <MapPin className="h-4 w-4" />Показать отель на карте <ExternalLink className="h-3.5 w-3.5" />
              </a>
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
              <h4 className="mt-5 font-bold">Мои задачи</h4>
              <form onSubmit={addTask} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                <input
                  value={taskTitle}
                  onChange={event => setTaskTitle(event.target.value)}
                  maxLength={120}
                  required
                  placeholder="Например, проверить документы"
                  aria-label="Новая задача"
                  className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={event => setTaskDueDate(event.target.value)}
                  max={selectedTrip.trip?.departureDate}
                  aria-label="Срок выполнения задачи"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white">
                  <Plus className="h-4 w-4" />Добавить
                </button>
              </form>
              <div className="mt-3 space-y-2">
                {tripPlan.tasks.map(task => {
                  const overdue = !task.done && task.dueDate && task.dueDate < new Date().toISOString().slice(0, 10);
                  return (
                    <label key={task.id} className="flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-950">
                      <input type="checkbox" checked={task.done} onChange={() => toggleTask(task.id)} className="mt-0.5 h-4 w-4 accent-indigo-600" />
                      <span className="min-w-0 flex-1">
                        <span className={`block ${task.done ? 'text-slate-400 line-through' : ''}`}>{task.title}</span>
                        {task.dueDate && (
                          <span className={`mt-1 block text-[11px] ${overdue ? 'font-bold text-rose-600' : 'text-slate-500'}`}>
                            {overdue ? 'Просрочено · ' : 'Срок · '}{localDate(task.dueDate)}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
                {!tripPlan.tasks.length && <p className="text-xs text-slate-500">Добавьте личные задачи и сроки подготовки.</p>}
              </div>
            </article>

            <article className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="font-black">Контакт на время поездки</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-slate-500">Имя
                  <input value={tripPlan.contact.name} onChange={event => saveTripPlan(selectedTrip.id, { contact: { name: event.target.value } })} maxLength={100} placeholder="Контактное лицо" className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                  <span className="print-only hidden">{tripPlan.contact.name || 'Не указано'}</span>
                </label>
                <label className="text-xs font-bold text-slate-500">Телефон
                  <input type="tel" value={tripPlan.contact.phone} onChange={event => saveTripPlan(selectedTrip.id, { contact: { phone: event.target.value } })} maxLength={40} placeholder="+7..." className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                  <span className="print-only hidden">{tripPlan.contact.phone || 'Не указан'}</span>
                </label>
              </div>
              <label className="mt-3 block text-xs font-bold text-slate-500">Важная информация
                <input value={tripPlan.contact.details} onChange={event => saveTripPlan(selectedTrip.id, { contact: { details: event.target.value } })} maxLength={300} placeholder="Например, номер встречи с трансфером" className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                <span className="print-only hidden">{tripPlan.contact.details || 'Не указано'}</span>
              </label>
            </article>

            <article className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="font-black">Заметки поездки</h3>
              <textarea
                value={tripPlan.notes || ''}
                onChange={event => saveTripPlan(selectedTrip.id, { notes: event.target.value })}
                rows={4}
                maxLength={2000}
                placeholder="Адреса, важные телефоны, что взять с собой..."
                className="mt-3 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <p className="print-only hidden mt-3 whitespace-pre-wrap text-sm">{tripPlan.notes || 'Заметок пока нет.'}</p>
              <span className="mt-1 block text-right text-[11px] text-slate-400">{(tripPlan.notes || '').length}/2000</span>
            </article>
          </div>

          <article className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="flex items-center gap-2 font-black"><CalendarDays className="h-5 w-5 text-indigo-500" />План по дням</h3>
                <p className="mt-1 text-xs text-slate-500">Добавьте экскурсии и встречи. Задачи со сроком тоже попадут в календарь.</p>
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
