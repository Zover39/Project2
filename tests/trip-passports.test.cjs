const test = require('node:test');
const assert = require('node:assert/strict');
const { tripPassportSchema } = require('../src/server/trip-passports');

test('trip passport fills optional sections with safe defaults', () => {
  assert.deepEqual(tripPassportSchema.parse({}), {
    items: [],
    checklist: {},
    tasks: [],
    notes: '',
    contact: { name: '', phone: '', details: '' }
  });
});

test('trip passport rejects invalid event times and oversized notes', () => {
  const invalidTime = tripPassportSchema.safeParse({
    items: [{ id: 'event-1', title: 'Встреча', date: '2026-12-10', time: '25:70' }]
  });
  const invalidDate = tripPassportSchema.safeParse({
    tasks: [{ id: 'task-1', title: 'Проверить документы', dueDate: '2026-02-30' }]
  });
  const oversizedNotes = tripPassportSchema.safeParse({ notes: 'x'.repeat(2001) });

  assert.equal(invalidTime.success, false);
  assert.equal(invalidDate.success, false);
  assert.equal(oversizedNotes.success, false);
});
