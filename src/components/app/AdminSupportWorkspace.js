import { useEffect, useMemo, useState } from 'react';
import { Check, Filter, LifeBuoy, RotateCcw, Send } from 'lucide-react';
import { formatSupportDate, readDemoSupportTickets, saveDemoSupportTickets, SUPPORT_CATEGORIES, SUPPORT_STATUS_LABELS } from '../../utils/support';

async function requestSupport(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Не удалось обновить обращение');
  return result;
}

export default function AdminSupportWorkspace({ app }) {
  const { backendMode, pushToast } = app;
  const [tickets, setTickets] = useState([]);
  const [filter, setFilter] = useState('open');
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (backendMode === 'demo') {
      setTickets(readDemoSupportTickets());
      setLoading(false);
      return () => { active = false; };
    }
    requestSupport('/api/support')
      .then(result => { if (active) setTickets(result.tickets); })
      .catch(requestError => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [backendMode]);

  const matchingTickets = useMemo(() => tickets
    .filter(ticket => filter === 'all' || ticket.status === filter)
    .filter(ticket => `${ticket.subject} ${ticket.ownerName || ''} ${ticket.id}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((first, second) => new Date(second.updatedAt) - new Date(first.updatedAt)), [tickets, filter, search]);

  const updateLocalTicket = ticket => {
    const next = [ticket, ...readDemoSupportTickets().filter(item => item.id !== ticket.id)];
    saveDemoSupportTickets(next);
    setTickets(next);
  };

  const changeStatus = async (ticket, status) => {
    setError('');
    try {
      let updated;
      if (backendMode === 'demo') {
        updated = { ...ticket, status, updatedAt: new Date().toISOString() };
        updateLocalTicket(updated);
      } else {
        const result = await requestSupport(`/api/support/${encodeURIComponent(ticket.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ action: 'set_status', status })
        });
        updated = result.ticket;
        setTickets(current => current.map(item => item.id === updated.id ? updated : item));
      }
      pushToast(`Обращение ${status === 'resolved' ? 'закрыто' : 'возвращено в работу'}`);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const replyToTicket = async (event, ticket) => {
    event.preventDefault();
    const message = String(drafts[ticket.id] || '').trim();
    if (!message) return;
    setError('');
    try {
      let updated;
      if (backendMode === 'demo') {
        const now = new Date().toISOString();
        updated = {
          ...ticket,
          status: 'open',
          updatedAt: now,
          messages: [...(ticket.messages || []), {
            id: `message-${Date.now()}`,
            authorUserId: app.currentUser?.id || '',
            authorName: app.currentUser?.name || 'Поддержка',
            authorRole: 'admin',
            body: message,
            createdAt: now
          }]
        };
        updateLocalTicket(updated);
      } else {
        const result = await requestSupport(`/api/support/${encodeURIComponent(ticket.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ action: 'reply', message })
        });
        updated = result.ticket;
        setTickets(current => current.map(item => item.id === updated.id ? updated : item));
      }
      setDrafts(current => ({ ...current, [ticket.id]: '' }));
      pushToast('Ответ отправлен клиенту');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <section className="space-y-5">
      <header className="support-hero rounded-[1.75rem] p-6 text-white shadow-xl sm:p-8">
        <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.16em] text-white/75"><LifeBuoy className="h-4 w-4" />Сервис клиентов</p>
        <h2 className="mt-2 text-3xl font-black">Поддержка и обращения</h2>
        <p className="mt-1 text-sm text-white/75">Отвечайте клиентам и закрывайте решённые вопросы. Ответ сразу появится в их личном центре помощи.</p>
      </header>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Поиск обращений</span>
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Тема, клиент или номер" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
        </label>
        <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
          <Filter className="h-4 w-4" />
          <select aria-label="Фильтр обращений" value={filter} onChange={event => setFilter(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-950">
            <option value="open">Открытые</option>
            <option value="resolved">Решённые</option>
            <option value="all">Все</option>
          </select>
        </label>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</p>}
      {loading && <p role="status" className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">Загружаем обращения…</p>}
      {!loading && matchingTickets.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <LifeBuoy className="mx-auto h-8 w-8 text-slate-400" />
          <h3 className="mt-3 font-black">{search || filter !== 'open' ? 'Ничего не найдено' : 'Новых обращений нет'}</h3>
          <p className="mt-1 text-sm text-slate-500">Здесь появятся вопросы клиентов и вся история ответов.</p>
        </div>
      )}

      <div className="space-y-4">
        {matchingTickets.map(ticket => (
          <article key={ticket.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  {SUPPORT_CATEGORIES.find(item => item.value === ticket.category)?.label || ticket.category} · {ticket.id}
                </p>
                <h3 className="mt-1 break-words text-lg font-black">{ticket.subject}</h3>
                <p className="mt-1 text-xs text-slate-500">{ticket.ownerName || 'Клиент'} · обновлено {formatSupportDate(ticket.updatedAt)}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-[10px] font-black ${ticket.status === 'resolved' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'}`}>
                {SUPPORT_STATUS_LABELS[ticket.status] || ticket.status}
              </span>
            </header>
            <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              {(ticket.messages || []).map(message => (
                <div key={message.id} className={`rounded-xl p-3 ${message.authorRole === 'admin' ? 'bg-indigo-50 dark:bg-indigo-950/50' : 'bg-slate-50 dark:bg-slate-950'}`}>
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-xs font-black">{message.authorRole === 'admin' ? 'Ответ поддержки' : message.authorName}</span>
                    <time className="text-[10px] text-slate-400">{formatSupportDate(message.createdAt)}</time>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6">{message.body}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <form onSubmit={event => replyToTicket(event, ticket)} className="flex min-w-0 flex-1 gap-2">
                <label className="sr-only" htmlFor={`admin-reply-${ticket.id}`}>Ответ клиенту</label>
                <input id={`admin-reply-${ticket.id}`} value={drafts[ticket.id] || ''} onChange={event => setDrafts(current => ({ ...current, [ticket.id]: event.target.value }))} minLength={5} maxLength={2000} placeholder="Ответить клиенту…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
                <button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-4 py-2.5 text-xs font-bold text-white"><Send className="h-4 w-4" /><span className="hidden sm:inline">Ответить</span></button>
              </form>
              {ticket.status === 'resolved' ? (
                <button type="button" onClick={() => changeStatus(ticket, 'open')} className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-200 px-3 py-2.5 text-xs font-bold text-amber-800 dark:border-amber-900 dark:text-amber-200"><RotateCcw className="h-4 w-4" />В работу</button>
              ) : (
                <button type="button" onClick={() => changeStatus(ticket, 'resolved')} className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 px-3 py-2.5 text-xs font-bold text-emerald-800 dark:border-emerald-900 dark:text-emerald-200"><Check className="h-4 w-4" />Решено</button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
