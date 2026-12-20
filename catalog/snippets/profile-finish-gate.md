# Эталон: profile-finish-gate

**Инвариант:** регистрация и сессия «ждём ответа о рассылке» появляются только после того, как ID
записал профиль. Любой сбой `profile-upsert` (сеть, `401`, `403 no_consent`, `400`, `409`, `5xx`) — отказ
текстом «Сервис временно недоступен», в боте ничего нового не пишется: шаг сессии и черновик остаются
прежними, человек отвечает на тот же вопрос снова ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md)
§6).

**Встраивают:** `reg-profile` — шаг «after ID» между циклом `profile-upsert` и ROUTER `step_5`. ROUTER
ветвится по его `writeKind`, ветка `card` берёт из него текст, клавиатуру и сессию.

## Что делает

**Входы:** `render` — вывод `step_4`; `body` — вывод [profile-finish-body](profile-finish-body.md)
(`items`, `broken`); `collected` — ответы `fn-id-call` из цикла; `sessionDraft` — черновик сессии из
триггера (прежний); `texts` — `id.err.unavailable`.

**Выход:** `{ writeKind, cardText, replyMarkup, nextStep, draftJson, now, trace }`.

- Вызова не было и не нужно (`items` пуст, `broken` ложно) — поля `render` без изменений.
- Вызов был и ID ответил `ok` (`2xx`, `body.ok === true`) — поля `render` без изменений.
- Иначе — `writeKind: 'card'`, `cardText` — `id.err.unavailable` (MarkdownV2-экранирован),
  `replyMarkup: {}`, `nextStep` — шаг из прежнего черновика, `draftJson` — прежний черновик как есть.
- `trace` — `{ called, status, reason }`, без данных человека.

## Код

```js
// profile-finish-gate (ADR-0060 §6): registration only after ID wrote the profile; any failure keeps the step.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const esc = (v) => str(v).replace(/\\/g, '\\\\').replace(/([_*\[\]()~`>#+\-=|{}.!])/g, '\\$1');
  const r = isObj(inputs.render) ? inputs.render : {};
  const b = isObj(inputs.body) ? inputs.body : {};
  const called = Array.isArray(b.items) && b.items.length > 0;
  const pass = {
    writeKind: str(r.writeKind) || 'ignore', cardText: str(r.cardText),
    replyMarkup: isObj(r.replyMarkup) ? r.replyMarkup : {}, nextStep: str(r.nextStep),
    draftJson: str(r.draftJson), now: str(r.now),
  };
  const list = Array.isArray(inputs.collected) ? inputs.collected : [];
  const a = isObj(list[0]) ? list[0] : {};
  const status = Number.isInteger(a.status) ? a.status : 0;
  const trace = { called, status, reason: str(a.reason) || 'none' };
  if (!called && b.broken !== true) return Object.assign(pass, { trace });
  const ok = called && a.ok === true && status >= 200 && status < 300 && isObj(a.body) && a.body.ok === true;
  if (ok) return Object.assign(pass, { trace });
  const prev = str(inputs.sessionDraft);
  let step = '';
  try { const d = JSON.parse(prev || '{}'); step = isObj(d) ? str(d.step) : ''; } catch (e) { step = ''; }
  const texts = isObj(inputs.texts) ? inputs.texts : {};
  const msg = typeof texts['id.err.unavailable'] === 'string' && texts['id.err.unavailable'] !== '' ? texts['id.err.unavailable'] : 'id.err.unavailable';
  return {
    writeKind: 'card', cardText: esc(msg), replyMarkup: {}, nextStep: step, draftJson: prev,
    now: str(r.now) || new Date().toISOString(), trace,
  };
};
```

## Почему так

- **Отказ — через ветку `card`.** Она уже пишет сессию и шлёт одно сообщение; новых веток и перестановки
  шагов регистрации не нужно, а ветки `finish*` запускаются только после записи в ID.
- **Прежний черновик как есть**, а не собранный `step_4`: в собранном уже лежит ответ на последний
  вопрос, и шаг сессии сменился бы на `await_marketing`.
