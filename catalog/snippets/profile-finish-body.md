# Эталон: profile-finish-body

**Инвариант:** профиль пишется в ID одним вызовом `profile-upsert` и только на финале онбординга
(`finish`, `finish_no_event`); в теле — только поля write allow-list ID, каждое строкой не длиннее 256
символов или `null` («не трогать»); пустое — `null`, чтобы не затереть значение у человека, профиль
которого уже есть ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §4; ID ADR-0033).

**Встраивают:** `reg-profile` — шаг «profile-upsert body» после `step_4`.

## Что делает

**Входы:** `render` — вывод `step_4` (`writeKind`, `profile`, `now`); `telegramId`, `firstName`,
`lastName` — из триггера (имя и фамилия Telegram).

**Выход:** `{ items }` — `[]` или `[{ api: 'profile-upsert', body }]`.

| Поле тела | Откуда |
|---|---|
| `telegram_id` | `telegramId` (строка `^[1-9][0-9]{0,15}$`, иначе вызова нет — `items: []` и `broken: true`) |
| `first_name`, `last_name` | имя и фамилия Telegram |
| `profile_first_name`, `profile_last_name` | `profile.first`, `profile.last` |
| `position`, `company`, `city` | `profile.position`, `profile.company`, `profile.city` |
| `profile_completed_at` | `now` |
| `lang` | `profile.lang`, только `ru` / `uz` / `en` |

- Значение обрезается по краям и до 256 символов (город приходит свободным текстом без предела).
- `broken: true` — финал без верного `telegram_id`: следующий шаг отвечает отказом, как на сбой ID.

## Код

```js
// profile-finish-body (ADR-0060 §4): one profile-upsert on finish. Body is PD: log off.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const r = isObj(inputs.render) ? inputs.render : {};
  const kind = str(r.writeKind);
  if (kind !== 'finish' && kind !== 'finish_no_event') return { items: [], broken: false };
  const tid = str(inputs.telegramId);
  if (!/^[1-9][0-9]{0,15}$/.test(tid)) return { items: [], broken: true };
  const p = isObj(r.profile) ? r.profile : {};
  const v = (x) => { const s = str(x).trim().slice(0, 256); return s === '' ? null : s; };
  const lang = ['ru', 'uz', 'en'].includes(str(p.lang)) ? str(p.lang) : null;
  const body = {
    telegram_id: tid,
    first_name: v(inputs.firstName), last_name: v(inputs.lastName),
    profile_first_name: v(p.first), profile_last_name: v(p.last),
    position: v(p.position), company: v(p.company), city: v(p.city),
    profile_completed_at: v(r.now) || new Date().toISOString(),
    lang,
  };
  return { items: [{ api: 'profile-upsert', body }], broken: false };
};
```

## Почему так

- **`null`, а не `""`.** У человека, профиль которого есть в ID, но не заполнен (`ob_continue`), пустой
  ответ не должен стирать то, что он ввёл на странице ID; стереть поле можно только `clear` (ID ADR-0034),
  а онбординг ничего не стирает.
- **`profile_completed_at` всегда есть**: по нему `reg-start` и `menu` решают, что онбординг пройден.
