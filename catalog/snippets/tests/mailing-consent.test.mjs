import { load, suite } from './_load.mjs';
const plan = (await load('mailing-consent')).code;
const gate = (await load('mailing-consent-gate')).code;
const t = suite();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const A = '9000000000000976';
const d = (step, ev) => JSON.stringify({ eventId: ev === undefined ? 'demo-ev' : ev, utm: 'u', profile: {}, step });
const base = { telegramId: A, lang: 'en', v_mailing: '1' };

let r = await plan({ ...base, callbackData: 'reg:mkt:yes', sessionDraft: d('await_marketing') });
t.ok(r.isYes === true && r.consentValue === 'true' && r.eventId === 'demo-ev' && r.eventIdOrNone === 'demo-ev' && r.utm === 'u', 'yes keeps old fields');
t.ok(eq(r.callItems, [{ api: 'consent-set', body: { telegram_id: A, purpose: 'mailing', module: 'events', action: 'grant', text_version: 'mailing.events.v1.en' } }]) && r.broken === false, 'yes → one mailing grant');
r = await plan({ ...base, callbackData: 'reg:mkt:no', sessionDraft: d('await_marketing', '') });
t.ok(r.isYes === false && eq(r.callItems, []) && r.broken === false && r.eventIdOrNone === '__none__', 'no → no call, sentinel');
for (const step of ['ob_city', 'ob_age', '', 'await_marketing ']) {
  r = await plan({ ...base, callbackData: 'reg:mkt:yes', sessionDraft: d(step) });
  t.ok(r.isYes === false && eq(r.callItems, []), `yes on step ${JSON.stringify(step)} → treated as no`);
}
r = await plan({ ...base, callbackData: 'reg:mkt:yes', sessionDraft: 'x' });
t.ok(r.isYes === false && eq(r.callItems, []), 'bad draft → no');
for (const bad of [{ telegramId: '' }, { telegramId: '01' }, { lang: 'de' }, { lang: '' }, { v_mailing: '' }, { v_mailing: '0' }, { v_mailing: 'v1' }]) {
  r = await plan({ ...base, ...bad, callbackData: 'reg:mkt:yes', sessionDraft: d('await_marketing') });
  t.ok(r.broken === true && eq(r.callItems, []) && r.isYes === true, `bad ${JSON.stringify(bad)} → broken`);
}

const okAns = [{ ok: true, status: 200, body: { ok: true }, reason: 'ok' }];
const yesPlan = await plan({ ...base, callbackData: 'reg:mkt:yes', sessionDraft: d('await_marketing') });
const noPlan = await plan({ ...base, callbackData: 'reg:mkt:no', sessionDraft: d('await_marketing') });
let g = await gate({ plan: yesPlan, collected: okAns });
t.ok(g.idError === false && eq(g.session, { scenario: '-', step: '-', updated_at: '' }), 'yes + ok → close session');
g = await gate({ plan: noPlan, collected: [] });
t.ok(g.idError === false && g.session.step === '-' && g.trace.called === false, 'no → close session, no call');
for (const [name, ans] of [
  ['network', [{ ok: false, status: 0, body: {}, reason: 'network' }]],
  ['409 base_required', [{ ok: false, status: 409, body: { ok: false, reason: 'base_required' }, reason: 'http_409' }]],
  ['403', [{ ok: false, status: 403, body: { ok: false, reason: 'module_not_allowed' }, reason: 'http_403' }]],
  ['body not ok', [{ ok: true, status: 200, body: { ok: false } }]],
  ['ok string', [{ ok: 'true', status: 200, body: { ok: true } }]],
  ['empty', []], ['garbage', 'x'], ['null', [null]],
]) {
  g = await gate({ plan: yesPlan, collected: ans });
  t.ok(g.idError === true && g.session.scenario === 'registration' && g.session.step === 'await_marketing' && Number.isFinite(Date.parse(g.session.updated_at)), `${name} → error, session kept`);
}
const brokenPlan = await plan({ ...base, lang: 'de', callbackData: 'reg:mkt:yes', sessionDraft: d('await_marketing') });
g = await gate({ plan: brokenPlan, collected: [] });
t.ok(g.idError === true && g.trace.called === false, 'broken → error');
g = await gate({ plan: yesPlan, collected: [{ ok: false, status: 0, body: {}, reason: 'network' }] });
t.ok(eq(g.trace, { called: true, status: 0, reason: 'network' }), 'trace has no personal data');
g = await gate({ plan: 'x', collected: okAns });
t.ok(g.idError === false, 'bad plan → no call, close (as before)');
t.done('mailing-consent');
