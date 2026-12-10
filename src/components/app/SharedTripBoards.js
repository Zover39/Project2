import { useEffect, useMemo, useState } from 'react';
import { Check, Crown, Heart, LoaderCircle, Plus, Users } from 'lucide-react';

const request = async (url, options = {}) => {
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

const moneyValue = raw => Math.max(0, Math.round(Number(raw) || 0));

export default function SharedTripBoards({ app }) {
  const { backendMode, backendAuthMethod, currentUser, hotels, formatMoney, openHotel, pushToast, setActiveTab } = app;
  const [boards, setBoards] = useState([]);
  const [activeBoardId, setActiveBoardId] = useState('');
  const [title, setTitle] = useState('');
  const [budget, setBudget] = useState('');
  const [inviteIdentity, setInviteIdentity] = useState('');
  const [hotelId, setHotelId] = useState('');
  const [voteComments, setVoteComments] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const activeBoard = boards.find(board => board.id === activeBoardId) || boards[0] || null;
  const inviteByEmail = backendAuthMethod !== 'sms';
  const availableHotels = useMemo(
    () => hotels.filter(hotel => hotel.status !== 'archived' && !activeBoard?.hotels.some(item => String(item.hotel.id) === String(hotel.id))),
    [hotels, activeBoard]
  );

  const loadBoards = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await request('/api/shared-trips');
      setBoards(data.boards || []);
      setActiveBoardId(current => data.boards?.some(board => board.id === current) ? current : data.boards?.[0]?.id || '');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (backendMode !== 'backend' || !currentUser) {
      setLoading(false);
      return undefined;
    }
    loadBoards();
    window.addEventListener('focus', loadBoards);
    return () => window.removeEventListener('focus', loadBoards);
  }, [backendMode, currentUser?.id]);

  const runAction = async (board, input) => {
    if (!board || saving) return;
    setSaving(true);
    setError('');
    try {
      const data = await request(`/api/shared-trips/${board.id}`, {
        method: 'PATCH',
        body: JSON.stringify(input)
      });
      setBoards(current => current.map(item => item.id === data.board.id ? data.board : item));
      pushToast('Изменения сохранены');
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const createBoard = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const data = await request('/api/shared-trips', {
        method: 'POST',
        body: JSON.stringify({ title, budget: moneyValue(budget) })
      });
      setBoards(current => [data.board, ...current]);
      setActiveBoardId(data.board.id);
      setTitle('');
      setBudget('');
      pushToast('Совместная подборка создана');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const inviteMember = async event => {
    event.preventDefault();
    if (!inviteIdentity.trim()) return;
    const identity = inviteByEmail
      ? { email: inviteIdentity.trim() }
      : { phone: inviteIdentity.trim() };
    if (await runAction(activeBoard, { action: 'invite_member', ...identity })) setInviteIdentity('');
  };

  const addHotel = async event => {
    event.preventDefault();
    const hotel = hotels.find(item => String(item.id) === String(hotelId));
    if (!hotel) return;
    if (await runAction(activeBoard, {
      action: 'add_hotel',
      hotel: {
        id: hotel.id,
        name: hotel.name,
        country: hotel.country,
        city: hotel.city,
        stars: Number(hotel.stars) || 0,
        rating: Number(hotel.rating) || 0,
        price: Number(hotel.price) || 0,
        meal: hotel.meal || '',
        beach: hotel.beach || '',
        image: hotel.image || ''
      }
    })) setHotelId('');
  };

  if (backendMode !== 'backend' || !currentUser) {
    return (
      <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Users className="mx-auto h-10 w-10 text-indigo-600" />
        <h2 className="mt-4 text-2xl font-black">Совместный выбор отеля</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500">
          Создайте подборку, пригласите друзей по подтверждённому контакту, соберите голоса и выберите отель вместе.
          Для синхронизации между устройствами нужен вход в аккаунт.
        </p>
        <button onClick={() => setActiveTab('profile')} className="mt-5 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white">
          Войти или создать аккаунт
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <div className="rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-800 to-violet-700 p-6 text-white shadow-xl sm:p-8">
        <div className="flex items-start gap-4">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15"><Users className="h-6 w-6" /></div>
          <div>
            <h2 className="text-2xl font-black sm:text-3xl">Выбирайте поездку вместе</h2>
            <p className="mt-2 max-w-2xl text-sm text-indigo-100">
              Добавьте варианты отелей, пригласите участников по номеру телефона, подтвердите предпочтения голосами и зафиксируйте общий выбор.
            </p>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.7fr)]">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-black">Мои подборки</h3>
              <p className="mt-1 text-xs text-slate-500">Доступ появится после входа с тем же подтверждённым контактом.</p>
            </div>
            <select
              aria-label="Выбрать совместную подборку"
              value={activeBoard?.id || ''}
              onChange={event => setActiveBoardId(event.target.value)}
              className="max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Выберите подборку</option>
              {boards.map(board => <option key={board.id} value={board.id}>{board.title}</option>)}
            </select>
          </div>

          <form onSubmit={createBoard} className="grid gap-3 sm:grid-cols-[1fr_12rem_auto]">
            <input required minLength={3} maxLength={100} value={title} onChange={event => setTitle(event.target.value)} placeholder="Например, отпуск в июле" className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-800" />
            <input type="number" min="0" max="1000000000" value={budget} onChange={event => setBudget(event.target.value)} placeholder="Бюджет, ₸ (необязательно)" className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-800" />
            <button disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Создать
            </button>
          </form>

          {loading ? (
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-5 text-sm text-slate-500 dark:bg-slate-800"><LoaderCircle className="h-4 w-4 animate-spin" /> Загружаем подборки…</div>
          ) : !activeBoard ? (
            <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500 dark:bg-slate-800">Создайте первую подборку — после этого можно будет пригласить друзей.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-black">{activeBoard.title}</h4>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${activeBoard.status === 'decided' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}`}>
                      {activeBoard.status === 'decided' ? 'Выбор сделан' : 'Идёт голосование'}
                    </span>
                  </div>
                  {activeBoard.budget > 0 && <p className="mt-1 text-xs text-slate-500">Общий бюджет: {formatMoney(activeBoard.budget)} ₸</p>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeBoard.members.map(member => (
                    <span key={member.userId || `${member.role}-${member.name}`} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold dark:bg-slate-700">
                      {member.role === 'owner' && <Crown className="h-3 w-3 text-amber-500" />}{member.name}
                    </span>
                  ))}
                </div>
              </div>

              {activeBoard.isOwner && activeBoard.status === 'voting' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <form onSubmit={inviteMember} className="flex gap-2">
                    <input
                      type={inviteByEmail ? 'email' : 'tel'}
                      required
                      value={inviteIdentity}
                      onChange={event => setInviteIdentity(event.target.value)}
                      placeholder={inviteByEmail ? 'friend@example.com' : '+7 700 000 00 00'}
                      aria-label={inviteByEmail ? 'Подтверждённый email участника' : 'Подтверждённый телефон участника'}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button disabled={saving} className="rounded-xl border border-indigo-200 px-3 text-sm font-bold text-indigo-700 dark:border-indigo-800 dark:text-indigo-300">Пригласить</button>
                  </form>
                  <form onSubmit={addHotel} className="flex gap-2">
                    <select required value={hotelId} onChange={event => setHotelId(event.target.value)} aria-label="Отель для добавления" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800">
                      <option value="">Добавить отель из каталога</option>
                      {availableHotels.map(hotel => <option key={hotel.id} value={hotel.id}>{hotel.name}</option>)}
                    </select>
                    <button disabled={saving || !availableHotels.length} aria-label="Добавить отель" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white disabled:opacity-50"><Plus className="h-4 w-4" /></button>
                  </form>
                </div>
              )}

              {!activeBoard.hotels.length ? (
                <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">Добавьте отели из каталога, чтобы участники могли проголосовать.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {activeBoard.hotels.map(({ hotel, votes }) => {
                    const mine = votes.find(vote => vote.userId === currentUser.id);
                    const likes = votes.filter(vote => vote.vote === 'like').length;
                    const chosen = activeBoard.chosenHotelId === String(hotel.id);
                    return (
                      <article key={hotel.id} className={`overflow-hidden rounded-2xl border bg-white dark:bg-slate-900 ${chosen ? 'border-emerald-400 ring-2 ring-emerald-100 dark:ring-emerald-950' : 'border-slate-200 dark:border-slate-800'}`}>
                        <button type="button" onClick={() => openHotel(hotels.find(item => String(item.id) === String(hotel.id)) || hotel)} className="block w-full text-left">
                          {hotel.image && <img src={hotel.image} alt="" className="h-36 w-full object-cover" />}
                          <div className="p-4">
                            <div className="flex items-start justify-between gap-2">
                              <h5 className="font-black">{hotel.name}</h5>
                              {chosen && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-black text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"><Check className="h-3 w-3" /> Выбрано</span>}
                            </div>
                            <p className="mt-1 text-xs text-slate-500">{hotel.city}, {hotel.country} · {hotel.stars}★</p>
                            <p className="mt-2 text-sm font-bold">{formatMoney(hotel.price)} ₸ <span className="font-normal text-slate-500">ориентир из каталога</span></p>
                          </div>
                        </button>
                        <div className="space-y-2 border-t border-slate-100 p-4 dark:border-slate-800">
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500"><Heart className="h-3.5 w-3.5 text-rose-500" /> {likes} за · {votes.length} голос(а)</p>
                          {votes.filter(vote => vote.comment).map(vote => <p key={vote.userId} className="text-xs text-slate-500">{vote.userName}: «{vote.comment}»</p>)}
                          {activeBoard.status === 'voting' && (
                            <>
                              <input maxLength={280} value={voteComments[hotel.id] || ''} onChange={event => setVoteComments(current => ({ ...current, [hotel.id]: event.target.value }))} placeholder="Комментарий к голосу (необязательно)" aria-label={`Комментарий к голосу за ${hotel.name}`} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
                              <div className="flex gap-2">
                                <button disabled={saving} onClick={() => runAction(activeBoard, { action: 'vote', hotelId: String(hotel.id), vote: 'like', comment: voteComments[hotel.id] || '' })} className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold ${mine?.vote === 'like' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'}`}>Нравится</button>
                                <button disabled={saving} onClick={() => runAction(activeBoard, { action: 'vote', hotelId: String(hotel.id), vote: 'pass', comment: voteComments[hotel.id] || '' })} className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold ${mine?.vote === 'pass' ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>Не подходит</button>
                                {activeBoard.isOwner && <button title="Зафиксировать выбор" aria-label={`Выбрать ${hotel.name}`} disabled={saving} onClick={() => runAction(activeBoard, { action: 'decide', hotelId: String(hotel.id) })} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white"><Check className="h-4 w-4" /></button>}
                              </div>
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
        <aside className="h-fit rounded-2xl border border-indigo-100 bg-indigo-50 p-5 text-sm dark:border-indigo-900 dark:bg-indigo-950/40">
          <h3 className="font-black text-indigo-950 dark:text-indigo-100">Как это работает</h3>
          <ol className="mt-3 list-inside list-decimal space-y-2 text-indigo-900/80 dark:text-indigo-200">
            <li>Создайте отдельную подборку для поездки.</li>
            <li>Пригласите друзей по подтверждённому email или телефону.</li>
            <li>Добавьте несколько отелей из каталога и проголосуйте.</li>
            <li>Владелец фиксирует итоговый вариант.</li>
          </ol>
          <p className="mt-4 border-t border-indigo-200 pt-3 text-xs leading-relaxed text-indigo-800/80 dark:border-indigo-900 dark:text-indigo-200/80">
            Цены каталога и оценка бюджета демонстрационные: наличие, тариф и итоговую стоимость нужно подтвердить отдельно.
          </p>
        </aside>
      </div>
    </section>
  );
}
