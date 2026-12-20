# Эталон: mailing-consent-gate

**Инвариант:** см. [mailing-consent](mailing-consent.md): сбой ID на «Да» — сессия остаётся на
`await_marketing`, вместо билета — `id.err.unavailable`; без вызова («Нет») или при ответе ID `ok` —
сессия закрывается и уходит билет, как раньше ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §6).

**Встраивают:** `reg-consent-mkt` — шаг «gate» после цикла `consent-set`; запись `sessions` (`step_6`) берёт
поля из `session`, рендер билета (`step_5`) — `idError`.

## Что делает

**Входы:** `plan` — вывод `step_2`; `collected` — ответы `fn-id-call` из цикла.

**Выход:** `{ idError, session: { scenario, step, updated_at }, trace }`.

- `idError: false`, `session` — `-`, `-`, `''` (закрыть; пустое `updated_at` — «не трогать»): вызова не
  было и он не нужен, или ID ответил `2xx` с `body.ok === true`.
- `idError: true`, `session` — `registration`, `await_marketing`, сейчас: был нужен вызов (или `broken`), а
  ответа `ok` нет.
- `trace` — `{ called, status, reason }`, без данных человека.

## Код

```js
// mailing-consent gate (ADR-0060 §6): on ID failure keep await_marketing and send the error instead of the ticket.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const plan = isObj(inputs.plan) ? inputs.plan : {};
  const called = Array.isArray(plan.callItems) && plan.callItems.length > 0;
  const list = Array.isArray(inputs.collected) ? inputs.collected : [];
  const a = isObj(list[0]) ? list[0] : {};
  const status = Number.isInteger(a.status) ? a.status : 0;
  const trace = { called, status, reason: str(a.reason) || 'none' };
  const ok = called && a.ok === true && status >= 200 && status < 300 && isObj(a.body) && a.body.ok === true;
  const failed = plan.broken === true || (called && !ok);
  if (!failed) return { idError: false, session: { scenario: '-', step: '-', updated_at: '' }, trace };
  return { idError: true, session: { scenario: 'registration', step: 'await_marketing', updated_at: new Date().toISOString() }, trace };
};
```
