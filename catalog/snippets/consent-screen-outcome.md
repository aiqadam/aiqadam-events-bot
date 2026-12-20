# Эталон: consent-screen-outcome

**Инвариант:** экран согласия меняется только по ответу ID. Ошибка ID не двигает диалог: шаг сессии
остаётся, человек видит текст ошибки и может нажать ту же кнопку снова
([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §2, §6).

**Встраивают:** `reg-consent-pdn` — шаг «outcome».

## Что делает

**Входы:** `plan` — вывод [consent-screen-plan](consent-screen-plan.md); `collected` — ответы `fn-id-call`
из цикла (`[]` или `[{ok, status, body, reason}]`); `texts` — переводы (`$t`); `draftFlag` — переменная
`id_texts_draft`; `now` — необязательно, для тестов.

**Выход:** `{ sendItems, session, continueItems, trace }`.

- `sendItems` — `[]` или `[{ text, banner, markup }]`: `text` в разметке ID (её переводит
  [id-consent-card](id-consent-card.md)), `banner` — пометка черновика для текстов согласий при
  `draftFlag === 'true'`, `markup` — клавиатура или `{}`.
- `session` — `{ scenario, step, draft, updated_at }` для записи `sessions`: новый шаг, закрытие (`-`,
  `updated_at` пусто — «не трогать») или прежний шаг при ошибке; открытая сессия продлевается (`updated_at`
  — сейчас), иначе через 24 ч она протухнет посреди диалога.
- `continueItems` — `[]` или `[{ draft }]`: после согласия модуля диалог продолжает `reg-profile`
  (`ob:agree` на шаге `ob_continue`).
- `trace` — `action`, `status`, `reason`; без данных человека.

| `action` | Ответ ID | Сообщение | Сессия |
|---|---|---|---|
| `show_base` | — | `base.text` + `[base.yes] [base.no]` | `ob_base` |
| `grant_base` | `ok` | `module.events.text` + `[module.events.yes] [module.events.no]` | `ob_module` |
| `grant_module` | `ok` | — (вопрос задаёт `reg-profile`) | `ob_continue`, `consented: true` |
| `grant_*` | `409` `base_required` / `module_required` / `withdraw_pending` | `id.err.<reason>` | прежняя |
| `grant_*` | любой другой сбой, нет ответа | `id.err.unavailable` | прежняя |
| `broken` | — | `id.err.unavailable` | прежняя |
| `age_no` / `base_no` / `module_no` | — | `age.no_result` / `base.no_result` / `module.events.no_result` | закрыта |
| `ignore` | — | — | не пишется (`session: null`) |

## Код

```js
// reg-consent-pdn outcome (ADR-0060 §2, §6): next screen by the ID answer; an error keeps the step.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const plan = isObj(inputs.plan) ? inputs.plan : {};
  const action = str(plan.action);
  const draft = isObj(plan.draft) ? plan.draft : {};
  const texts = isObj(inputs.texts) ? inputs.texts : {};
  const t = (k) => (typeof texts[k] === 'string' && texts[k] !== '' ? texts[k] : k);
  const banner = str(inputs.draftFlag) === 'true' ? t('id.qa_banner') : '';
  const btn = (k, cb) => ({ text: t(k), callback_data: cb });
  const kb = (a, b) => ({ inline_keyboard: [[a, b]] });
  const with_ = (step, extra) => JSON.stringify(Object.assign({}, draft, extra || {}, { step }));
  let now = Date.parse(str(inputs.now));
  now = new Date(Number.isFinite(now) ? now : Date.now()).toISOString();
  const open = (step, d) => ({ scenario: 'registration', step, draft: d, updated_at: now });
  const keep = open(str(draft.step), JSON.stringify(draft));
  const close = { scenario: '-', step: '-', draft: '-', updated_at: '' };
  const say = (k, b, markup) => [{ text: t(k), banner: b ? banner : '', markup: markup || {} }];
  const list = Array.isArray(inputs.collected) ? inputs.collected : [];
  const r = isObj(list[0]) ? list[0] : { ok: false, status: 0, reason: 'no_call', body: {} };
  const status = Number.isInteger(r.status) ? r.status : 0;
  const idReason = isObj(r.body) ? str(r.body.reason) : '';
  const trace = { action, status, reason: str(r.reason) || 'none' };
  const fail = () => {
    const known = status === 409 && ['base_required', 'module_required', 'withdraw_pending'].includes(idReason);
    return { sendItems: say(known ? 'id.err.' + idReason : 'id.err.unavailable', false), session: keep, continueItems: [], trace };
  };
  const ok = r.ok === true;
  switch (action) {
    case 'show_base':
      return { sendItems: say('base.text', true, kb(btn('base.yes', 'ob:base:yes'), btn('base.no', 'ob:base:no'))),
        session: open('ob_base', with_('ob_base')), continueItems: [], trace };
    case 'grant_base':
      if (!ok) return fail();
      return { sendItems: say('module.events.text', true, kb(btn('module.events.yes', 'ob:mod:yes'), btn('module.events.no', 'ob:mod:no'))),
        session: open('ob_module', with_('ob_module')), continueItems: [], trace };
    case 'grant_module': {
      if (!ok) return fail();
      const next = with_('ob_continue', { consented: true });
      return { sendItems: [], session: open('ob_continue', next), continueItems: [{ draft: next }], trace };
    }
    case 'broken':
      return { sendItems: say('id.err.unavailable', false), session: keep, continueItems: [], trace };
    case 'age_no':
      return { sendItems: say('age.no_result', false), session: close, continueItems: [], trace };
    case 'base_no':
      return { sendItems: say('base.no_result', false), session: close, continueItems: [], trace };
    case 'module_no':
      return { sendItems: say('module.events.no_result', false), session: close, continueItems: [], trace };
    default:
      return { sendItems: [], session: null, continueItems: [], trace };
  }
};
```

## Почему так

- **Ошибка — тот же шаг.** Карточка с кнопками у человека уже есть; повтор — нажать её снова. Новое
  сообщение с кнопками не шлём, чтобы не было двух живых карточек.
- **`409` по причине ID — свой текст** (ID ADR-0026), всё остальное — один текст «сервис временно
  недоступен»: `401`, `400`, `5xx`, сеть, таймаут — дефекты или сбой, человеку их не различить (§6).
- **Пометка черновика — только на текстах согласий**, не на отказах и ошибках.
