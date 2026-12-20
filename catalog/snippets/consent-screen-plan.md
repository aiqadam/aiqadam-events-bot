# Эталон: consent-screen-plan

**Инвариант:** одна кнопка — не больше одного согласия; согласие ставится только той кнопкой, которая
стоит под его текстом, и только на своём шаге диалога. Версия текста в `text_version` — та, что
показана: `<purpose>.<module>.v<N>.<lang>` с языком прогона
([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §2; ID инвариант 4).

**Встраивают:** `reg-consent-pdn` — шаг «plan».

## Что делает

**Входы:** `callbackData`, `sessionDraft` (JSON `sessions.draft`), `telegramId`, `lang` (язык прогона из
`tg-router`), `v_base`, `v_module` (номера версий из переводов `_v.base.id`, `_v.module.events`).

**Выход:** `{ action, callItems, draft }`.

| Кнопка | Шаг сессии | `action` | `callItems` |
|---|---|---|---|
| `ob:age:yes` | `ob_age` | `show_base` | — |
| `ob:age:no` | `ob_age` | `age_no` | — |
| `ob:base:yes` | `ob_base` | `grant_base` | `consent-set` `base`/`id` `grant` |
| `ob:base:no` | `ob_base` | `base_no` | — |
| `ob:mod:yes` | `ob_module` | `grant_module` | `consent-set` `module`/`events` `grant` |
| `ob:mod:no` | `ob_module` | `module_no` | — |
| другое сочетание | | `ignore` | — |

- `callItems` — `[]` или `[{ api: 'consent-set', body }]`; вызов идёт циклом по 0 или 1 элементу.
- Неверный `telegramId`, язык не из трёх или номер версии не `1…9999` при кнопке согласия →
  `action: 'broken'`, вызова нет (закрыто при сбое: согласие без верной версии не пишется).
- `draft` — разобранный черновик (`{}` при битом JSON): его поля нужны следующему шагу.

## Код

```js
// reg-consent-pdn plan (ADR-0060 §2): which consent screen, which single consent-set call. No PD in output.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  let draft = {};
  try { const d = JSON.parse(str(inputs.sessionDraft) || '{}'); draft = d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } catch (e) { draft = {}; }
  const step = str(draft.step);
  const cb = str(inputs.callbackData);
  const MAP = {
    'ob:age:yes': ['ob_age', 'show_base'], 'ob:age:no': ['ob_age', 'age_no'],
    'ob:base:yes': ['ob_base', 'grant_base'], 'ob:base:no': ['ob_base', 'base_no'],
    'ob:mod:yes': ['ob_module', 'grant_module'], 'ob:mod:no': ['ob_module', 'module_no'],
  };
  const m = MAP[cb];
  if (!m || m[0] !== step) return { action: 'ignore', callItems: [], draft };
  const action = m[1];
  if (action !== 'grant_base' && action !== 'grant_module') return { action, callItems: [], draft };
  const tid = str(inputs.telegramId);
  const lang = str(inputs.lang);
  const v = str(action === 'grant_base' ? inputs.v_base : inputs.v_module);
  if (!/^[1-9][0-9]{0,15}$/.test(tid) || !['ru', 'uz', 'en'].includes(lang) || !/^[1-9][0-9]{0,3}$/.test(v)) {
    return { action: 'broken', callItems: [], draft };
  }
  const body = action === 'grant_base'
    ? { telegram_id: tid, purpose: 'base', module: 'id', action: 'grant', text_version: 'base.id.v' + v + '.' + lang }
    : { telegram_id: tid, purpose: 'module', module: 'events', action: 'grant', text_version: 'module.events.v' + v + '.' + lang };
  return { action, callItems: [{ api: 'consent-set', body }], draft };
};
```

## Почему так

- **Пара «кнопка + шаг».** Старая кнопка из прошлой карточки (шаг уже другой) ничего не делает: иначе
  повторное нажатие «Даю согласие» после отказа поставило бы согласие, которого человек сейчас не видит.
- **Вывод без данных человека**, кроме `telegram_id` в теле вызова; имена в черновике сюда не
  копируются (они нужны только `reg-profile`).
