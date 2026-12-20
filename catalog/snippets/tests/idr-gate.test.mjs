import { load, suite } from './_load.mjs';
const { code } = await load('idr-gate');
const t = suite();
const A = '9000000000000972';
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const base = { telegram_id: A, first_name: 'Тест', last_name: 'Тестов', username: 'test_972' };

let r = await code({ ...base, stored: true, failed: '' });
t.ok(eq(r.items, [{ telegramId: A, firstName: 'Тест', lastName: 'Тестов', username: 'test_972' }]), 'new key → one item');
r = await code({ ...base, stored: 'true' });
t.ok(r.items.length === 1, 'string true, no error input → one item');
r = await code({ ...base, stored: false });
t.ok(eq(r.items, []), 'key already there → no call');
r = await code({ ...base, stored: 'false' });
t.ok(eq(r.items, []), 'string false → no call');
r = await code({ ...base });
t.ok(eq(r.items, []), 'stored missing → no call');
r = await code({ ...base, stored: true, failed: { message: 'store down' } });
t.ok(eq(r.items, []), 'store error → no call');
r = await code({ ...base, stored: true, failed: 'boom' });
t.ok(eq(r.items, []), 'store error string → no call');
r = await code({ ...base, stored: true, failed: {} });
t.ok(r.items.length === 1, 'empty error object → no error');
r = await code({ ...base, stored: true, failed: null });
t.ok(r.items.length === 1, 'null error → no error');
r = await code({ stored: true, telegram_id: A, first_name: 'Тест' });
t.ok(eq(r.items[0], { telegramId: A, firstName: 'Тест', lastName: '', username: '' }), 'missing names → empty strings');
r = await code({ stored: true, telegram_id: A, first_name: 'Тест', last_name: 7, username: { a: 1 } });
t.ok(r.items[0].lastName === '' && r.items[0].username === '', 'non-strings → empty');
r = await code({ stored: true, telegram_id: 9000000000000972, first_name: 'Тест' });
t.ok(r.items[0].telegramId === A, 'numeric id → string');
for (const bad of ['', '0123', '12345678901234567', "{{step_1['output'].tgId}}", null]) {
  r = await code({ ...base, telegram_id: bad, stored: true });
  t.ok(eq(r.items, []), `bad id ${String(bad)} → no call`);
}
t.done('idr-gate');
