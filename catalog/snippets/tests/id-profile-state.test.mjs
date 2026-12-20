import { load, suite } from './_load.mjs';
const { code } = await load('id-profile-state');
const t = suite();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rec = (lang) => ({ cells: { f1: { fieldName: 'telegram_id', value: '9000000000000974' }, f2: { fieldName: 'lang', value: lang } } });
const ans = (body, extra) => Object.assign({ ok: true, status: 200, body, reason: 'ok' }, extra || {});
const full = { profile_first_name: 'Demo', profile_last_name: 'Person', position: 'Tester', profile_completed_at: '2026-12-01' };

let r = await code({ answer: ans({ ok: true, found: true, profile: full, mailing: false }), contacts: [rec('ru')] });
t.ok(eq(r, { idOk: true, found: true, profileDone: true, profileLine: 'Demo Person · Tester', needsLang: false }), 'complete profile');
r = await code({ answer: ans({ ok: true, found: true, profile: Object.assign({}, full, { position: null }) }), contacts: { records: [rec('uz')] } });
t.ok(r.profileLine === 'Demo Person' && r.needsLang === false, 'no position, records wrapper');
r = await code({ answer: ans({ ok: true, found: true, profile: Object.assign({}, full, { profile_completed_at: null }) }), contacts: [rec('en')] });
t.ok(r.found === true && r.profileDone === false && r.profileLine === '', 'found, not completed → no line');
r = await code({ answer: ans({ ok: true, found: true, profile: Object.assign({}, full, { profile_completed_at: '  ' }) }), contacts: [] });
t.ok(r.profileDone === false && r.needsLang === true, 'blank completed_at, no contact row');
r = await code({ answer: ans({ ok: true, found: false, profile: {} }), contacts: [rec('ru')] });
t.ok(eq(r, { idOk: true, found: false, profileDone: false, profileLine: '', needsLang: false }), 'unknown person');
r = await code({ answer: ans({ ok: true, found: false, profile: full }), contacts: [rec('ru')] });
t.ok(r.profileDone === false && r.profileLine === '', 'found:false ignores any profile');

for (const [name, a] of [
  ['ok false', { ok: false, status: 0, body: {}, reason: 'network' }],
  ['http 401', { ok: false, status: 401, body: { ok: false, reason: 'bad_signature' }, reason: 'http_401' }],
  ['status 204', ans({ ok: true, found: false }, { status: 204 })],
  ['ok as string', ans({ ok: true, found: true, profile: full }, { ok: 'true' })],
  ['found missing', ans({ ok: true, profile: full })],
  ['found as string', ans({ ok: true, found: 'true', profile: full })],
  ['body ok false', ans({ ok: false, found: true, profile: full })],
  ['no body', { ok: true, status: 200 }],
  ['garbage', 'x'],
  ['null', null],
]) {
  r = await code({ answer: a, contacts: [rec('ru')] });
  t.ok(r.idOk === false && r.found === false && r.profileDone === false && r.profileLine === '' && r.needsLang === false, `${name} → ID unavailable`);
}
for (const [v, need] of [['ru', false], ['uz', false], ['en', false], [' ru ', false], ['', true], ['de', true], ['RU', true], [null, true]]) {
  r = await code({ answer: ans({ ok: true, found: false, profile: {} }), contacts: [rec(v)] });
  t.ok(r.needsLang === need, `lang ${JSON.stringify(v)} → needsLang ${need}`);
}
r = await code({ answer: ans({ ok: true, found: false, profile: {} }), contacts: 'x' });
t.ok(r.needsLang === true, 'bad contacts → needs lang');
t.done('id-profile-state');
