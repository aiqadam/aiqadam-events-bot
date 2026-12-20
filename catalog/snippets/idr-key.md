# Эталон: idr-key

**Инвариант:** профиль человека в AI Qadam ID обновляется из Telegram не чаще раза в сутки UTC. Ключ
Store `idr:<telegram_id>` живёт до ближайшей полуночи UTC, но не меньше 60 с
([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §5).

**Встраивают:** `tg-router` — шаг «idr key» перед `put_if_absent`.

## Что делает

**Входы:** `telegram_id` (строка из `step_1`), `now` (ISO-время апдейта из `step_1`).

**Выход:** `{ key, ttl }` — ключ и TTL в секундах для `put_if_absent`.

- Плохой `telegram_id` (не 1–16 цифр без ведущего нуля) → `key: ''`, `ttl: 60`. Шаг не падает: это
  горячий путь, а дневное обновление ни на что не влияет. Пустой ключ `put_if_absent` не примет — шаг
  Store стоит с `continueOnFailure`, и запуска обновления не будет.
- Плохое `now` → берётся текущее время.

## Код

```js
// tg-router idr key (ADR-0060 §5): Store key and TTL until the next UTC midnight, at least 60 s.
export const code = async (inputs) => {
  const raw = inputs.telegram_id;
  const tid = typeof raw === 'number' && Number.isSafeInteger(raw) ? String(raw) : raw;
  const okId = typeof tid === 'string' && /^[1-9][0-9]{0,15}$/.test(tid);
  let t = Date.parse(typeof inputs.now === 'string' ? inputs.now : '');
  if (!Number.isFinite(t)) t = Date.now();
  const d = new Date(t);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  const ttl = Math.max(60, Math.ceil((midnight - t) / 1000));
  return { key: okId ? 'idr:' + tid : '', ttl: okId ? ttl : 60 };
};
```

## Почему так

- **Сутки — по UTC**, как и все даты проекта (OWN-3). В Ташкенте окно меняется в 05:00.
- **Не меньше 60 с:** апдейт за секунды до полуночи иначе дал бы TTL 0–1 с.
- **Ключ без хэша:** `telegram_id` — ключ проекта (DAT-1), такие же ключи у `upd:` и сессий; удаляет его
  `fn-delete-person` (правило ADR-0039).
