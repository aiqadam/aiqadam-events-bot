# Эталон: id-profile-state

**Инвариант:** профиль человека бот берёт только из ответа ID `profile-get`; сбой ID — это «ID
недоступен», а не «человека нет» (закрыто при сбое: без ответа ID не регистрируем и не спрашиваем
согласия заново). `found:true` значит, что базовое согласие и согласие модуля в силе (ID ADR-0025), —
согласия у такого человека не переспрашиваются ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md)
§2, §4, §6).

**Встраивают:** `reg-start` и `menu` — шаг «id profile state» после вызова `fn-id-call` `profile-get`.

## Что делает

**Входы:** `answer` — вывод `fn-id-call` (`{ok, status, body, reason}`, `body` — ответ ID
`{ok, found, profile, mailing}`); `contacts` — вывод `tables-find-records` по `bot_contacts` (поле `lang`).

**Выход:** `{ idOk, found, profileDone, profileLine, needsLang }`.

- `idOk` — ID ответил `200` с `found` булевым; иначе `false`, остальные поля пустые/ложные.
- `found` — профиль есть и оба согласия в силе.
- `profileDone` — `found` и `profile_completed_at` не пусто.
- `profileLine` — «Имя Фамилия · должность» из полей профиля (как раньше из `users`), только при
  `profileDone`.
- `needsLang` — в `bot_contacts` нет `ru|uz|en` для человека: первая карточка онбординга спрашивает язык.

## Код

```js
// id-profile-state (ADR-0060 §2, §4, §6): profile-get answer → registration state. Output holds PD (profileLine): log off.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const a = isObj(inputs.answer) ? inputs.answer : {};
  const body = isObj(a.body) ? a.body : {};
  let rows = inputs.contacts;
  if (isObj(rows) && Array.isArray(rows.records)) rows = rows.records;
  const cell = (rec, name) => {
    const c = (rec && rec.cells) || {};
    for (const k of Object.keys(c)) if (c[k] && c[k].fieldName === name) return str(c[k].value);
    return '';
  };
  const lang = Array.isArray(rows) && rows.length ? cell(rows[0], 'lang').trim() : '';
  const needsLang = !['ru', 'uz', 'en'].includes(lang);
  const idOk = a.ok === true && a.status === 200 && body.ok === true && typeof body.found === 'boolean';
  if (!idOk) return { idOk: false, found: false, profileDone: false, profileLine: '', needsLang };
  const found = body.found === true;
  const p = found && isObj(body.profile) ? body.profile : {};
  const profileDone = found && str(p.profile_completed_at).trim() !== '';
  let profileLine = '';
  if (profileDone) {
    const nm = (str(p.profile_first_name).trim() + ' ' + str(p.profile_last_name).trim()).trim();
    const work = str(p.position).trim();
    profileLine = nm + (work ? ' · ' + work : '');
  }
  return { idOk: true, found, profileDone, profileLine, needsLang };
};
```

## Почему так

- **`status === 200` и булев `found`.** `fn-id-call` отдаёт `ok:true` только на `2xx`; проверка формы
  ответа ловит чужой или пустой ответ, чтобы он не читался как «нового человека».
- **Язык — из `bot_contacts`, не из ID.** `lang` в ID — поле профиля, а язык интерфейса бота — состояние
  доставки модуля (ADR-0059 §2); у нового человека профиля в ID ещё нет.
