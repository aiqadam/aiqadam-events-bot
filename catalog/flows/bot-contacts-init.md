# Flow: bot-contacts-init

- **Статус**: не опубликован (черновик), запускается вручную `ap_test_flow`. Разовый: перенос выполнен
  2026-12-20 (W148, шаг 4); удаляется вместе с `users` после приёмки QA владельцем (ADR-0060 §7).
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
