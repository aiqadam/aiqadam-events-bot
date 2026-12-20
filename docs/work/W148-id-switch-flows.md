# W148. Переключение на AI Qadam ID, шаги 3–6: 11 флоу на ID API

- **Статус**: в работе
- **Владелец**: агент (сессия AI Qadam ID)
- **Волна**: вне волн
- **Зависит от**: [ADR-0060](../adr/0060-id-switch-flows-to-id-api.md) (принят 2026-11-26),
  [ADR-0061](../adr/0061-fn-id-refresh-may-call-fn-id-call.md), [W146](W146-fn-id-call.md) (готов),
  [W147](W147-subflows-repin.md) (готов)
- **Начат**: 2026-12-20

## Цель

Шаги 3–6 «Порядка и ворот» ADR-0060 на QA (`events-dev`): перевести 11 флоу с `users` на ID API по
таблице §4, освежить данные, опубликовать одним окном, пройти сквозную проверку с выдуманными людьми.
Prod не трогаем (владелец, 2026-12-08).

## Объём

Флоу (ADR-0060 §4): `tg-router`, `reg-start`, `menu`, `reg-consent-pdn`, `reg-profile`,
`reg-consent-mkt`, `reg-api`, `checkin-api`, `manage-api`, `bcast-step`, `bcast-run`; плюс ключ
`idr:<telegram_id>` в `fn-delete-person` (§5).

Порядок:

1. Перед правкой: у каждого из 11 флоу черновик равен опубликованной версии (иначе — разобрать
   чужой черновик, как в W147); экспорт опубликованных версий — точка отката (шаг 6).
2. Тексты экранов согласий (§2, §6): ключи `i18n` из ID, офлайн-проверка совпадения в `tools/`.
3. Правка черновиков по §4, эталоны Code steps с офлайн-тестами. Черновики не публикуются.
4. Освежение данных (шаг 4): `migrate-undo` прогона `qa-real-2026-11-24`, новый `id-migrate`, перенос
   в `bot_contacts` (§7). Сразу после — публикация 11 флоу одним окном. **Перед этим шагом —
   подтверждение владельца:** он меняет данные настоящих людей в ID QA.
5. Сквозная проверка (шаг 5) на выдуманных людях тестового диапазона: регистрация, чекин, рассылка,
   отзыв модуля на странице ID, удаление аккаунта; замер `checkin-api` p50 ≤ 10 с.
6. Откат (шаг 6) — публикация экспортированных версий, если проверка не прошла.

## Что построено

| Артефакт | ID / имя | Каталог |
|----------|----------|---------|

## Чек-лист готовности

- [ ] Черновики 11 флоу равны опубликованным; экспорт опубликованных — точка отката
- [ ] Тексты экранов согласий из ID в `i18n/*.json`, офлайн-проверка совпадения
- [ ] 11 флоу переключены в черновиках по ADR-0060 §4; `users` не читается и не пишется
- [ ] `idr:<telegram_id>` в `tg-router` (§5) и в `fn-delete-person`
- [ ] Ответы ID по §6, тексты в трёх языках
- [ ] Шаги `callFlow fn-id-call` в обработчиках — `logInput`/`logOutput` выключены
- [ ] Эталоны Code steps с офлайн-тестами
- [ ] Освежение данных и публикация одним окном (подтверждение владельца)
- [ ] Сквозная проверка на выдуманных людях; замер `checkin-api`
- [ ] `flows/*.json`, `catalog/`, `migrations`
- [ ] Независимое ревью
- [ ] `catalog/` совпадает с живым проектом

## Как проверено

## Журнал

- **2026-12-20** — пакет взят после мержа W147 (events-bot PR #231).
- **2026-12-20** — точка отката. REST `GET` по 12 флоу (11 из §4 и `fn-delete-person`): у каждого
  последняя версия равна опубликованной (`LOCKED`) и совпадает с `flows/_manifest.json`; чужих
  черновиков нет. Экспорт опубликованных версий — `flows/*.json` в `main` на `98b2a67`:
  `tg-router` `0f9RiqZ2LjcYwJ27sl6QY`, `reg-start` `zWdd4ERjAv2gDygSgM7Vn`, `menu`
  `2RpYk8NvhOVt9hjXz1k5i`, `reg-consent-pdn` `UjzctDErA8CNeeSBVPdq9`, `reg-profile`
  `9nt2kvnlwxdho7SNohDh7`, `reg-consent-mkt` `5joj19sbhNC5n0x8BMjh9`, `reg-api` `xp52IqjKk9gqrroRbEt5J`,
  `checkin-api` `1G98728JnABfJHY67jLTc`, `manage-api` `jFYwwKlM25d7xBjxIXiH5`, `bcast-step`
  `MWZxHingtJEfmNalgNYot`, `bcast-run` `Yw9lr8FCAHcc094hdUemB`, `fn-delete-person` `P2uFC8YDe5X9uQmirANWa`.
- **2026-12-20** — опись по экспорту: шаги, которые читают или пишут `users` (таблица
  `xHhYjhwqKdONkrYJGcBsz`): `tg-router` `step_6`; `reg-start` `step_12`; `menu` `step_1`;
  `reg-consent-pdn` `step_4`; `reg-profile` `step_13`, `step_22`, `step_35`; `reg-consent-mkt` `step_3`;
  `reg-api` `step_12`, `step_17`, `step_19`, `step_22`; `checkin-api` `step_6`; `manage-api` `step_24`,
  `step_40`, `step_45`, `step_52`, `step_60`, `step_76`; `bcast-step` `step_19`, `step_20`; `bcast-run`
  `step_10`, `step_12`, `step_32`, `step_40`; `fn-delete-person` `step_13`, `step_19` (остаётся, пока есть
  `users`, §7). Итого 26 шагов в 11 флоу плюс шаги, читающие их вывод.
- **2026-12-20** — тексты экранов согласий (этап 2):
  - Тексты ID — Markdown (`**…**`, `- ` списки, две ссылки `{terms_url}`/`{privacy_url}`), бот шлёт
    MarkdownV2. Новый эталон [`id-consent-card`](../../catalog/snippets/id-consent-card.md): экранирование
    по эталону `markdown-v2`, ссылками становятся только условия и политика (как `md.js` страницы ID),
    пометка черновика курсивом сверху. Офлайн-тест 63 проверки, включая все тексты из `i18n/*.json`.
  - Ссылки на условия и политику на QA ведут туда же, куда страница ID:
    `https://id-qa.aiqadam.org/legal.html?doc=terms|privacy&lang=<lang>` (`aiqadam-id-web` `app.js`
    `legalUrl`). Базовый адрес — новая переменная `id_legal_url` (не секрет, на prod — свой).
  - 23 ключа скопированы из ID в `i18n/{ru,uz,en}.json`: `age.*`, `base.*`, `module.events.*`,
    `mailing.events.*`, `_v.*`; `err.base_required|module_required|withdraw_pending` → `id.err.*`;
    `qa.banner` → `id.qa_banner`. Проверка совпадения — `tools/check-id-texts.py` (в pre-commit; ID
    приватный, без его копии рядом проверка пропускается). `--sync` дописывает ключи в конец, порядок
    файла не меняет.
  - `<lang>` в `text_version` — язык прогона (`tg-router` `step_27`, после переключения — из
    `bot_contacts.lang`): тот же язык, на котором `$t` показал текст.
  - Узбекские тексты ID — на новом алфавите (ID-20), а тексты бота — на старой латинице: на экранах
    согласий алфавит сменится. Тексты — копия ID, не правим; см. «Хвосты».
- **2026-12-20** — `events-dev`: переменные `id_legal_url` (`https://id-qa.aiqadam.org/legal.html`) и
  `id_texts_draft` (`true`) созданы через MCP (владелец передал пакет агенту целиком, 2026-12-20);
  23 ключа импортированы в платформенные переводы (`ap_upsert_translations`), сверка REST `GET` — 23 из
  23 равны `i18n/*.json`.
- **2026-12-20** — `tg-router`, черновик `mCuSBhBwEjzVr7uUNGT6T`:
  - `step_6` «upsert bot_contacts»: апсерт `bot_contacts` по `telegram_id` (`last_contact_at`,
    `blocked_bot = false`) вместо `users`; `logOutput` выключен, как был. `step_27` не менялся: он берёт
    `lang` из вывода апсерта, а у `bot_contacts` поле называется так же.
  - Дневное обновление (§5): `step_29` «idr key» (эталон [`idr-key`](../../catalog/snippets/idr-key.md)) →
    `step_30` `put_if_absent` `idr:<id>` с TTL до полуночи UTC (`continueOnFailure`) → `step_31` «idr gate»
    (эталон [`idr-gate`](../../catalog/snippets/idr-gate.md), ввод и вывод выключены) → `step_32`
    `LOOP_ON_ITEMS` по 0 или 1 элементу → `step_33` `callFlow fn-id-refresh` (`queue`, без ожидания,
    `qadam-subflows` 0.4.17 — версия с токеном, ввод и вывод выключены) → `step_7`. Цикл вместо ROUTER:
    ветки ROUTER не сходятся, а цепочка после вызова должна идти дальше.

## Ревью

## Хвосты и блокеры

- **Узбекский алфавит.** Тексты согласий ID на новом алфавите, остальной бот — на старом. Решается
  вместе с ID-20 (ID), не в этом пакете.
