# Эталон: id-batch-names

**Инвариант:** имена людей для экранов организатора берутся из ID (`profile-batch` `by_ids`, страницы по 250), а не
из `users`; без ответа ID экран не строится ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §4, §6).

**Встраивают:** `manage-api` — шаги имён (персонал, поиск, участники, отзывы): `pages` до цикла `fn-id-call`,
`rows` после него; шаги формы получают `rows.records` вместо строк `users` и не меняются. Логи выключены.

## Что делает

**Входы:** `stage` (`pages` | `rows`), `idsCsv` (вывод прежних шагов «name ids»), `fields` (из списка чтения
`events`, ID ADR-0015), `collected` (ответы цикла).

- `pages` → `{ items }`: верные id без повторов, по 250 на запрос; `__none__` и чужие значения отбрасываются.
- `rows` → `{ records }`: строки формата Tables (`cells[*].fieldName/value`) только для запрошенных id;
  `null` → `''`. Нет ответа на любую страницу или он не `200 {ok, profiles}` — исключение `id_unavailable`.
- Человека без согласий в силе ID не отдаёт (ID ADR-0025): у него нет имени, форма показывает его id, как
  раньше для отсутствующих в `users`.

## Код

```js
// id-batch-names (ADR-0060 §4): names by profile-batch by_ids, pages of 250, answer as Tables rows. Ids are PD: log off.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const ID = /^[1-9][0-9]{0,15}$/;
  const ALLOWED = ['first_name', 'last_name', 'username', 'profile_first_name', 'profile_last_name', 'position', 'company', 'city'];
  const fields = (Array.isArray(inputs.fields) ? inputs.fields : []).filter((f) => ALLOWED.includes(f));
  if (fields.length === 0) throw new Error('bad_fields');
  const seen = new Set();
  const ids = str(inputs.idsCsv).split(',').map((s) => s.trim()).filter((s) => ID.test(s) && !seen.has(s) && seen.add(s));
  const pages = [];
  for (let i = 0; i < ids.length; i += 250) pages.push({ api: 'profile-batch', body: { mode: 'by_ids', ids: ids.slice(i, i + 250), fields } });
  if (str(inputs.stage) === 'pages') return { items: pages };
  // stage rows: every page must have an answer 200 {ok, profiles}, or the caller refuses (§6).
  const got = Array.isArray(inputs.collected) ? inputs.collected : [];
  if (got.length !== pages.length) throw new Error('id_unavailable');
  const records = [];
  got.forEach((r) => {
    const b = isObj(r) && isObj(r.body) ? r.body : {};
    if (!(isObj(r) && r.ok === true && r.status === 200 && b.ok === true && Array.isArray(b.profiles))) throw new Error('id_unavailable');
    b.profiles.forEach((p) => {
      if (!isObj(p) || !seen.has(str(p.telegram_id))) return;
      const cells = { telegram_id: { fieldName: 'telegram_id', value: str(p.telegram_id) } };
      fields.forEach((f) => { cells[f] = { fieldName: f, value: str(p[f]) }; });
      records.push({ cells });
    });
  });
  return { records };
};
```

## Почему так

- **Формат строк Tables**, чтобы четыре шага формы остались прежними и их тесты — тоже.
- **Исключение, а не пустые имена:** §6 — без ID отказ; пустые имена выглядели бы как данные.
