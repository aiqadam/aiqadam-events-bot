# Эталон: idr-gate

**Инвариант:** `fn-id-refresh` запускается только тогда, когда ключ `idr:<telegram_id>` захвачен этим
апдейтом ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §5). Ветки ROUTER в этом движке
не сходятся, поэтому условный вызов — цикл `LOOP_ON_ITEMS` по списку из нуля или одного элемента
(приём из CLAUDE.md, «Gotchas», п. 18).

**Встраивают:** `tg-router` — шаг «idr gate» после `put_if_absent` `idr:`.

## Что делает

**Входы:** `stored` — вывод `put_if_absent` (`true`, если ключ новый); `failed` — ошибка шага Store
(`{{step['error']}}`, пусто без ошибки); `telegram_id`, `first_name`, `last_name`, `username` из
`step_1`. Ввод и вывод шага выключены: имя и `username`.

**Выход:** `{ items }` — `[]` или `[{ telegramId, firstName, lastName, username }]`.

- Один элемент — только если `stored` истинно, ошибки Store нет и `telegram_id` правильный.
- Значения идут как пришли; `fn-id-refresh` сам решает, что очистить (эталон
  [id-refresh-body](id-refresh-body.md)).

## Код

```js
// tg-router idr gate (ADR-0060 §5): one item → fn-id-refresh runs once; empty → no call. logInput/logOutput OFF.
export const code = async (inputs) => {
  const stored = inputs.stored === true || inputs.stored === 'true';
  const f = inputs.failed;
  const failed = !(f === undefined || f === null || f === '' || (typeof f === 'object' && Object.keys(f).length === 0));
  const tid = typeof inputs.telegram_id === 'number' && Number.isSafeInteger(inputs.telegram_id)
    ? String(inputs.telegram_id) : inputs.telegram_id;
  const okId = typeof tid === 'string' && /^[1-9][0-9]{0,15}$/.test(tid);
  const s = (v) => (typeof v === 'string' ? v : '');
  if (!stored || failed || !okId) return { items: [] };
  return { items: [{ telegramId: tid, firstName: s(inputs.first_name), lastName: s(inputs.last_name), username: s(inputs.username) }] };
};
```

## Почему так

- **Ошибка Store — нет вызова.** Шаг Store стоит с `continueOnFailure`: сбой Store не должен ронять
  горячий путь, а без захваченного ключа вызов мог бы повторяться на каждом апдейте.
- **Не строка — пустая строка.** Шаблон без значения приходит пустым; `fn-id-refresh` очистит
  `last_name`/`username`, которых нет в Telegram.
