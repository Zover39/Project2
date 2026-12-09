export const SUPPORT_CATEGORIES = [
  { value: 'booking', label: 'Заявка и бронирование' },
  { value: 'payment', label: 'Оплата и цена' },
  { value: 'trip', label: 'Подготовка к поездке' },
  { value: 'account', label: 'Аккаунт' },
  { value: 'other', label: 'Другой вопрос' }
];

export const SUPPORT_STATUS_LABELS = {
  open: 'Открыто',
  resolved: 'Решено'
};

export const readDemoSupportTickets = () => {
  if (typeof window === 'undefined') return [];
  try {
    const tickets = JSON.parse(window.localStorage.getItem(DEMO_SUPPORT_KEY) || '[]');
    return Array.isArray(tickets) ? tickets : [];
  } catch {
    return [];
  }
};

export const saveDemoSupportTickets = tickets => {
  window.localStorage.setItem(DEMO_SUPPORT_KEY, JSON.stringify(tickets));
};

export const formatSupportDate = value => {
  if (!value) return 'Только что';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
};
