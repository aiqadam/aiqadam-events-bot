# W148. Переключение на AI Qadam ID, шаги 3–6: 11 флоу на ID API

- **Статус**: заморожен (владелец, 2026-12-20) после шага 4; следующий — шаг 5, сквозная проверка с Telegram владельца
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

## Схема онбординга после переключения (ADR-0060 §2, §4, §6)

Состояние диалога — как раньше, в `sessions.draft.step`; маршрут — `tg-router` по `ob:`.

- **`reg-start`, `menu`** (вход): `profile-get` (`fields`: имя и фамилия профиля, должность,
  `profile_completed_at`) + язык из `bot_contacts`. Сбой ID (§6) → текст `id.err.unavailable`.
  - `found:true` и профиль заполнен → регистрация в один тап, как было.
  - `found:true`, профиль не заполнен (перенесённые без профиля) → входная карточка «зачем» + кнопка
    «Дальше» (`ob:agree`, шаг `ob_continue`): согласий не спрашиваем, они в ID есть.
  - `found:false` → входная карточка «зачем» + `age.text` + `[age.yes ob:age:yes] [age.no ob:age:no]`,
    шаг `ob_age`. При пустом языке сначала карточка языка (`ob_lang`), как было; в черновик сессии
    кладётся `consented`, чтобы после выбора языка показать нужную карточку.
- **`reg-consent-pdn`** — экраны согласий (эталоны [consent-screen-plan](../../catalog/snippets/consent-screen-plan.md),
  [consent-screen-outcome](../../catalog/snippets/consent-screen-outcome.md), карточка —
  [id-consent-card](../../catalog/snippets/id-consent-card.md)); `tg-router` ведёт сюда `ob:age:*`, `ob:base:*`,
  `ob:mod:*`, старый `reg:pdn:*` — никуда:
  - `ob:age:no` → `age.no_result`, сессия закрыта. `ob:age:yes` → карточка `base.text` с
    `[base.yes ob:base:yes] [base.no ob:base:no]`, шаг `ob_base`.
  - `ob:base:yes` → `consent-set` `base`/`id` `grant` `base.id.v<_v>.<lang>` → карточка
    `module.events.text` с `[module.events.yes ob:mod:yes] [module.events.no ob:mod:no]`, шаг `ob_module`.
    `ob:base:no` → `base.no_result`, сессия закрыта.
  - `ob:mod:yes` → `consent-set` `module`/`events` `grant` → шаг `ob_continue` и сразу вызов `reg-profile`
    с `ob:agree`: дальше как прежний «Согласен» (имя по эвристике → работа → город).
    `ob:mod:no` → `module.events.no_result`, сессия закрыта.
  - Кнопка работает только на своём шаге; ошибка `consent-set` → текст по §6, шаг сессии не меняется
    (человек жмёт ту же кнопку снова). Язык `text_version` — язык прогона из `tg-router` (`step_27`),
    тот же, что выбрал `$t` для показанного текста.
- **`reg-profile`**:
  - `ob:agree` на `ob_continue` → имя/работа, ничего не пишется (согласия уже в ID).
  - Финал (`finish`, `finish_no_event`): `profile-upsert` (имена Telegram, поля профиля,
    `profile_completed_at`); только при `ok` — регистрация и сессия `await_marketing` (цикл по 0/1
    элементу: ветки ROUTER не сходятся, а `continueOnFailure` зависимых шагов не гейтит). Язык —
    в `bot_contacts`.
- **`reg-consent-mkt`**: «Да» → `consent-set` `mailing`/`events` `grant`; ошибка → текст §6, сессия
  остаётся; «Нет» — без вызова.
- Карточки «Подробнее» (`ob:details`) и старый текст согласия `onb.consent` больше не показываются:
  полный текст согласия — сама карточка ID.

## Что построено

| Артефакт | ID / имя | Каталог |
|----------|----------|---------|

## Чек-лист готовности

- [x] Черновики 11 флоу равны опубликованным; экспорт опубликованных — точка отката
- [x] Тексты экранов согласий из ID в `i18n/*.json`, офлайн-проверка совпадения
- [x] 11 флоу переключены в черновиках по ADR-0060 §4; `users` не читается и не пишется
- [x] `idr:<telegram_id>` в `tg-router` (§5) и в `fn-delete-person`
- [x] Ответы ID по §6, тексты в трёх языках
- [x] Шаги `callFlow fn-id-call` в обработчиках — `logInput`/`logOutput` выключены
- [x] Эталоны Code steps с офлайн-тестами
- [x] Освежение данных и публикация одним окном (подтверждение владельца)
- [ ] Сквозная проверка на выдуманных людях; замер `checkin-api`
- [x] `flows/*.json`, `catalog/`, `migrations`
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
- **2026-12-20** — экраны согласий ID:
  - Тело `consent-set` сверено с кодом ID (`consent-set` `step_2`): `telegram_id`, `purpose`, `module`,
    `action`, `text_version`; `request_id` — не поле тела, его ставит подпись `fn-id-call`. `base` — только
    с `module: 'id'`, `module`/`mailing` — только со своим модулем, иначе `403 module_not_allowed`.
  - Новый ключ `id.err.unavailable` (§6: любой сбой ID, кроме трёх `409` с текстом из ID) — в
    `i18n/*.json` и в платформенных переводах.
  - `reg-consent-pdn`, черновик: старые шаги `users.consent_pdn` / регистрации / рассылки удалены (путь
    `await_pdn` снят W50 и не достижим). Новая цепочка: `step_2` plan (эталон `consent-screen-plan`) →
    ROUTER `act`/`ignore` → `step_4` цикл 0/1 с `collect` → `step_5` `callFlow fn-id-call` (inline, ждёт,
    ввод и вывод выключены) → `step_6` outcome (эталон `consent-screen-outcome`) → `step_7` апсерт
    `sessions` → `step_8` цикл 0/1 → `step_9` `id-consent-card` → `step_10` отправка → `step_11` цикл 0/1 →
    `step_12` `callFlow reg-profile` (`ob:agree`, без ожидания). Валидация без ошибок; предупреждения
    о пинах `trigger`/`step_1` — те же, что у опубликованной версии.
  - `tg-router`, тот же черновик: `step_10` ведёт `ob:age:*|ob:base:*|ob:mod:*` в `reg_pdn`, `reg:pdn:*` —
    в `none`; `step_13` передаёт ещё `firstName`, `lastName`, `lang` (`step_27`), ввод в лог выключен.
  - Код трёх CODE-шагов `reg-consent-pdn` и `tg-router` `step_10` сверен REST `GET` с эталонами байт в байт.
- **2026-12-20** — `reg-start`, черновик: `step_12` читает `bot_contacts` (`lang`) вместо `users`;
  `step_23` `callFlow fn-id-call` `profile-get` (поля профиля для строки подтверждения и
  `profile_completed_at`; ввод и вывод выключены) → `step_24` «id profile state» (эталон
  [`id-profile-state`](../../catalog/snippets/id-profile-state.md), 25 тестов) → `step_3` решение (вывод
  выключен: в нём строка профиля). Сбой ID → отказ `id_unavailable` (`step_5` → `id.err.unavailable`,
  обычный текст). `found:true` + заполнен → регистрация как была (`register_direct` больше не ждёт
  `consent_pdn`: `found` уже значит оба согласия). Иначе `step_9`: язык (`ob_lang`), «Дальше»
  (`ob:agree`, `ob_continue`) при `found:true` или «Мне 18 лет» (`ob:age:*`, `ob_age`); `step_15` кладёт в
  черновик сессии `consented`. Ссылок на `users` в черновике нет; валидация без ошибок.
- **2026-12-20** — `menu`, черновик `oOwuSDy0vkcbFop1xirGD`: `step_1` читает `bot_contacts` (`lang`);
  `step_15` `profile-get` (`profile_completed_at`, ввод и вывод выключены) → `step_16` `id-profile-state` →
  `step_2` гейт (`idDown`, `needsOnboard`, `consented`, `needsLang`). ROUTER: `has_profile` и
  `needs_onboard` требуют `idDown = false`; новая ветка `id_down` шлёт `id.err.unavailable` (закрыто при
  сбое: без ID не известно, заполнен ли профиль). Карточка `step_4` и черновик `step_6` — как в
  `reg-start` (`ob_lang` / `ob_age` / `ob_continue`, `consented`). Ссылок на `users` нет; валидация без
  ошибок.
- **2026-12-20** — `reg-profile`, черновик `9bDw11INh8ehyUe483uIY`:
  - `step_3`: `ob:agree` принимается только на `ob_continue`; `ob_consent`, `ob:details`,
    `ob:understood`, `ob:decline` сняты (их согласие не было согласием ID); `set_lang` несёт `consented`
    из черновика. `step_4`: после языка — «Дальше» или «Мне 18 лет»; `consent_namecheck` больше ничего
    не пишет; действия `show_details`, `declined` и их тексты убраны.
  - Финал через ID: `step_17` тело `profile-upsert` (эталон
    [`profile-finish-body`](../../catalog/snippets/profile-finish-body.md), 26 тестов) → `step_18` цикл 0/1 с
    `collect` → `step_20` `fn-id-call` → `step_21` гейт (эталон
    [`profile-finish-gate`](../../catalog/snippets/profile-finish-gate.md), 30 тестов). ROUTER `step_5`
    ветвится по `step_21.writeKind`; при любом сбое ID финал становится карточкой `id.err.unavailable`, шаг
    и черновик сессии прежние (ветка `card` берёт поля из `step_21`). Ветки `finish*` идут только после
    записи профиля в ID. Ввод и вывод `step_17`, `step_20`, `step_21` выключены (в них ПД).
  - `step_22`, `step_35` пишут в `bot_contacts` только `lang` (пусто — «не трогать») вместо профиля в
    `users`. Ветки `consent` (`step_13` запись `users.consent_pdn`, `step_14`, `step_10`) и `declined`
    (`step_19`, `step_11`) удалены.
  - Ссылок на `users` нет (в `step_22`/`step_35` перезаписаны и вложенные `values.table_id`/`key_columns`:
    MCP сливает подполя и старые не удаляет); валидация без ошибок; код `step_17`, `step_21` сверен с
    эталонами байт в байт.
  - Экран рассылки — текст ID (§2 п. 5: версия в `consent-set` — та, что показана): финальная карточка
    `step_4` теперь только подтверждение, а `mailing.events.text` с кнопками `mailing.events.yes|no`
    (`reg:mkt:yes|no`) идёт вторым сообщением: `step_10`/`step_11` `id-consent-card` → `step_13`/`step_14`
    отправка, в ветках `finish` и `finish_no_event`. `reg.consent_marketing.*` больше не показываются.
- **2026-12-20** — `reg-consent-mkt`, черновик `L7I9jnZ0XRL43tqubEhQ5`: `step_2` plan (эталон
  [`mailing-consent`](../../catalog/snippets/mailing-consent.md): «Да» только на `await_marketing`) → `step_3`
  цикл 0/1 с `collect` → `step_7` `fn-id-call` `consent-set` `mailing`/`events` → `step_8` гейт (эталон
  [`mailing-consent-gate`](../../catalog/snippets/mailing-consent-gate.md), 28 тестов на оба) → `step_6`
  сессия: закрыть или, при сбое ID, оставить `await_marketing` → … → `step_5` при `idError` вместо билета
  `id.err.unavailable`. Старый `step_3` (запись `users.consent_marketing`) удалён; `continueOnFailure` у
  записи согласия больше нет. `tg-router` `step_14` и `step_20` передают `lang`. Ссылок на `users` нет;
  валидация трёх флоу без ошибок.
- **2026-12-20** — `checkin-api`, черновик: чтение `users.first_name` (`step_6`) удалено; новый `step_6`
  `fn-id-call` `profile-get` (`first_name`, ввод и вывод выключены). `step_7`: имя из ответа ID; если ID не
  ответил `200` с булевым `found`, а иначе был бы успешный чекин, — статус `id_unavailable` и текст
  `checkin.id_unavailable` («ID недоступен, повторите скан», новый ключ в трёх языках и в платформенных
  переводах), отметка не ставится. Отказы, не зависящие от ID (права, QR, событие, регистрация, уже
  отмечен), отвечают как раньше. Mini App показывает незнакомый статус как отказ с текстом сервера
  (`Scan.tsx`, `VERDICT[status] || VERDICT.invalid`), правка Mini App не нужна. Вывод `step_7` выключен
  (имя). Ссылок на `users` нет; валидация без ошибок. Замер p50 — на шаге 5.
- **2026-12-20** — `fn-delete-person`, черновик: после цикла ключей напоминаний — `step_31` `remove_value`
  `idr:<telegram_id>` (Store, `COLLECTION`, как у `tg-router` `step_30`; логи выключены). Шаги поиска и удаления
  `users` остаются, пока таблица существует (ADR-0060 §7). Валидация без ошибок.
- **2026-12-20** — логи: выключены ввод и вывод у циклов, через которые идут тела вызовов ID
  (`reg-profile` `step_18`, `reg-consent-pdn` `step_4`, `reg-consent-mkt` `step_3`). Перепроверены флаги всех
  шагов вызова ID и шагов-гейтов в семи черновиках.
- **2026-12-20** — `reg-api`, черновик: `users` не читается и не пишется (удалены `step_17`, `step_12`, `step_19`).
  - Чтение: `step_2` даёт `idReadItems` (только для `profile_get`, `profile_save`, `register`) → `step_12`
    `bot_contacts` (язык) → цикл `step_17` → `step_19` `fn-id-call` `profile-get` (6 полей профиля).
  - `step_9` — эталон [`reg-api-decide`](../../catalog/snippets/reg-api-decide.md): сбой ID — `id_error`, `503`,
    `id.err.unavailable`; согласия — `found`; `pdnDone` — новый текст `profile.pdn_in_id` (дат согласий ID не
    отдаёт); `set_lang` без требования профиля; флажок шита только даёт рассылку, отзыв — только в табе.
  - Записи: цикл `step_24` → `step_25` `profile-upsert` → `step_26` гейт `pre` → цикл `step_27` → `step_28`
    `consent-set` (`grant` `mailing.events.v1.<lang>` / `withdraw` `withdraw.mailing.v1.<lang>`, `<lang>` —
    `bot_contacts.lang`, без него `ru`) → `step_29` гейт `final` (эталон
    [`reg-api-id-gate`](../../catalog/snippets/reg-api-id-gate.md)). Роутер `step_10` и все ответы смотрят на
    `step_29`; регистрация создаётся только после успешных записей в ID.
  - `step_22` пишет язык в `bot_contacts` (пустой — «не трогать»).
  - Самоудаление (эталон [`self-delete-gate`](../../catalog/snippets/self-delete-gate.md), 3 шага одним кодом):
    `step_30` поиск `events.staff_id` → `step_31` план → цикл `step_32`/`step_33` `account-delete` → `step_34` →
    цикл `step_35`/`step_36` `fn-delete-person`, только если в `modules` ответа ID нет `events` → `step_47` ответ.
    Автор — `409`, ID не вызывается; сбой ID — `503`.
  - Тесты трёх эталонов — `tests/reg-api.test.mjs`, 55. Все шаги с ПД и вызовы ID — логи выключены. Код всех
    Code steps сверен с эталонами байт в байт; ссылок на `users` нет; валидация без ошибок.
- **2026-12-20** — `manage-api`, черновик: шесть чтений `users` заменены.
  - Имена (персонал, поиск, участники, отзывы): эталон [`id-batch-names`](../../catalog/snippets/id-batch-names.md) —
    шаг `pages` после прежнего «name ids» → цикл `fn-id-call` `profile-batch` `by_ids` (по 250) → шаг `rows`;
    шаги формы (`step_20`, `step_42`, `step_46`, `step_50`) получают те же строки формата Tables и не менялись,
    кроме входа `userRows` и выключенных логов. Новые шаги: персонал `step_40`/`step_52`/`step_76`/`step_89`, поиск
    `step_90`–`step_93`, участники `step_45`/`step_60`/`step_77`/`step_78`, отзывы `step_94`–`step_97`.
  - Счётчик подписчиков: эталон [`id-mailing-pages`](../../catalog/snippets/id-mailing-pages.md) — `step_79` слоты
    (10 страниц = 2500 человек) → цикл `step_80`: Store `get` `mlc` (`RUN`) → план → 0/1 `profile-batch` `mailing` →
    `next` → Store `put` → `step_87` `bot_contacts` `blocked_bot = true` → `step_88` слияние → `step_46`
    `consentRows`. Не дошли до конца страниц или сбой ID — исключение (отказ, §6).
  - «Бот видел контролёра» (`step_24`) — `bot_contacts`.
  - Тесты двух эталонов — `tests/id-batch.test.mjs`, 26. Код 12 новых Code steps сверен с эталонами; ссылок на
    `users` нет; валидация без ошибок.
- **2026-12-20** — `bcast-step` и `bcast-run`, черновики: аудитория из ID по ADR-0060 §4 (строка таблицы
  `bcast-step`, `bcast-run`).
  - База подписчиков (`bcast-step` `step_20`, `bcast-run` `step_10` — оба были чтением `users.consent_marketing`)
    заменена циклом эталона [`id-mailing-pages`](../../catalog/snippets/id-mailing-pages.md): `bcast-step`
    `step_20` слоты (10) → `step_60` [`step_61` Store `get` → `step_62` план → `step_63`/`step_64` 0/1
    `profile-batch` → `step_65` `next` → `step_66` Store `put`] → `step_67` `bot_contacts` заблокировавшие →
    `step_68` слияние; `bcast-run` то же с 40 слотами (10 000 подписчиков): `step_10`, `step_55`–`step_61`,
    `step_62`, `step_63`.
  - Заблокировавшие среди участников события (`bcast-step` `step_19`, `bcast-run` `step_12`) — `bot_contacts`.
  - Отметка `blocked_bot` после 403 Telegram (`bcast-run` `step_32`, `step_40`) — `upsert` в `bot_contacts` по
    `telegram_id`.
  - Правило сегментов (`bcast-step` `step_21`, `bcast-run` `step_13`): к фильтру сегментов события
    (`registered`, `attended`, `no_show`) добавлено пересечение с подписчиками ID — раньше они уходили всем
    зарегистрированным, независимо от согласия на рассылку. `all_consent` и `no_reg` и так брали базу
    подписчиков. Остальной код шагов не менялся; офлайн-проверка на выдуманных id — пять случаев сегментов
    и превью, все прошли.
  - Логи выключены на всех шагах с id (включая выходы `member csv` и `assemble members`). Код новых Code steps
    сверен с эталоном; ссылок на `users` нет ни в одном из 11 черновиков; валидация без ошибок. Все 16 шагов
    `callFlow fn-id-call` в 12 флоу и их циклы — с выключенными логами.
- **2026-12-20** — `migrations`: строки `2026-12-20-w148-01` и `-02` (`create` переменных `id_legal_url`,
  `id_texts_draft`, коммит `abeac8f`). Правки черновиков строк не получают (схема `migrations`); строки
  `publish` 11 флоу — в окне публикации шага 4.
- **2026-12-20** — шаг 4 по подтверждению владельца («ок», 2026-12-20). Окно `migration_open_until` до 18:20 UTC
  в обоих проектах.
  - ID QA `migrate-undo` (`real`, прогон `qa-real-2026-11-24`), прогон `cUR6TSFvznYxokFd5wNjo`: `removed: true`,
    `selected 115`, `removed_inserted 115`, остальные счётчики 0. `migration_undo_mode` → `off`.
  - `id-migrate` `dry-real` (`p9mgNv9fcd34H6zl59iG9`): `rows 120`, `distinct 120`, `left_behind 5`, аномалий 0,
    `expected {sent 115, base 115, module 115, mailing 80}`, 12 батчей. На одного меньше, чем 2026-11-24: тот
    человек был `skipped_deleted` (строка `deletion_log` в ID) и из `users` удалён.
  - `id-migrate` `real`, прогон `qa-real-2026-12-20` (`lnRNvbdX4BPCEMA5WOCLP`, 28 с): `pass: true`; `sent 115`,
    `members_inserted 115`, `created {base 115, module 115, mailing 80}`, `skipped 0`, `log_written 310`;
    `migrate-verify` `match`, `digest_ok`, `count_ok`, `marked 115`. Затем `migration_mode = off`, окно закрыто
    в обоих проектах (16:23 UTC).
  - Перенос в `bot_contacts` — разовый флоу [`bot-contacts-init`](../../catalog/flows/bot-contacts-init.md)
    (черновик, `KV905UbczKZfeL9g0BXIC`). Первый запуск упал на первой записи: поле `blocked_bot` BOOLEAN не
    принимает строку `"false"` (воспроизведено `ap_run_action` на выдуманном `9000000000000901`, строка
    удалена). План отдаёт boolean; второй запуск `UzkPx1zCrVW7FscY6pIoX`: `pass: true`, `users 120`,
    `to_write 120`, `written 120`, `before 0`, `after 120`, `blocked 76`, `no_lang 1`, `no_date 0`. Фильтр
    `blocked_bot eq "true"` по BOOLEAN отдаёт 76 — совпадает.
  - **Та же ошибка была в черновиках, найдена до публикации:** `tg-router` `step_6` писал `blocked_bot` строкой
    `"false"` (упал бы на каждом апдейте), `bcast-run` `step_32`/`step_40` — строкой `"true"`. Исправлено на
    boolean `false`/`true`.
  - Публикация 12 флоу одним окном (16:25 UTC), подфлоу первыми, `tg-router` последним. Версии:
    `fn-delete-person` `r3rE2kcw5vmTpEcaLgNo3`, `reg-start` `YNuBR8D4tRLAZDsZYOiz1`, `menu`
    `oOwuSDy0vkcbFop1xirGD`, `reg-consent-pdn` `C8xWjYMEhsxyqdBzR3tED`, `reg-profile` `9bDw11INh8ehyUe483uIY`,
    `reg-consent-mkt` `L7I9jnZ0XRL43tqubEhQ5`, `checkin-api` `Ucfy1698EYDimwevkNDPE`, `manage-api`
    `OoNp14TrwEplVmpaleBUu`, `bcast-step` `GP36nWWj0quAsdIRzxt16`, `bcast-run` `pAGGivvu0M6J2LBAV1r79`,
    `tg-router` `mCuSBhBwEjzVr7uUNGT6T`; `reg-api` `JUCvKf3kUTySJyaoqOTiU`, затем `whfO5f6XYOWnF3OKSvjMY`.
  - Вторая публикация `reg-api`: `check-texts` нашёл в `step_9` ключ `profile.pdn_done` со значением `''`
    вместо ссылки `$t` (след обнуления в шаге 3). Правка одним ключом через `ap_update_step` заменила весь
    `texts` (22 ключа → 1) — поймано сверкой черновика с экспортом до публикации; `texts` восстановлен из
    экспорта опубликованной версии, черновик отличается от неё только этим ключом.
  - Экспорт REST `tools/export-flows.sh`: все флоу проекта (у флоу вне пакета версии те же, изменилась
    только полнота снимка REST против MCP). `check-texts` 0 расхождений, `check-export-secrets` чисто,
    `check-id-texts` 0; ссылок на `users` в 11 флоу нет.
- **2026-12-20** — `migrations` `2026-12-20-w148-03`…`-18`: `create`/`delete` `bot-contacts-init`, 13 строк `publish`
  (12 флоу, `reg-api` дважды), окно `migration_open_until`. Флоу `bot-contacts-init` удалён после переноса, код
  плана — в карточке. `tools/check-migrations.py`: расхождений по объектам W148 нет; 28 старых (B1
  `fn-hmac-init-data`, B4, C) — не этого пакета, как в W144.
- **2026-12-20** — заморожено по решению владельца после шага 4. QA-бот остаётся на ID API (12 опубликованных
  флоу), откат — переопубликовать экспорт до шага 4 (`flows/*.json` до `e611a3b`). Сквозная проверка (шаг 5)
  требует Telegram владельца: бот пишет в настоящие чаты, Mini App принимает только подписанный `initData`.

## Ревью

## Хвосты и блокеры

- **Потолок страниц `mailing`.** `manage-api` берёт до 10 страниц (2500 подписчиков), сверх — отказ экрана
  участников. Цена цикла фиксированной длины; Store `get` в проекте впервые — его вывод (`{{step['output']}}` как
  строка) проверить на прогоне в шаге 5.
- **Ключ курсора `mlc` (Store, `RUN`).** Если в одном прогоне цикл страниц пройдёт дважды (вложенный вызов
  в том же прогоне), второй проход увидит чужой курсор на слоте 0 и откажет (fail closed). Проверить на
  сквозном прогоне, что `bcast-step`/`bcast-run`/`manage-api` получают свой прогон.
- **Сегменты события теперь только для подписчиков.** До W148 `registered`/`attended`/`no_show` шли всем
  зарегистрированным; ADR-0060 §4 требует «`mailing` ∩ сегмент». Число получателей у этих сегментов
  уменьшится — сказать организаторам при запуске.
- **`ap_update_step` и вложенные объекты CODE.** Вход-объект (`texts`) может замениться целиком, а не
  слиться. После правки входа CODE — сверять черновик с экспортом опубликованной версии.
- **Подпись флажка рассылки в Mini App.** Таб «Профиль» и шит регистрации показывают `reg.mkt.label` («Присылать
  анонсы других событий»), а `reg-api` записывает версию текста ID `mailing.events.v1.<lang>`. По §2 записанная
  версия должна быть тем текстом, что видел человек. Нужна правка Mini App (показать `mailing.events.text`) —
  вне 11 флоу; решение владельца до prod. На QA тексты ID — черновики.
- **Пустой язык прогона.** `tg-router` `step_27` отдаёт `lang = ''`, если нет ни `bot_contacts.lang`, ни языка в
  черновике, а язык Telegram не `ru|uz|en`; `$t` тогда берёт `ru` (ADR-0045 §4), а `consent-screen-plan`,
  `mailing-consent` и `id-consent-card` считают такой язык неверным (закрыто при сбое: отказ, а не согласие
  с чужой версией). На практике не достижимо: без `bot_contacts.lang` первой идёт карточка языка, и выбранный
  язык лежит в черновике. Проверить в E2E (шаг 5); если достижимо — подставлять `ru` в `step_27`.
- **Узбекский алфавит.** Тексты согласий ID на новом алфавите, остальной бот — на старом. Решается
  вместе с ID-20 (ID), не в этом пакете.
