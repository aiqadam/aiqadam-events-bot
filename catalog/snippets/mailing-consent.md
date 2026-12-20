# Эталон: mailing-consent (plan + gate)

**Инвариант:** согласие на рассылку ставится только кнопкой «Да» под текстом ID `mailing.events.text`, на
шаге `await_marketing`, одним `consent-set` `mailing`/`events` `grant` с версией показанного текста
`mailing.events.v<N>.<lang>`; «Нет» ничего не пишет. Сбой ID — текст «Сервис временно недоступен», сессия
остаётся на `await_marketing` (кнопку можно нажать снова), билет не отправляется
([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §2 п. 5, §4, §6).

**Встраивают:** `reg-consent-mkt` — `step_2` (plan, первый блок кода) и шаг «gate» после цикла `consent-set`
(второй блок, эталон [mailing-consent-gate](mailing-consent-gate.md)).

## Что делает (plan)

**Входы:** `callbackData`, `sessionDraft`, `telegramId`, `lang` (язык прогона из `tg-router`), `v_mailing`
(`{{$t['_v.mailing.events']}}`).

**Выход:** прежние поля шага (`isYes`, `consentValue`, `eventId`, `eventIdOrNone`, `utm`, `now`) и
`callItems` (`[]` или один `consent-set`), `broken`.

- `isYes` — `reg:mkt:yes` **и** шаг черновика `await_marketing`; старая кнопка с другого шага — как «Нет».
- `broken` — «Да», но `telegram_id`, язык или версия неверны: вызова нет, гейт отвечает как на сбой ID.

## Код

```js
// mailing-consent plan (ADR-0060 §2 p.5): reg:mkt:yes on await_marketing → one consent-set mailing/events grant.
export const code = async (inputs) => {
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  let draft = {};
  try { const d = JSON.parse(str(inputs.sessionDraft) || '{}'); draft = d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } catch (e) { draft = {}; }
  const eventId = str(draft.eventId);
  const isYes = str(inputs.callbackData) === 'reg:mkt:yes' && str(draft.step) === 'await_marketing';
  const base = {
    isYes, consentValue: isYes ? 'true' : 'false', eventId,
    // W102: непустой sentinel для фильтра step_4 (пустой eq валит шаг).
    eventIdOrNone: eventId !== '' ? eventId : '__none__',
    utm: str(draft.utm), now: new Date().toISOString(),
  };
  if (!isYes) return Object.assign(base, { callItems: [], broken: false });
  const tid = str(inputs.telegramId), lang = str(inputs.lang), v = str(inputs.v_mailing);
  if (!/^[1-9][0-9]{0,15}$/.test(tid) || !['ru', 'uz', 'en'].includes(lang) || !/^[1-9][0-9]{0,3}$/.test(v)) {
    return Object.assign(base, { callItems: [], broken: true });
  }
  const body = { telegram_id: tid, purpose: 'mailing', module: 'events', action: 'grant', text_version: 'mailing.events.v' + v + '.' + lang };
  return Object.assign(base, { callItems: [{ api: 'consent-set', body }], broken: false });
};
```
