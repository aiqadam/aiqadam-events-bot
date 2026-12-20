# Эталон: reg-api-id-gate

**Инвариант:** `consent-set` рассылки идёт только после успешного `profile-upsert`; любой сбой записи в ID —
отказ с текстом §6, регистрация не создаётся ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md)
§3, §6).

**Встраивают:** `reg-api` — дважды, одним кодом: шаг `pre` после цикла `profile-upsert` (берётся
`mailingItems`) и шаг `final` после цикла `consent-set` (берётся ответ; на него смотрят роутер `step_10` и все
`respond`). Ввод и вывод выключены.

## Что делает

**Входы:** `stage` (`pre` | `final`), `decision` — вывод `step_9`, `upsertCollected`, `mailingCollected`,
`texts` (`id.err.*`).

**Выход:** поля ответа `step_9`, `mailingItems`, `trace` (`{ upsert, mailing }` — только статусы).

- Нужен `profile-upsert`, а ответа `200 {ok:true}` нет → `id_error`, `503`, `id.err.unavailable`;
  `mailingItems` пуст.
- `final`: нужен `consent-set`, а ответа нет → `409` `base_required` / `module_required` / `withdraw_pending`
  дают `id.err.<reason>` и `409`, остальное — `id.err.unavailable` и `503`.
- При отказе профиль, билеты и `regId` из ответа убираются.

## Код

```js
// reg-api id gate (ADR-0060 §3, §6): after profile-upsert plan mailingItems; after consent-set give the final answer. Log off.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const d = isObj(inputs.decision) ? inputs.decision : {};
  const texts = isObj(inputs.texts) ? inputs.texts : {};
  const t = (k) => (texts[k] === undefined || texts[k] === null ? k : String(texts[k]));
  const list = (v) => (Array.isArray(v) ? v : []);
  const first = (v) => (isObj(list(v)[0]) ? list(v)[0] : { ok: false, status: 0, body: {} });
  const okAns = (r) => r.ok === true && r.status === 200 && isObj(r.body) && r.body.ok === true;
  const needUpsert = list(d.upsertItems).length > 0;
  const needMailing = list(d.mailingItems).length > 0;
  const up = first(inputs.upsertCollected);
  const upsertOk = !needUpsert || okAns(up);
  const mailingItems = upsertOk ? list(d.mailingItems) : [];
  const final = inputs.stage === 'final';
  const mc = first(inputs.mailingCollected);
  const mailingOk = !needMailing || okAns(mc);
  const out = {
    ok: d.ok === true, outcome: str(d.outcome), error: str(d.error), reason: str(d.reason), text: str(d.text),
    eventId: str(d.eventId), mine: list(d.mine), regId: str(d.regId), consentMarketing: d.consentMarketing === true,
    profile: isObj(d.profile) ? d.profile : {}, lang: str(d.lang), pdnDone: str(d.pdnDone),
    httpStatus: Number.isInteger(d.httpStatus) ? d.httpStatus : 500
  };
  const trace = { upsert: needUpsert ? up.status : null, mailing: needMailing && final ? mc.status : null };
  const fail = (reason, text, http) => Object.assign(out, {
    ok: false, outcome: 'id_error', error: reason === 'id_unavailable' ? 'id_unavailable' : 'declined', reason, text, httpStatus: http,
    mine: [], regId: '', profile: {}, pdnDone: ''
  });
  if (!upsertOk) fail('id_unavailable', t('id.err.unavailable'), 503);
  else if (final && !mailingOk) {
    const idReason = isObj(mc.body) ? str(mc.body.reason) : '';
    const known = mc.status === 409 && ['base_required', 'module_required', 'withdraw_pending'].includes(idReason);
    if (known) fail(idReason, t('id.err.' + idReason), 409);
    else fail('id_unavailable', t('id.err.unavailable'), 503);
  }
  return Object.assign(out, { mailingItems, trace });
};
```

## Почему так

- **Один код на два шага.** Порядок «сначала профиль, потом согласие» и сам ответ решаются одними правилами;
  два эталона разошлись бы.
- **`403 no_consent` — тоже «недоступен»** (§6): это дефект порядка вызовов, человек ничего исправить не может.
