import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, CircleHelp, LifeBuoy, Send, ShieldCheck } from 'lucide-react';
import {
  SUPPORT_CATEGORIES,
  SUPPORT_STATUS_LABELS,
  formatSupportDate,
  readDemoSupportTickets,
  saveDemoSupportTickets
} from '../../utils/support';

const FAQ_ITEMS = [
  ['Это уже реальное бронирование?', 'Нет. Сейчас сайт создаёт демонстрационную заявку. Наличие, итоговую цену и условия нужно подтвердить у поставщика.'],
  ['Когда спишутся деньги?', 'Сайт не принимает оплату и не хранит данные банковских карт. Не переводите деньги по реквизитам из переписки.'],
  ['Как изменить даты или состав гостей?', 'Откройте обращение по заявке и напишите, что нужно изменить. Не создавайте новую заявку, пока поддержка не ответила.'],
  ['Где посмотреть статус?', 'Статусы заявок находятся в разделе «Мои поездки» и в личном кабинете. Обновления поддержки появятся в этом разделе.'],
  ['Какие данные нельзя отправлять?', 'Не отправляйте пароль, коды подтверждения, данные банковской карты или фотографии документов.']
];

function FAQSection() {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="flex items-center gap-2 font-black"><CircleHelp className="h-4 w-4 text-indigo-600" />Частые вопросы</h3>
      <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
        {FAQ_ITEMS.map(([question, answer]) => (
          <details key={question} className="py-3">
            <summary className="cursor-pointer text-xs font-bold">{question}</summary>
            <p className="mt-2 text-xs leading-5 text-slate-500">{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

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
  if (!response.ok) throw new Error(result.error || 'Не удалось связаться с поддержкой');
  return result;
}

export default function SupportWorkspace({ app }) {
  const { currentUser, backendMode, setActiveTab, pushToast } = app;
  const userId = currentUser?.id || '';
  const [tickets, setTickets] = useState([]);
  const [category, setCategory] = useState('booking');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [loading, setLoading] = useState(Boolean(userId));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!userId) {
      setTickets([]);
      setLoading(false);
      return () => { active = false; };
    }
    if (backendMode === 'demo') {
      setTickets(readDemoSupportTickets().filter(ticket => ticket.ownerUserId === userId));
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    requestSupport('/api/support')
      .then(result => {
        if (active) {
          setTickets(result.tickets);
          setError('');
        }
      })
      .catch(requestError => {
        if (active) setError(requestError.message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [backendMode, userId]);

  const persistTicket = ticket => {
    if (backendMode === 'demo') {
      const allTickets = readDemoSupportTickets();
      const next = [ticket, ...allTickets.filter(item => item.id !== ticket.id)];
      saveDemoSupportTickets(next);
      return;
    }
    setTickets(current => [ticket, ...current.filter(item => item.id !== ticket.id)]);
  };

  const createTicket = async event => {
    event.preventDefault();
    if (!currentUser) return;
    setSubmitting(true);
    setError('');
    const input = { subject: subject.trim(), category, message: message.trim() };
    try {
      let ticket;
      if (backendMode === 'demo') {
        const now = new Date().toISOString();
        ticket = {
          id: `help-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ownerUserId: currentUser.id,
          ownerName: currentUser.name,
          ...input,
          status: 'open',
          createdAt: now,
          updatedAt: now,
          messages: [{
            id: `message-${Date.now()}`,
            authorUserId: currentUser.id,
            authorName: currentUser.name,
            authorRole: 'user',
            body: input.message,
            createdAt: now
          }]
        };
        persistTicket(ticket);
        setTickets(current => [ticket, ...current]);
      } else {
        const result = await requestSupport('/api/support', { method: 'POST', body: JSON.stringify(input) });
        ticket = result.ticket;
        setTickets(current => [ticket, ...current]);
      }
      setSubject('');
      setMessage('');
      pushToast('Обращение создано');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const replyToTicket = async (event, ticket) => {
    event.preventDefault();
    const body = String(replyDrafts[ticket.id] || '').trim();
    if (!body) return;
    setError('');
    try {
      let updated;
      if (backendMode === 'demo') {
        const now = new Date().toISOString();
        updated = {
          ...ticket,
          status: 'open',
          updatedAt: now,
          messages: [...ticket.messages, {
            id: `message-${Date.now()}`,
            authorUserId: currentUser.id,
            authorName: currentUser.name,
            authorRole: 'user',
            body,
            createdAt: now
          }]
        };
        persistTicket(updated);
      } else {
        const result = await requestSupport(`/api/support/${encodeURIComponent(ticket.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ action: 'reply', message: body })
        });
        updated = result.ticket;
      }
      setTickets(current => current.map(item => item.id === updated.id ? updated : item));
      setReplyDrafts(current => ({ ...current, [ticket.id]: '' }));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  if (!currentUser) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <section className="rounded-[2rem] border border-slate-200 bg-white p-7 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-10">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"><LifeBuoy className="h-7 w-7" /></span>
          <h2 className="mt-5 text-2xl font-black">Поддержка путешественников</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">Войдите в аккаунт, чтобы создать обращение и видеть ответы команды.</p>
          <button type="button" onClick={() => setActiveTab('profile')} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-5 py-3 text-sm font-bold text-white">
            Перейти ко входу <ArrowRight className="h-4 w-4" />
          </button>
        </section>
        <FAQSection />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <header className="support-hero overflow-hidden rounded-[2rem] p-6 text-white shadow-xl sm:p-9">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.16em]">
          <ShieldCheck className="h-4 w-4 text-emerald-200" />Мы на связи
        </span>
        <h2 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">Поможем разобраться</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">Создайте обращение по поездке, оплате или аккаунту — вся переписка останется здесь.</p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)]">
        <section className="space-y-4">
          <header className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-indigo-700 dark:text-indigo-300">Личный центр помощи</p>
              <h3 className="mt-1 text-xl font-black">Ваши обращения</h3>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold dark:bg-slate-800">{tickets.length}</span>
          </header>

          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</p>}
          {loading && <p role="status" className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">Загружаем обращения…</p>}
          {!loading && tickets.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center dark:border-slate-700 dark:bg-slate-900">
              <CircleHelp className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-bold">Обращений пока нет</p>
              <p className="mt-1 text-xs text-slate-500">Напишите нам, если нужна помощь с выбором или поездкой.</p>
            </div>
          )}

          {tickets.map(ticket => {
            const lastMessage = ticket.messages?.[ticket.messages.length - 1];
            const newReply = lastMessage?.authorRole === 'admin';
            return (
              <article key={ticket.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{SUPPORT_CATEGORIES.find(item => item.value === ticket.category)?.label || 'Обращение'} · {ticket.id.slice(0, 12)}</p>
                    <h4 className="mt-1 break-words font-black">{ticket.subject}</h4>
                    <p className="mt-1 text-[11px] text-slate-500">Обновлено: {formatSupportDate(ticket.updatedAt)}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-[10px] font-black ${ticket.status === 'resolved' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'}`}>
                    {newReply && <span className="mr-1">•</span>}{SUPPORT_STATUS_LABELS[ticket.status] || ticket.status}
                  </span>
                </div>
                <details className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <summary className="cursor-pointer text-xs font-bold text-indigo-700 dark:text-indigo-300">{newReply ? 'Новый ответ поддержки · открыть переписку' : 'Открыть переписку'} ({ticket.messages?.length || 0})</summary>
                  <div className="mt-3 space-y-2">
                    {(ticket.messages || []).map(item => (
                      <div key={item.id} className={`rounded-xl p-3 ${item.authorRole === 'admin' ? 'bg-indigo-50 dark:bg-indigo-950/50' : 'bg-slate-50 dark:bg-slate-950'}`}>
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="text-xs font-black">{item.authorRole === 'admin' ? 'Поддержка' : item.authorName}</span>
                          <time className="text-[10px] text-slate-400">{formatSupportDate(item.createdAt)}</time>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6">{item.body}</p>
                      </div>
                    ))}
                    <form onSubmit={event => replyToTicket(event, ticket)} className="flex flex-col gap-2 pt-2 sm:flex-row">
                      <label className="sr-only" htmlFor={`reply-${ticket.id}`}>Ответить в обращении</label>
                      <input id={`reply-${ticket.id}`} value={replyDrafts[ticket.id] || ''} onChange={event => setReplyDrafts(current => ({ ...current, [ticket.id]: event.target.value }))} minLength={5} maxLength={2000} placeholder="Написать ответ…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
                      <button type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-700 px-4 py-2.5 text-xs font-bold text-white"><Send className="h-4 w-4" />Отправить</button>
                    </form>
                  </div>
                </details>
              </article>
            );
          })}
        </section>

        <aside className="space-y-5">
          <form onSubmit={createTicket} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-indigo-700 dark:text-indigo-300">Новое обращение</p>
              <h3 className="mt-1 text-lg font-black">Чем помочь?</h3>
            </div>
            <label className="block text-xs font-bold text-slate-500">Тема
              <select value={category} onChange={event => setCategory(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                {SUPPORT_CATEGORIES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-500">Кратко опишите вопрос
              <input value={subject} onChange={event => setSubject(event.target.value)} minLength={4} maxLength={140} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white" placeholder="Например, уточнить детали заявки" required />
            </label>
            <label className="block text-xs font-bold text-slate-500">Сообщение
              <textarea value={message} onChange={event => setMessage(event.target.value)} minLength={5} maxLength={2000} rows={5} className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white" placeholder="Напишите, что случилось и чем помочь…" required />
            </label>
            <p className="text-[10px] leading-5 text-slate-500">Не отправляйте пароли, коды входа, данные карт или фото документов.</p>
            <button type="submit" disabled={submitting} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-700 px-4 py-3 text-sm font-black text-white transition hover:bg-indigo-800 disabled:opacity-60">
              <Send className="h-4 w-4" />{submitting ? 'Отправляем…' : 'Создать обращение'}
            </button>
          </form>

          <FAQSection />
          <p className="flex items-center gap-2 px-1 text-[10px] text-slate-400"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />В демо-режиме переписка хранится в этом браузере.</p>
        </aside>
      </div>
    </div>
  );
}
