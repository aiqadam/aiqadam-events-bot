import { load, suite } from './_load.mjs';
const { code } = await load('consent-screen-plan');
const t = suite();
const A = '9000000000000973';
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const d = (step, extra) => JSON.stringify(Object.assign({ eventId: 'demo-ev', utm: '', profile: {}, step }, extra || {}));
const base = { telegramId: A, lang: 'ru', v_base: '1', v_module: '1' };

let r = await code({ ...base, callbackData: 'ob:age:yes', sessionDraft: d('ob_age') });
t.ok(r.action === 'show_base' && eq(r.callItems, []), 'age yes → base screen, no call');
t.ok(r.draft.eventId === 'demo-ev' && r.draft.step === 'ob_age', 'draft parsed and passed on');
r = await code({ ...base, callbackData: 'ob:age:no', sessionDraft: d('ob_age') });
t.ok(r.action === 'age_no' && eq(r.callItems, []), 'age no → no call');
r = await code({ ...base, callbackData: 'ob:base:yes', sessionDraft: d('ob_base') });
t.ok(r.action === 'grant_base' && eq(r.callItems, [{ api: 'consent-set', body: { telegram_id: A, purpose: 'base', module: 'id', action: 'grant', text_version: 'base.id.v1.ru' } }]), 'base yes → one base grant');
r = await code({ ...base, callbackData: 'ob:base:no', sessionDraft: d('ob_base') });
t.ok(r.action === 'base_no' && eq(r.callItems, []), 'base no → no call');
r = await code({ ...base, lang: 'uz', v_module: '3', callbackData: 'ob:mod:yes', sessionDraft: d('ob_module') });
t.ok(r.action === 'grant_module' && eq(r.callItems, [{ api: 'consent-set', body: { telegram_id: A, purpose: 'module', module: 'events', action: 'grant', text_version: 'module.events.v3.uz' } }]), 'module yes → one module grant, version and lang');
r = await code({ ...base, callbackData: 'ob:mod:no', sessionDraft: d('ob_module') });
t.ok(r.action === 'module_no' && eq(r.callItems, []), 'module no → no call');

// A button only works on its own step: an old card does nothing.
for (const [cb, step] of [['ob:base:yes', 'ob_age'], ['ob:base:yes', 'ob_module'], ['ob:mod:yes', 'ob_base'], ['ob:mod:yes', 'ob_continue'], ['ob:age:yes', 'ob_base'], ['ob:base:yes', ''], ['ob:age:no', 'ob_module']]) {
  r = await code({ ...base, callbackData: cb, sessionDraft: d(step) });
  t.ok(r.action === 'ignore' && eq(r.callItems, []), `${cb} on ${step || 'no step'} → ignore`);
}
for (const cb of ['', 'ob:agree', 'reg:pdn:yes', 'ob:base:yes ', 'ob:base:maybe', 'OB:BASE:YES']) {
  r = await code({ ...base, callbackData: cb, sessionDraft: d('ob_base') });
  t.ok(r.action === 'ignore' && eq(r.callItems, []), `callback ${JSON.stringify(cb)} → ignore`);
}
r = await code({ ...base, callbackData: 'ob:base:yes', sessionDraft: 'not json' });
t.ok(r.action === 'ignore' && eq(r.draft, {}), 'broken draft → ignore, empty draft');
r = await code({ ...base, callbackData: 'ob:base:yes', sessionDraft: '[1,2]' });
t.ok(r.action === 'ignore' && eq(r.draft, {}), 'array draft → ignore');

// Fail closed: no consent without a valid id, language and version.
for (const bad of [{ telegramId: '' }, { telegramId: '0123' }, { telegramId: "{{trigger['output'].data.telegramId}}" }, { lang: 'de' }, { lang: '' }, { v_base: '' }, { v_base: '0' }, { v_base: 'v1' }, { v_base: '10000' }]) {
  r = await code({ ...base, ...bad, callbackData: 'ob:base:yes', sessionDraft: d('ob_base') });
  t.ok(r.action === 'broken' && eq(r.callItems, []), `bad ${JSON.stringify(bad)} → broken, no call`);
}
r = await code({ ...base, v_base: 'x', callbackData: 'ob:mod:yes', sessionDraft: d('ob_module') });
t.ok(r.action === 'grant_module', 'module grant checks only the module version');
r = await code({ ...base, telegramId: '', callbackData: 'ob:age:yes', sessionDraft: d('ob_age') });
t.ok(r.action === 'show_base', 'screens without a call do not need the id');
t.done('consent-screen-plan');
