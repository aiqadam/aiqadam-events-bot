# Flow: bot-contacts-init

- **Статус**: удалён после переноса (черновик, запускался `ap_test_flow`). Разовый: перенос выполнен
  2026-12-20 (W148, шаг 4); на проде нужен такой же прогон перед переключением (ADR-0060 §7).
- **Триггер**: Manual Trigger (`@aiqadam/qadam-manual-trigger`), вывод не логируется.
- **Назначение**: перенести в [`bot_contacts`](../tables/bot_contacts.md) из `users` поля `lang`, `blocked_bot`
  (`STATIC_DROPDOWN` → BOOLEAN) и `last_contact_at` (= `users.created_at`)
  ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §7). Отчёт — только числа (ADR-0059 §2).
- **Flow ID (MCP)**: `KV905UbczKZfeL9g0BXIC`

## Шаги

| Step | Piece / Action | Назначение |
|------|----------------|-----------|
| trigger | @aiqadam/qadam-manual-trigger : manual_trigger | запуск агентом по подтверждению владельца |
| step_1 `read users (delivery fields)` | tables : tables-find-records | `users`: `telegram_id`, `lang`, `blocked_bot`, `created_at`, без `limit` |
| step_2 `read bot_contacts (ids)` | tables : tables-find-records | id, уже бывшие в `bot_contacts` (их не трогаем) |
| step_3 `plan rows` | CODE | дедуп, проверка id, `blocked_bot` boolean, дата ISO; `counts` |
| step_4 / step_5 | LOOP / tables-upsert-records | `upsert` в `bot_contacts` по `telegram_id`, тела итераций не хранятся |
| step_6 `read bot_contacts after (ids)` | tables : tables-find-records | для сверки |
| step_7 `report (counts only)` | CODE | `{pass, counts, written, before, after}`; `pass` = все записаны и таблица выросла на них |

## Заметки

- **Логирование выключено** везде, кроме выхода `report` (числа).
- **BOOLEAN пишется только настоящим `true`/`false`.** Строку `"false"` поле отвергает (`Expected boolean`);
  выражение `{{…}}` из одного шаблона передаёт значение без приведения к строке.

## Код `step_3` `plan rows`

Флоу удалён после переноса (`migrations` `2026-12-20-w148-18`); для прода собрать заново по таблице шагов
выше, `upsert` — с полями `telegram_id`, `lang`, `blocked_bot`, `last_contact_at` из `{{step_4['output'].item.*}}`.

```js
// bot-contacts-init (ADR-0060 §7): one run copies lang, blocked_bot, last_contact_at (= users.created_at) from users
// to bot_contacts; ids already in bot_contacts are left as they are. Ids are PD: log off; the report is counts only.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const ID = /^[1-9][0-9]{0,15}$/;
  const LANGS = ['ru', 'uz', 'en'];
  const arr = (src) => (Array.isArray(src) ? src : (src && Array.isArray(src.records) ? src.records : []));
  const flat = (rec) => {
    const out = {};
    Object.values((rec && rec.cells) || {}).forEach((c) => { if (c && typeof c.fieldName === 'string') out[c.fieldName] = str(c.value); });
    return out;
  };
  const have = new Set(arr(inputs.contactRows).map(flat).map((r) => r.telegram_id));
  const seen = new Set();
  const rows = [];
  const counts = { users: 0, bad_id: 0, duplicate: 0, existing: 0, to_write: 0, blocked: 0, no_lang: 0, no_date: 0 };
  arr(inputs.userRows).map(flat).forEach((u) => {
    counts.users += 1;
    const id = str(u.telegram_id).trim();
    if (!ID.test(id)) { counts.bad_id += 1; return; }
    if (seen.has(id)) { counts.duplicate += 1; return; }
    seen.add(id);
    if (have.has(id)) { counts.existing += 1; return; }
    const lang = LANGS.includes(u.lang) ? u.lang : '';
    const blocked = u.blocked_bot === 'true';
    const ms = Date.parse(u.created_at);
    const at = Number.isFinite(ms) ? new Date(ms).toISOString() : '';
    if (!lang) counts.no_lang += 1;
    if (blocked) counts.blocked += 1;
    if (!at) counts.no_date += 1;
    rows.push({ telegram_id: id, lang, blocked_bot: blocked, last_contact_at: at });
  });
  counts.to_write = rows.length;
  return { rows, counts };
};
```
