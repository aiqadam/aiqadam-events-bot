# Flow: bcast-run

- **Статус**: ENABLED (published)
- **Вызовы в очереди без ожидания**: `step_23`, `step_48` (сам на себя) — `callFlow` на `qadam-subflows` 0.4.17 с
  2026-12-08 ([W147](../../docs/work/W147-subflows-repin.md)). Пин временный: 0.4.17 из образа QA (собран после
  qadam-flow #1072) несёт токен родительского прогона, а 0.4.17 из npm и на prod — нет; без токена платформа
  с исправлением такой вызов отклоняет ([qadam-flow ADR-0007](https://github.com/aiqadam/qadam-flow/blob/main/adr/0007-callable-flows-start-from-a-webhook-only-for-a-verified-parent-run.md)).
  Переиздать на 0.5.0 или новее, как только версия `qadam-subflows` в образе QA сменится
  ([Q73](../../docs/OPEN-QUESTIONS.md#q73)). Новый такой шаг — только на версию с токеном: на QA сейчас 0.4.17
  из образа, после релиза платформы 2.0.0 — 0.5.0 или новее.
- **Триггер**: `@aiqadam/qadam-subflows / callableFlow` — зовёт `bcast-step`
  (кнопка «Отправить») и сам себя (следующий чанк); payload
  `{broadcastId, phase: 'start'|'send', chatId, telegramId}`
- **Назначение**: чанкованный прогон рассылки по 30 получателей с курсором
  (`FLOW_TIMEOUT_SECONDS = 600`), ретраями `429`/`403` и отчётом автору
  события (OWN-11, OWN-12, Q18).
- **Flow ID (MCP)**: `By03Fpx1pPqJTdaQlhYsQ` · **externalId**: `0yVrF1tXfvdPTqSnCNFL4`

## Фазы

- `start`/`materialize` (`status='draft'`): серверные гейты (`test_sent_at`,
  сегмент, время `no_show`) → снимок сегмента в `broadcast_targets`
  (`state='pending'`, ключ `broadcast_id+telegram_id`) → `status='running'`,
  `total`, `started_at` → `bcast.started` → самовызов `phase='send'`.
  Пустой сегмент закрывается сразу (`done`, отчёт `bcast.empty_segment`).
- `send` (`status='running'`, новая или повторная — resume): чанк ≤30
  `pending` → цикл (пауза 1 с → отправка → классификация → пометка) →
  пересчёт итогов из состояний → `sent/failed_count/cursor` → pending
  остались → самовызов, иначе `done` + отчёт автору.
- `stop`: `done`/`failed`/пустая строка/провал гейта — тихо или с уведомлением
  инициатору (`needNotify`).

## Шаги

| Step | Piece / Action | Назначение |
|------|----------------|-----------|
| trigger | `@aiqadam/qadam-subflows : callableFlow` | `{broadcastId, phase, chatId, telegramId}` |
| step_1→2 | `find broadcasts`, CODE «run context» | `{found, bid, eventId(EventIdOrNone), status, mediaChatId, mediaMessageId}` |
| step_3→4 | `find events`, CODE «decide phase» | `materialize`/`send`/`stop` + серверные гейты OWN-10 и `no_show`-времени; источник `copyMessage` пробрасывается дальше |
| step_5 | ROUTER `by action` | `materialize` / `send` / `Otherwise` |
| step_6→8 | ROUTER + `send_text_message` + CODE | ветка `stop`: уведомление или тихий лог |
| step_9→12 | `find` ×3 + CODE | ветка `materialize`: регистрации, consent-база, `memberCsv`, `users in-csv` |
| step_13 | CODE «assemble members» | список по правилу превью (`attended`-множество, дедуп, минус `blocked_bot`); `startedText`, `nowIso`; сегмент `no_reg` (OWN-9 п.5, [ADR-0057](../../docs/adr/0057-broadcast-no-registration-segment.md)) — consent-база минус зарегистрированные |
| step_14 | ROUTER `empty segment?` | |
| step_15→18 | `upsert broadcasts`, `find events`, CODE, `send_text_message` | пустая ветка: `done`/нули, отчёт `bcast.empty_segment` автору (`events.staff_id`) |
| step_19→21 | `upsert broadcasts`, LOOP, `upsert targets` | `running`/`started_at`/`total`; по одному `pending`-таргету на получателя |
| step_22→23 | `send_text_message`, `callFlow self` | `bcast.started` инициатору; самовызов `phase='send'` очередью |
| step_24→25 | `find pending chunk`, `find event regs` (step_53), `find event` (step_54), CODE «prep chunk» | ≤30 `pending`; `step_53` — регистрации события (проекция `telegram_id`, `logOutput: false`), `step_54` — событие ради правила «регистрация открыта»; в каждый item кладётся `markup` — «Зарегистрироваться» (`reg:go:<eventId>`), если получатель не зарегистрирован и регистрация открыта, иначе пустой `inline_keyboard` (W135, ADR-0054); `mediaChatId`/`mediaMessageId` (W79) |
| step_26 | LOOP `per recipient` | |
| step_27→29 | `delay 1s`, `custom_api_call /copyMessage` (`continueOnFailure`), CODE «classify send» | темп ~1 msg/s (замер Q13); копия исходного поста с `reply_markup` = `item.markup` — кнопкой «Зарегистрироваться» по адресату (W79/W135); разбор конверта ошибки `{message: <JSON>}` |
| step_30 | ROUTER `send outcome` | `sent` / `blocked` / `failed` / `retry429` / иначе-`failed` |
| step_31 | `update-record` | `sent` + `sent_at` |
| step_32→33 | `upsert users`, `update-record` | `blocked_bot='true'` + таргет `blocked` + текст ошибки |
| step_34 | `update-record` | таргет `failed` + текст ошибки |
| step_35→37 | `delay retry_after`, `custom_api_call /copyMessage` (`continueOnFailure`), CODE «classify resend» | `429`: пауза ровно на `retry_after` (кламп 1…300, дефолт 60) + 1 повтор — тоже копией, с тем же `item.markup` (W79/W135) |
| step_38 | ROUTER `resend outcome` | `sent2` / `blocked2` / иначе-`failed2` |
| step_39→42 | `update-record` / `upsert`+`update` / `update-record` | пометки повтора |
| step_43 | `update-record` | недостижимый фолбэк `Otherwise` (классификатор исчерпывающий) |
| step_44→46 | `find all targets`, CODE «chunk totals», `upsert broadcasts` | итоги чанка **из состояний** (`sent/failed/pending`), `cursor = sent+failed` |
| step_47 | ROUTER `more pending?` | |
| step_48 | `callFlow self` | следующий чанк очередью |
| step_49→52 | `upsert broadcasts`, `find events`, CODE, `send_text_message` | `done` + `finished_at`; отчёт автору (`bcast.finished` / `bcast.empty_segment`) |

## Зависимости

- **Таблицы**: `broadcasts` (`XrygYF5Q4EUOKkaBFallb`), `broadcast_targets`
  (`PAH81WchbaOixGXSdFBK1`), `registrations` (`SM8tMxfQuQCHRDdAiNJyQ`),
  `users` (`xHhYjhwqKdONkrYJGcBsz`), `events` (`R4aSQpLZvw7d3u6DVOSjH`)
- **Флоу**: зовётся из `bcast-step`; самовызов очередью (`executionMode: queue`)
- **Переменные**: —
- **Connections**: connection среды ([environments.md](../environments.md))

## Заметки

- **Источник правды — `state` таргета, курсор — производная.** Прерванный
  прогон продолжается с `pending` (никому дважды не шлёт); повторный запуск
  бегущей рассылки — resume, не дубль. Параллельные цепочки одного `bid`
  сознательно не сериализуются (примитивов нет, ADR-0003): защита от дублей
  держится на последовательных рестартах, которые и проверены.
- **Ошибка шага отправки приходит конвертом `{message: '<JSON>'}`**, а не
  объектом: классификатор сначала разворачивает `message`. Без развёртки
  `status` читался 0, а в `error` ложился сырой конверт.
- **Ключи `values` — только `externalId`.** Внутренний field id платформа
  молча дропает из записи (без ошибки валидации и прогона): так были потеряны
  `status`/`total`/`sent`/`error` до живого различающего прогона. Проверяется
  чтением строки после записи, а не `ap_validate_flow`.
- **Сегмент `no_reg` (OWN-9 п.5, [ADR-0057](../../docs/adr/0057-broadcast-no-registration-segment.md)).**
  `step_4` (гейт фазы) знает `no_reg`; `step_13` материализует consent-базу минус
  зарегистрированные — правило то же, что в превью `bcast-step/step_21`.
- **Параллельные правки одного флоу через MCP гонят**: два одновременных
  `ap_update_step` на один флоу теряют одну из правок (проверено на `step_34`).
  Править один флоу строго последовательно.
- **`input.nowIso: "unused"` у `step_13`** — остаток неудалённого входа
  (подключевой мерж не умеет удалять, гоча 12). Рантайм его игнорирует.
- **Гранулярность чанка — 30 получателей.** Материализация пишет по одному
  `pending`-таргету на получателя, send-фаза забирает `pending` пачками
  не более 30 (`step_24`, лимит чтения чанка).
- **Темп**: `delay 1s` + ~0,7–0,9 с отправки ≈ 1 msg/s (замер Q13, SPEC OWN-11).
  Чанк 30 ≈ 60–90 с — с запасом под `FLOW_TIMEOUT_SECONDS = 600`.
- **Отчёт автору (`events.staff_id`) — всегда** (Q18, вариант 1): успех
  (`sent/failed`), пустой сегмент, остановка гейтом. Прогресс-карточка не
  редактируется (лишние отправки).
- **Кнопка в массовом сообщении — по адресату (W135, ADR-0054).** «Зарегистрироваться»
  (`reg:go:<eventId>`) ставится получателю, который ещё не зарегистрирован на событие
  рассылки и на которого регистрация открыта (`published`, `reg_deadline_at` не прошёл,
  есть места — правило `reg-start/step_3`); иначе `inline_keyboard` пуст, кнопки нет.
  Условие считается по каждому получателю (не по имени сегмента). Кнопки «Отписаться»
  больше нет — согласие на рассылку меняется в табе «Профиль» Mini App (PAR-2, W60).
- **Массовая отправка — копия исходного поста (W79, #131).** `step_28` и
  `step_36` — `custom_api_call /copyMessage` с `from_chat_id`/`message_id` из
  строки рассылки и **явным** `reply_markup` (`{{step_26['output'].item.markup}}`; без него
  копия кнопку не переносит — #149). Работает и для текста, и для фото с caption.
  Источник пишется в `broadcasts` на этапе черновика; у старых строк без
  источника копирование упадёт и таргет пометится `failed` (видимо, не тихо).
