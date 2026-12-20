import { load, suite } from './_load.mjs';
const { code } = await load('profile-finish-body');
const t = suite();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const A = '9000000000000975';
const prof = { first: 'Demo', last: 'Person', position: 'Tester', company: 'Acme', city: 'Ташкент', lang: 'uz' };
const render = (kind, extra) => Object.assign({ writeKind: kind, profile: prof, now: '2026-12-20T10:00:00.000Z' }, extra || {});
const run = (kind, extra, top) => code(Object.assign({ render: render(kind, extra), telegramId: A, firstName: 'Tg', lastName: 'User' }, top || {}));

let r = await run('finish');
t.ok(eq(r, { items: [{ api: 'profile-upsert', body: { telegram_id: A, first_name: 'Tg', last_name: 'User', profile_first_name: 'Demo',
  profile_last_name: 'Person', position: 'Tester', company: 'Acme', city: 'Ташкент', profile_completed_at: '2026-12-20T10:00:00.000Z', lang: 'uz' } }], broken: false }), 'finish → full body');
r = await run('finish_no_event');
t.ok(r.items.length === 1 && r.items[0].api === 'profile-upsert', 'finish_no_event → one call');
for (const k of ['card', 'finish_lite', 'consent', 'declined', 'ignore', '', undefined]) {
  r = await run(k);
  t.ok(eq(r, { items: [], broken: false }), `${k} → no call`);
}
r = await run('finish', { profile: { first: 'Demo', last: 'Person', position: 'Tester', company: '', city: '  ', lang: '' } }, { lastName: '' });
const b = r.items[0].body;
t.ok(b.company === null && b.city === null && b.lang === null && b.last_name === null, 'empty → null (keep)');
r = await run('finish', { profile: Object.assign({}, prof, { city: 'x'.repeat(300), position: '  Lead  ' }) });
t.ok(r.items[0].body.city.length === 256 && r.items[0].body.position === 'Lead', 'trim and cut to 256');
for (const l of ['de', 'RU', 'ru-RU', 1]) {
  r = await run('finish', { profile: Object.assign({}, prof, { lang: l }) });
  t.ok(r.items[0].body.lang === null, `lang ${JSON.stringify(l)} → null`);
}
r = await run('finish', { now: '' });
t.ok(Number.isFinite(Date.parse(r.items[0].body.profile_completed_at)), 'no now → current time');
r = await run('finish', { profile: null });
t.ok(r.items[0].body.profile_first_name === null && r.items[0].body.position === null, 'no profile → nulls');
for (const bad of ['', '0', '012', 'abc', "{{trigger['output'].data.telegramId}}", '1'.repeat(17)]) {
  r = await run('finish', {}, { telegramId: bad });
  t.ok(eq(r, { items: [], broken: true }), `bad id ${JSON.stringify(bad).slice(0, 20)} → broken`);
}
r = await run('card', {}, { telegramId: '' });
t.ok(eq(r, { items: [], broken: false }), 'non-finish never broken');
r = await code({ render: 'x' });
t.ok(eq(r, { items: [], broken: false }), 'bad render → nothing');
const keys = Object.keys((await run('finish')).items[0].body).sort();
t.ok(eq(keys, ['city', 'company', 'first_name', 'lang', 'last_name', 'position', 'profile_completed_at', 'profile_first_name', 'profile_last_name', 'telegram_id']), 'only write allow-list fields');
t.done('profile-finish-body');
