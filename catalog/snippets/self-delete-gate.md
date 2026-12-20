# Эталон: self-delete-gate

**Инвариант:** автор событий не удаляется (`409 author_of_events`, ID не вызывается); остальные — через
`account-delete` ID, а строки бота удаляет приёмник события ID. Если ID не разослал событие модулю `events`
(согласий не было), `fn-delete-person` вызывается здесь же ([ADR-0059](../../docs/adr/0059-id-switch-prep-deletion-and-delivery-state.md)
§1, §4; [ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §4).

**Встраивают:** `reg-api`, ветка `delete_account`, трижды одним кодом: `plan` → цикл `account-delete` →
`local` → цикл `fn-delete-person` → `result` (ответ). Логи выключены.

## Что делает

**Входы:** `stage` (`plan` | `local` | `result`), `telegramId`, `authorRows` (поиск `events.staff_id`),
`idCollected`, `localCollected`, `texts`, `eventId`.

- `plan` → `{ author, items }`: вызов `account-delete`, если не автор и id верный.
- `local` → `{ idOk, viaEvent, items }`: ID ответил `200 {ok, deleted}`; `modules` без `events` — удалить здесь.
- `result` → ответ: автор — `409`; сбой ID — `503` `id.err.unavailable`; иначе `200` `profile.delete.done`.
  Неполное местное удаление — исключение, как прежде (`delete_incomplete`).

## Код

```js
// self-delete gate (ADR-0059 §4, ADR-0060 §4): author check, then ID account-delete; the bot's rows go via the
// ID event, or here when ID had no consent of events to fan out to. Numbers and flags only; log off.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const list = (v) => (Array.isArray(v) ? v : (isObj(v) && Array.isArray(v.records) ? v.records : []));
  const tid = str(inputs.telegramId);
  const tidOk = /^[1-9][0-9]{0,15}$/.test(tid);
  const author = list(inputs.authorRows).length > 0;
  const stage = str(inputs.stage);
  if (stage === 'plan') {
    return { author, items: !author && tidOk ? [{ api: 'account-delete', body: { telegram_id: tid } }] : [] };
  }
  const r = isObj(list(inputs.idCollected)[0]) ? list(inputs.idCollected)[0] : { ok: false, status: 0, body: {} };
  const b = isObj(r.body) ? r.body : {};
  const idOk = !author && tidOk && r.ok === true && r.status === 200 && b.ok === true && b.deleted === true;
  const viaEvent = idOk && Array.isArray(b.modules) && b.modules.includes('events');
  if (stage === 'local') {
    return { idOk, viaEvent, items: idOk && !viaEvent ? [{ telegramId: tid }] : [] };
  }
  const texts = isObj(inputs.texts) ? inputs.texts : {};
  const t = (k) => (texts[k] === undefined || texts[k] === null ? k : String(texts[k]));
  const res = (http, ok, error, reason, key) => ({ httpStatus: http, ok, outcome: 'delete_account', error, reason, text: t(key), eventId: str(inputs.eventId) });
  if (author) return res(409, false, 'author_of_events', 'author_of_events', 'profile.delete.author');
  if (!idOk) return res(503, false, 'id_unavailable', 'id_unavailable', 'id.err.unavailable');
  if (!viaEvent) {
    const l = isObj(list(inputs.localCollected)[0]) ? list(inputs.localCollected)[0] : {};
    if (!(l.done === true && l.deleted === true)) throw new Error('delete_incomplete');
  }
  return res(200, true, '', 'ok', 'profile.delete.done');
};
```

## Почему так

- **Проверка автора до ID**, иначе ID удалил бы профиль, а приёмник не смог бы удалить события (ADR-0059 §4).
- **Местное удаление только без `events` в `modules`**: иначе строки удаляет приёмник, список удаления живёт
  в одном месте (`fn-delete-person`).
