import { load, suite } from './_load.mjs';
const decide = (await load('reg-api-decide')).code;
const gate = (await load('reg-api-id-gate')).code;
const sd = (await load('self-delete-gate')).code;
const st = suite();
const ok = (c, m) => st.ok(c, m);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const A = '9000000000000977';
const cell = (o) => ({ cells: Object.fromEntries(Object.entries(o).map(([k, v], i) => ['f' + i, { fieldName: k, value: v }])) });
const T = {}; for (const k of ['id.err.unavailable','profile.pdn_in_id','reg.err.pdn_required','profile.err','reg.err.bad_request','reg.done','reg.err.profile_required','reg.already','reg.no_seats','common.err.event_not_found','profile.delete.done','profile.delete.forbidden','profile.delete.confirm_required','cancel.done','id.err.module_required','id.err.base_required','id.err.withdraw_pending','profile.delete.author']) T[k] = '<' + k + '>';
const prof = { profile_first_name: 'Demo', profile_last_name: 'Person', position: 'Dev', company: 'Acme', city: 'Tashkent', profile_completed_at: '2026-12-01T00:00:00Z' };
const idAns = (found, p, mailing) => [{ ok: true, status: 200, body: found ? { ok: true, found: true, profile: p, mailing } : { ok: true, found: false, profile: {} } }];
const ev = cell({ id: 'demo-ev', title: 'Demo', status: 'published', capacity: '10', format: 'offline' });
const base = { telegramId: A, now: '2026-12-20T10:00:00.000Z', texts: T, myRegs: [], eventRegs: [], eventRecords: [], contactRows: [cell({ telegram_id: A, lang: 'uz' })], vMailing: '1', vWithdraw: '1' };
const req = { profileFirst: 'Demo', profileLast: 'Person', profilePosition: 'Dev', profileCompany: '', profileCity: 'Tashkent' };

// ID failure → id_error for actions that need ID
for (const action of ['profile_get', 'profile_save', 'register']) {
  for (const bad of [[], [{ ok: false, status: 0, body: {} }], [{ ok: true, status: 200, body: { ok: true } }], [{ ok: true, status: 500, body: { ok: true, found: false } }]]) {
    const r = await decide({ ...base, action, idRead: bad, eventId: 'demo-ev', ...req });
    ok(r.outcome === 'id_error' && r.httpStatus === 503 && r.text === '<id.err.unavailable>' && eq(r.upsertItems, []) && eq(r.mailingItems, []), `${action} id fail ${JSON.stringify(bad)}`);
  }
}
// actions that do not need ID pass without it
let r = await decide({ ...base, action: 'mine', idRead: [] });
ok(r.outcome === 'mine' && r.ok, 'mine without ID');
r = await decide({ ...base, action: 'set_lang', lang: 'en', idRead: [] });
ok(r.outcome === 'profile_saved' && r.lang === 'en' && eq(r.upsertItems, []) && eq(r.mailingItems, []), 'set_lang without ID and without profile');
r = await decide({ ...base, action: 'set_lang', lang: 'de', idRead: [] });
ok(r.httpStatus === 400 && r.error === 'bad_request', 'set_lang bad lang');
r = await decide({ ...base, action: 'delete_account', confirm: true, idRead: [] });
ok(r.outcome === 'delete_account' && r.ok, 'delete without ID');
r = await decide({ ...base, action: 'delete_account', confirm: true, targetTelegramId: '9000000000000978', idRead: [] });
ok(r.httpStatus === 403, 'delete other id → 403');
// profile_get
r = await decide({ ...base, action: 'profile_get', idRead: idAns(true, prof, true) });
ok(r.outcome === 'profile' && eq(r.profile, { first: 'Demo', last: 'Person', position: 'Dev', company: 'Acme', city: 'Tashkent' }) && r.consentMarketing === true && r.lang === 'uz' && r.pdnDone === '<profile.pdn_in_id>', 'profile_get found');
r = await decide({ ...base, action: 'profile_get', idRead: idAns(false), contactRows: [] });
ok(r.outcome === 'profile' && r.ok && eq(r.profile, { first: '', last: '', position: '', company: '', city: '' }) && r.consentMarketing === false && r.lang === '' && r.pdnDone === '', 'profile_get not found');
// profile_save
r = await decide({ ...base, action: 'profile_save', idRead: idAns(false), ...req });
ok(r.httpStatus === 400 && r.error === 'pdn_required' && eq(r.upsertItems, []), 'save without consents');
r = await decide({ ...base, action: 'profile_save', idRead: idAns(true, prof, false), ...req, profileFirst: 'D' });
ok(r.httpStatus === 400 && r.error === 'validation', 'save invalid');
r = await decide({ ...base, action: 'profile_save', idRead: idAns(true, prof, false), ...req });
ok(r.outcome === 'profile_saved' && eq(r.upsertItems, [{ api: 'profile-upsert', body: { telegram_id: A, profile_first_name: 'Demo', profile_last_name: 'Person', position: 'Dev', company: null, city: 'Tashkent', profile_completed_at: null, clear: ['company'] } }]) && eq(r.mailingItems, []), 'save, company cleared, no toggle');
r = await decide({ ...base, action: 'profile_save', idRead: idAns(true, { ...prof, company: null, profile_completed_at: null }, false), ...req, consentMarketing: true });
ok(eq(r.upsertItems[0].body, { telegram_id: A, profile_first_name: 'Demo', profile_last_name: 'Person', position: 'Dev', company: null, city: 'Tashkent', profile_completed_at: '2026-12-20T10:00:00.000Z' }), 'save: no clear when empty, completed_at set when not done');
ok(eq(r.mailingItems, [{ api: 'consent-set', body: { telegram_id: A, purpose: 'mailing', module: 'events', action: 'grant', text_version: 'mailing.events.v1.uz' } }]) && r.consentMarketing === true, 'save toggle on → grant');
r = await decide({ ...base, action: 'profile_save', idRead: idAns(true, prof, true), ...req, consentMarketing: false, contactRows: [] });
ok(eq(r.mailingItems[0].body, { telegram_id: A, purpose: 'mailing', module: 'events', action: 'withdraw', text_version: 'withdraw.mailing.v1.ru' }), 'save toggle off → withdraw, ru fallback');
r = await decide({ ...base, action: 'profile_save', idRead: idAns(true, prof, true), ...req, consentMarketing: true });
ok(eq(r.mailingItems, []), 'save same mailing → no call');
r = await decide({ ...base, action: 'profile_save', idRead: idAns(true, prof, true), ...req, consentMarketing: false, vWithdraw: '' });
ok(r.outcome === 'id_error' && eq(r.upsertItems, []), 'bad withdraw version → id_error');
// register
const evb = { ...base, eventId: 'demo-ev', eventRecords: [ev] };
r = await decide({ ...evb, action: 'register', idRead: idAns(false), ...req });
ok(r.httpStatus === 400 && r.error === 'pdn_required', 'register without consents');
r = await decide({ ...evb, action: 'register', idRead: idAns(true, prof, false) });
ok(r.outcome === 'registered' && r.regId === 'demo-ev-' + A && eq(r.upsertItems, []) && eq(r.mailingItems, []) && r.consentMarketing === false, 'register, profile done');
r = await decide({ ...evb, action: 'register', idRead: idAns(true, prof, false), consentMarketing: true });
ok(r.mailingItems.length === 1 && r.mailingItems[0].body.action === 'grant' && r.consentMarketing === true, 'register + sheet mailing → grant');
r = await decide({ ...evb, action: 'register', idRead: idAns(true, prof, true), consentMarketing: false });
ok(eq(r.mailingItems, []) && r.consentMarketing === true, 'unchecked sheet never withdraws');
r = await decide({ ...evb, action: 'register', idRead: idAns(true, { ...prof, profile_completed_at: null }, false) });
ok(r.httpStatus === 400 && r.error === 'profile_required', 'register, no profile, invalid sheet');
r = await decide({ ...evb, action: 'register', idRead: idAns(true, { profile_completed_at: null }, false), ...req, profileCompany: 'Acme' });
ok(r.outcome === 'registered_profile' && eq(r.upsertItems[0].body, { telegram_id: A, profile_first_name: 'Demo', profile_last_name: 'Person', position: 'Dev', company: 'Acme', city: 'Tashkent', profile_completed_at: '2026-12-20T10:00:00.000Z' }), 'register with sheet profile → upsert');
r = await decide({ ...evb, action: 'register', idRead: idAns(true, prof, false), eventRecords: [cell({ id: 'demo-ev', status: 'cancelled' })] });
ok(r.httpStatus === 409 && eq(r.upsertItems, []), 'declined → no writes');
r = await decide({ ...evb, action: 'register', idRead: idAns(true, prof, false), eventRegs: [cell({ event_id: 'demo-ev', telegram_id: A, status: 'registered' })] });
ok(r.outcome === 'existing' && eq(r.mailingItems, []), 'existing');
r = await decide({ ...evb, action: 'cancel', idRead: [] });
ok(r.httpStatus === 404, 'cancel without ID read');

// gate
const okA = [{ ok: true, status: 200, body: { ok: true, written: true } }];
const dec = await decide({ ...base, action: 'profile_save', idRead: idAns(true, prof, false), ...req, consentMarketing: true });
let g = await gate({ stage: 'pre', decision: dec, upsertCollected: okA, texts: T });
ok(eq(g.mailingItems, dec.mailingItems), 'pre: upsert ok → mailing planned');
g = await gate({ stage: 'pre', decision: dec, upsertCollected: [{ ok: false, status: 403, body: { ok: false, reason: 'no_consent' } }], texts: T });
ok(eq(g.mailingItems, []) && g.outcome === 'id_error', 'pre: upsert fail → no mailing');
g = await gate({ stage: 'final', decision: dec, upsertCollected: okA, mailingCollected: [{ ok: true, status: 200, body: { ok: true } }], texts: T });
ok(g.outcome === 'profile_saved' && g.ok && g.httpStatus === 200 && g.consentMarketing === true && g.profile.first === 'Demo', 'final ok');
g = await gate({ stage: 'final', decision: dec, upsertCollected: okA, mailingCollected: [{ ok: false, status: 409, body: { ok: false, reason: 'module_required' } }], texts: T });
ok(g.outcome === 'id_error' && g.httpStatus === 409 && g.reason === 'module_required' && g.text === '<id.err.module_required>' && eq(g.profile, {}), 'final 409 known');
g = await gate({ stage: 'final', decision: dec, upsertCollected: okA, mailingCollected: [], texts: T });
ok(g.outcome === 'id_error' && g.httpStatus === 503 && g.text === '<id.err.unavailable>', 'final mailing missing');
g = await gate({ stage: 'final', decision: dec, upsertCollected: [], mailingCollected: [], texts: T });
ok(g.outcome === 'id_error' && g.httpStatus === 503, 'final upsert missing');
const dmine = await decide({ ...base, action: 'mine', idRead: [] });
g = await gate({ stage: 'final', decision: dmine, upsertCollected: [], mailingCollected: [], texts: T });
ok(g.outcome === 'mine' && g.ok && g.httpStatus === 200, 'final no writes → passthrough');
const derr = await decide({ ...base, action: 'profile_get', idRead: [] });
g = await gate({ stage: 'final', decision: derr, upsertCollected: '', mailingCollected: '', texts: T });
ok(g.outcome === 'id_error' && g.httpStatus === 503, 'final passes decide id_error');

// self-delete
let s = await sd({ stage: 'plan', telegramId: A, authorRows: [] });
ok(s.author === false && eq(s.items, [{ api: 'account-delete', body: { telegram_id: A } }]), 'plan: not author → call');
s = await sd({ stage: 'plan', telegramId: A, authorRows: [{ id: 'x' }] });
ok(s.author === true && eq(s.items, []), 'plan: author → no call');
s = await sd({ stage: 'plan', telegramId: '', authorRows: [] });
ok(eq(s.items, []), 'plan: bad id → no call');
const del = (mods) => [{ ok: true, status: 200, body: { ok: true, deleted: true, modules: mods } }];
s = await sd({ stage: 'local', telegramId: A, authorRows: [], idCollected: del(['events']) });
ok(s.idOk && s.viaEvent && eq(s.items, []), 'local: events in modules → event does it');
s = await sd({ stage: 'local', telegramId: A, authorRows: [], idCollected: del([]) });
ok(s.idOk && !s.viaEvent && eq(s.items, [{ telegramId: A }]), 'local: no events → delete here');
s = await sd({ stage: 'local', telegramId: A, authorRows: [], idCollected: [{ ok: false, status: 0, body: {} }] });
ok(!s.idOk && eq(s.items, []), 'local: ID fail → nothing');
s = await sd({ stage: 'result', telegramId: A, authorRows: [{}], texts: T });
ok(s.httpStatus === 409 && s.error === 'author_of_events' && s.text === '<profile.delete.author>', 'result: author');
s = await sd({ stage: 'result', telegramId: A, authorRows: [], idCollected: [{ ok: true, status: 401, body: { ok: false } }], texts: T });
ok(s.httpStatus === 503 && s.text === '<id.err.unavailable>', 'result: ID fail');
s = await sd({ stage: 'result', telegramId: A, authorRows: [], idCollected: del(['events']), texts: T });
ok(s.httpStatus === 200 && s.ok && s.text === '<profile.delete.done>', 'result: ok via event');
s = await sd({ stage: 'result', telegramId: A, authorRows: [], idCollected: del([]), localCollected: [{ done: true, deleted: true }], texts: T });
ok(s.ok, 'result: ok locally');
let threw = false; try { await sd({ stage: 'result', telegramId: A, authorRows: [], idCollected: del([]), localCollected: [], texts: T }); } catch (e) { threw = /delete_incomplete/.test(e.message); }
ok(threw, 'result: local fail → throw');
st.done('reg-api.test.mjs');
