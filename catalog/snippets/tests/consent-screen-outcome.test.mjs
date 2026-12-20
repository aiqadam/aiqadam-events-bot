import { load, suite } from './_load.mjs';
const { code } = await load('consent-screen-outcome');
const t = suite();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const KEYS = ['base.text', 'base.yes', 'base.no', 'base.no_result', 'module.events.text', 'module.events.yes', 'module.events.no',
  'module.events.no_result', 'age.no_result', 'id.err.unavailable', 'id.err.base_required', 'id.err.module_required',
  'id.err.withdraw_pending', 'id.qa_banner'];
const texts = Object.fromEntries(KEYS.map((k) => [k, 'T:' + k]));
const draft = { eventId: 'demo-ev', utm: 'u', profile: { lang: 'ru' }, step: 'ob_base' };
const plan = (action, step) => ({ action, callItems: [], draft: Object.assign({}, draft, { step: step || draft.step }) });
const okAns = [{ ok: true, status: 200, body: { ok: true }, reason: 'ok' }];
const run = (action, collected, extra) => code(Object.assign({ plan: plan(action), collected: collected || [], texts, draftFlag: 'true' }, extra || {}));

let r = await run('show_base');
t.ok(r.sendItems.length === 1 && r.sendItems[0].text === 'T:base.text' && r.sendItems[0].banner === 'T:id.qa_banner', 'show_base → base text with banner');
t.ok(eq(r.sendItems[0].markup, { inline_keyboard: [[{ text: 'T:base.yes', callback_data: 'ob:base:yes' }, { text: 'T:base.no', callback_data: 'ob:base:no' }]] }), 'base buttons');
t.ok(r.session.step === 'ob_base' && JSON.parse(r.session.draft).step === 'ob_base' && JSON.parse(r.session.draft).eventId === 'demo-ev', 'session → ob_base, draft kept');
r = await run('show_base', [], { draftFlag: 'false' });
t.ok(r.sendItems[0].banner === '', 'no draft flag → no banner');
r = await run('show_base', [], { now: '2026-12-20T10:00:00Z' });
t.ok(r.session.updated_at === '2026-12-20T10:00:00.000Z', 'open session gets updated_at = now');
r = await run('grant_base', [{ ok: false, status: 0, body: {}, reason: 'network' }], { now: '2026-12-20T10:00:00Z' });
t.ok(r.session.updated_at === '2026-12-20T10:00:00.000Z' && r.session.scenario === 'registration', 'kept session is extended too');
r = await run('show_base', [], { now: 'garbage' });
t.ok(Number.isFinite(Date.parse(r.session.updated_at)), 'bad now → current time');

r = await run('grant_base', okAns);
t.ok(r.sendItems[0].text === 'T:module.events.text' && r.sendItems[0].markup.inline_keyboard[0][0].callback_data === 'ob:mod:yes', 'base ok → module screen');
t.ok(r.session.step === 'ob_module', 'session → ob_module');
t.ok(eq(r.continueItems, []), 'no continue after base');

r = await run('grant_module', okAns);
t.ok(eq(r.sendItems, []) && r.session.step === 'ob_continue', 'module ok → no message, ob_continue');
const nd = JSON.parse(r.session.draft);
t.ok(nd.consented === true && nd.step === 'ob_continue' && nd.eventId === 'demo-ev' && nd.utm === 'u', 'draft consented, event kept');
t.ok(r.continueItems.length === 1 && r.continueItems[0].draft === r.session.draft, 'continue with the same draft');

for (const reason of ['base_required', 'module_required', 'withdraw_pending']) {
  r = await run('grant_module', [{ ok: false, status: 409, body: { ok: false, reason }, reason: 'http_409' }]);
  t.ok(r.sendItems[0].text === 'T:id.err.' + reason && r.sendItems[0].banner === '' && eq(r.sendItems[0].markup, {}), `409 ${reason} → own text`);
  t.ok(r.session.step === 'ob_base' && eq(JSON.parse(r.session.draft), plan('x').draft) && eq(r.continueItems, []), `409 ${reason} → step kept, no continue`);
}
for (const ans of [
  [{ ok: false, status: 409, body: { ok: false, reason: 'replay' }, reason: 'http_409' }],
  [{ ok: false, status: 401, body: { ok: false, reason: 'bad_signature' }, reason: 'http_401' }],
  [{ ok: false, status: 400, body: { ok: false, reason: 'bad_text_version' }, reason: 'http_400' }],
  [{ ok: false, status: 403, body: { ok: false, reason: 'module_not_allowed' }, reason: 'http_403' }],
  [{ ok: false, status: 500, body: {}, reason: 'http_500' }],
  [{ ok: false, status: 0, body: {}, reason: 'network' }],
  [{ ok: true, status: 200 }].map((x) => Object.assign(x, { ok: 'true' })),
  [],
  'garbage',
  [null],
]) {
  r = await run('grant_base', ans);
  t.ok(r.sendItems[0].text === 'T:id.err.unavailable' && r.session.step === 'ob_base', `failure ${JSON.stringify(ans).slice(0, 60)} → unavailable, step kept`);
}
r = await run('grant_base', [{ ok: false, status: 409, body: { ok: false, reason: 'module_required' }, reason: 'http_409' }]);
t.ok(r.sendItems[0].text === 'T:id.err.module_required', 'known 409 on base grant too');

r = await run('broken');
t.ok(r.sendItems[0].text === 'T:id.err.unavailable' && r.session.step === 'ob_base', 'broken → unavailable, step kept');
for (const [a, k] of [['age_no', 'age.no_result'], ['base_no', 'base.no_result'], ['module_no', 'module.events.no_result']]) {
  r = await run(a);
  t.ok(r.sendItems[0].text === 'T:' + k && r.sendItems[0].banner === '' && eq(r.session, { scenario: '-', step: '-', draft: '-', updated_at: '' }), `${a} → ${k}, session closed`);
}
r = await run('ignore');
t.ok(eq(r.sendItems, []) && r.session === null && eq(r.continueItems, []), 'ignore → nothing');
r = await code({ plan: 'x', collected: okAns, texts });
t.ok(eq(r.sendItems, []) && r.session === null, 'bad plan → nothing');
r = await code({ plan: plan('show_base'), collected: [], texts: {} });
t.ok(r.sendItems[0].text === 'base.text', 'missing translation → key (visible defect, not empty)');
r = await run('grant_base', okAns);
t.ok(eq(Object.keys(r.trace), ['action', 'status', 'reason']) && r.trace.status === 200, 'trace has no personal data');
t.done('consent-screen-outcome');
