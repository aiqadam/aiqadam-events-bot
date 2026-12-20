# Эталон: id-mailing-pages

**Инвариант:** аудитория рассылки — только `profile-batch` `mailing` ID, все страницы до конца; не дошли до
конца или страница не ответила — отказ, а не урезанная аудитория ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md)
§4, §6).

**Встраивают:** `manage-api` (счётчик подписчиков), `bcast-step`, `bcast-run`. Одним кодом четыре шага:

1. `slots` до цикла → `slots` (номера страниц, не больше `maxPages`).
2. В цикле по `slots`: Store `get` ключа `mlc` (область `RUN`, по умолчанию `''`) → `page` → цикл 0/1
   `fn-id-call` → `next` → Store `put` `mlc` = `next`. `loopCollect` цикла: `{ next, ids }` шага `next`.
3. `merge` после цикла → `{ ids, reachable, count, records }`; `blockedRows` — `bot_contacts` с
   `blocked_bot = true`.

Логи всех шагов выключены (id — ПД).

## Что делает

- `page`: нулевая страница — с пустым курсором; дальше — только если в Store лежит курсор (id).
- `next`: ответ `200 {ok, profiles}` → `ids` и новый курсор (`<done>` на пустом `next_cursor`); курсор, не
  растущий вперёд, сбой или нет ответа → `<err>`. Без вызова состояние переносится (`<done>` или `<err>`).
- `merge`: исключение `id_unavailable`, если есть `<err>`, пропущенная итерация или последняя не `<done>`
  (страниц больше `maxPages`). Иначе: `ids` без повторов, `reachable` — без заблокировавших бота, `count`,
  `records` — строки формата Tables (`telegram_id`, `consent_marketing = 'true'`, `blocked_bot`) для прежних
  шагов формы.

## Код

```js
// id-mailing-pages (ADR-0060 §4): the mailing audience by profile-batch mailing, page by page; the cursor lives in
// Store (scope RUN) between iterations of a slot loop. Ids are PD: log off.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const ID = /^[1-9][0-9]{0,15}$/;
  const DONE = '<done>';
  const ERR = '<err>';
  const stage = str(inputs.stage);
  if (stage === 'slots') {
    const n = Number(inputs.maxPages);
    const max = Number.isInteger(n) && n >= 1 && n <= 100 ? n : 40;
    return { slots: Array.from({ length: max }, (_, i) => i) };
  }
  const index = Number(inputs.index);
  const stored = str(inputs.stored);
  if (stage === 'page') {
    let cursor = null;
    if (index === 0 && stored === '') cursor = '';
    else if (index > 0 && ID.test(stored)) cursor = stored;
    return { items: cursor === null ? [] : [{ api: 'profile-batch', body: { mode: 'mailing', fields: [], cursor } }] };
  }
  if (stage === 'next') {
    const called = (index === 0 && stored === '') || (index > 0 && ID.test(stored));
    if (!called) return { next: stored === DONE ? DONE : ERR, ids: [] };
    const list = Array.isArray(inputs.collected) ? inputs.collected : [];
    const r = isObj(list[0]) ? list[0] : {};
    const b = isObj(r.body) ? r.body : {};
    if (!(r.ok === true && r.status === 200 && b.ok === true && Array.isArray(b.profiles))) return { next: ERR, ids: [] };
    const ids = b.profiles.map((p) => (isObj(p) ? str(p.telegram_id) : '')).filter((id) => ID.test(id));
    const nc = str(b.next_cursor);
    return { next: nc === '' ? DONE : (ID.test(nc) && nc > stored ? nc : ERR), ids };
  }
  // stage merge: every slot answered, none failed, the last one reached the end — else refuse (§6).
  const pages = Array.isArray(inputs.pages) ? inputs.pages : [];
  if (pages.length === 0 || pages.some((p) => !isObj(p) || p.next === ERR) || pages[pages.length - 1].next !== DONE) throw new Error('id_unavailable');
  const blocked = new Set();
  const rows = Array.isArray(inputs.blockedRows) ? inputs.blockedRows : (isObj(inputs.blockedRows) && Array.isArray(inputs.blockedRows.records) ? inputs.blockedRows.records : []);
  rows.forEach((rec) => {
    const out = {};
    Object.values((rec && rec.cells) || {}).forEach((c) => { if (isObj(c) && typeof c.fieldName === 'string') out[c.fieldName] = str(c.value); });
    if (out.blocked_bot === 'true' && ID.test(out.telegram_id)) blocked.add(out.telegram_id);
  });
  const seen = new Set();
  const ids = [];
  pages.forEach((p) => (Array.isArray(p.ids) ? p.ids : []).forEach((id) => { if (ID.test(str(id)) && !seen.has(id)) { seen.add(id); ids.push(id); } }));
  const reachable = ids.filter((id) => !blocked.has(id));
  const records = ids.map((id) => ({ cells: {
    telegram_id: { fieldName: 'telegram_id', value: id },
    consent_marketing: { fieldName: 'consent_marketing', value: 'true' },
    blocked_bot: { fieldName: 'blocked_bot', value: blocked.has(id) ? 'true' : '' }
  } }));
  return { ids, reachable, count: reachable.length, records };
};
```

## Почему так

- **Курсор в Store `RUN`.** Итерации цикла не видят выход друг друга, а `next_cursor` следующей страницы
  известен только после предыдущей. Область `RUN` живёт один прогон: чистить нечего, прогоны не мешают друг другу.
- **Без нового подфлоу.** Подфлоу, вызывающий `fn-id-call`, — отдельное решение (как ADR-0061); здесь хватает
  шагов в самом флоу.
- **Потолок `maxPages`** — цена цикла фиксированной длины; превышение — отказ, видный в логе, а не тихо
  урезанная аудитория.
