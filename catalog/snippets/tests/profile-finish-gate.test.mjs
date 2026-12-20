import { load, suite } from './_load.mjs';
const { code } = await load('profile-finish-gate');
const t = suite();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const render = (kind) => ({ writeKind: kind, cardText: 'CARD', replyMarkup: { inline_keyboard: [[{ text: 'y', callback_data: 'reg:mkt:yes' }]] },
  nextStep: 'await_marketing', draftJson: '{"step":"await_marketing"}', now: '2026-12-20T10:00:00.000Z', profile: { first: 'Demo' } });
const prev = JSON.stringify({ eventId: 'demo-ev', utm: '', profile: { first: 'Demo' }, step: 'ob_city' });
const call = { items: [{ api: 'profile-upsert', body: {} }], broken: false };
const none = { items: [], broken: false };
const okAns = [{ ok: true, status: 200, body: { ok: true, written: true }, reason: 'ok' }];
const texts = { 'id.err.unavailable': 'Сервис недоступен. Позже!' };
const run = (kind, body, collected) => code({ render: render(kind), body, collected, sessionDraft: prev, texts });
const passOf = (kind) => ({ writeKind: kind, cardText: 'CARD', replyMarkup: render(kind).replyMarkup, nextStep: 'await_marketing', draftJson: '{"step":"await_marketing"}', now: '2026-12-20T10:00:00.000Z' });
const strip = (r) => { const o = Object.assign({}, r); delete o.trace; return o; };

let r = await run('card', none, []);
t.ok(eq(strip(r), passOf('card')), 'no call needed → render passes');
t.ok(eq(r.trace, { called: false, status: 0, reason: 'none' }), 'trace without call');
r = await run('finish', call, okAns);
t.ok(eq(strip(r), passOf('finish')), 'finish + ID ok → render passes');
r = await run('finish_no_event', call, [{ ok: true, status: 201, body: { ok: true }, reason: 'ok' }]);
t.ok(r.writeKind === 'finish_no_event', '2xx ok passes');

const fails = [
  ['network', [{ ok: false, status: 0, body: {}, reason: 'network' }]],
  ['401', [{ ok: false, status: 401, body: { ok: false, reason: 'bad_signature' }, reason: 'http_401' }]],
  ['403 no_consent', [{ ok: false, status: 403, body: { ok: false, reason: 'no_consent' }, reason: 'http_403' }]],
  ['400', [{ ok: false, status: 400, body: { ok: false, reason: 'bad_value' }, reason: 'http_400' }]],
  ['409', [{ ok: false, status: 409, body: { ok: false, reason: 'update_failed' }, reason: 'http_409' }]],
  ['500', [{ ok: false, status: 500, body: {}, reason: 'http_500' }]],
  ['ok but body not ok', [{ ok: true, status: 200, body: { ok: false }, reason: 'ok' }]],
  ['ok string', [{ ok: 'true', status: 200, body: { ok: true } }]],
  ['no answer', []],
  ['null answer', [null]],
  ['garbage', 'x'],
];
for (const [name, ans] of fails) {
  r = await run('finish', call, ans);
  t.ok(r.writeKind === 'card' && r.cardText === 'Сервис недоступен\\. Позже\\!' && eq(r.replyMarkup, {}), `${name} → error card`);
  t.ok(r.nextStep === 'ob_city' && r.draftJson === prev, `${name} → step and draft kept`);
}
r = await run('finish', { items: [], broken: true }, []);
t.ok(r.writeKind === 'card' && r.nextStep === 'ob_city' && r.trace.called === false, 'broken body → error card');
r = await code({ render: render('finish'), body: call, collected: [], sessionDraft: 'not json', texts: {} });
t.ok(r.cardText === 'id\\.err\\.unavailable' && r.nextStep === '' && r.draftJson === 'not json', 'bad draft, missing text → key, empty step');
r = await run('finish', call, [{ ok: false, status: 0, body: {}, reason: 'network' }]);
t.ok(eq(r.trace, { called: true, status: 0, reason: 'network' }), 'trace has no personal data');
r = await code({ render: 'x', body: none, collected: [] });
t.ok(r.writeKind === 'ignore', 'bad render → ignore');
t.done('profile-finish-gate');
