# Эталон: reg-api-decide

**Инвариант:** профиль, согласия и рассылка — из ID (`profile-get`), язык — из `bot_contacts`; `users` не
читается ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §3, §4). Записи в ID только
планируются (`upsertItems`, `mailingItems`), исполняют их циклы после шага. Сбой ID — отказ (§6).

**Встраивают:** `reg-api` `step_9` (decide). Ввод и вывод выключены (ПД).

## Что делает

**Входы (новые к прежним):** `idRead` — `collected` цикла `profile-get` (0 или 1 ответ `fn-id-call`);
`contactRows` — строка `bot_contacts`; `vMailing`, `vWithdraw` — `$t['_v.mailing.events']`,
`$t['_v.withdraw.mailing']`. Убраны `userRows`, `consentPdn`.

**Выход:** прежние поля ответа (`ok`, `outcome`, `error`, `reason`, `text`, `eventId`, `mine`, `regId`,
`consentMarketing`, `profile`, `lang`, `pdnDone`, `httpStatus`) и `upsertItems`, `mailingItems`.

| Действие | ID | Что меняется |
|---|---|---|
| `profile_get`, `profile_save`, `register` | нужен | нет ответа `200` с булевым `found` → `outcome: id_error`, `503`, `id.err.unavailable` |
| `profile_get` | | профиль из ID (`found:false` — пустой), `consentMarketing` = `mailing`, `lang` из `bot_contacts`, `pdnDone` = `profile.pdn_in_id` |
| `profile_save` | | `found:false` → `pdn_required`; `profile-upsert` (пустое — `null`, стёртая компания — `clear`; `profile_completed_at` только если его не было); `consent-set` только при смене флажка: `grant` `mailing.events.v<N>.<lang>` или `withdraw` `withdraw.mailing.v<N>.<lang>` |
| `register` | | `found:false` → `pdn_required`; профиль из шита → `profile-upsert`; флажок шита только даёт согласие (не отзывает) |
| `set_lang` | не нужен | профиль не требуется; язык пишет ветка в `bot_contacts` |
| `mine`, `cancel`, `delete_account` | не нужен | как раньше |

`<lang>` — язык бота из `bot_contacts`, без него — `ru` (как `$t`, ADR-0045 §4).

## Код

```js
// reg-api decide (ADR-0060 §3, §4, §6): the profile, consents and mailing come from ID (profile-get), the
// language from bot_contacts; ID writes are planned here (upsertItems, mailingItems) and run after. Log off.
export const code = async (inputs) => {
  const texts = (inputs.texts && typeof inputs.texts === 'object') ? inputs.texts : {};
  const t = (key, vars) => {
    let s = String(texts[key] === undefined || texts[key] === null ? key : texts[key]);
    if (vars) Object.keys(vars).forEach((k) => { s = s.split('{' + k + '}').join(String(vars[k])); });
    return s;
  };
  const str = (v) => String(v === undefined || v === null ? '' : v);
  const arr = (src) => Array.isArray(src) ? src : (src && Array.isArray(src.records) ? src.records : []);
  const flat = (rec) => {
    const out = {};
    const cells = (rec && rec.cells) || {};
    Object.keys(cells).forEach((fid) => {
      const c = cells[fid];
      if (c && typeof c === 'object' && typeof c.fieldName === 'string') out[c.fieldName] = c.value === undefined || c.value === null ? '' : String(c.value);
    });
    return out;
  };
  const parseIso = (s) => Date.parse(/[Zz]$/.test(s) || /[+-][0-9]{2}:?[0-9]{2}$/.test(s) ? s : s + 'Z');
  const dateFmt = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fmt = (iso) => {
    const ms = parseIso(iso);
    return isFinite(ms) ? dateFmt.format(new Date(ms)) : '';
  };

  const telegramId = str(inputs.telegramId);
  const action = str(inputs.action);
  const eventId = str(inputs.eventId);
  const consentMarketing = inputs.consentMarketing === true || str(inputs.consentMarketing) === 'true';
  const now = str(inputs.now);
  // W114: язык интерфейса из таба «Профиль» — сужаем до ru|uz|en (значение
  // уедет в bot_contacts.lang; чужое не пишем).
  const LANG_OK = ['ru', 'uz', 'en'];
  const lang = LANG_OK.indexOf(str(inputs.lang)) >= 0 ? str(inputs.lang) : '';
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  // W148: язык бота (bot_contacts.lang) — для версии текста рассылки; без него — ru, как $t (ADR-0045 §4).
  const contact = arr(inputs.contactRows).map(flat).find((r) => str(r.telegram_id) === telegramId) || {};
  const botLang = LANG_OK.indexOf(str(contact.lang)) >= 0 ? str(contact.lang) : '';
  const verLang = botLang || 'ru';
  const ver = (v) => (/^[1-9][0-9]{0,5}$/.test(str(v)) ? str(v) : '');
  const vMailing = ver(inputs.vMailing);
  const vWithdraw = ver(inputs.vWithdraw);
  // W148: ответ profile-get (цикл 0/1, step_2.idReadItems). Нужен для profile_get, profile_save, register.
  const NEEDS_ID = ['profile_get', 'profile_save', 'register'];
  const idList = Array.isArray(inputs.idRead) ? inputs.idRead : [];
  const idAns = isObj(idList[0]) ? idList[0] : {};
  const idBody = isObj(idAns.body) ? idAns.body : {};
  const idOk = idAns.ok === true && idAns.status === 200 && idBody.ok === true && typeof idBody.found === 'boolean';
  const found = idOk && idBody.found === true;
  const idProf = found && isObj(idBody.profile) ? idBody.profile : {};
  const mailing = found && idBody.mailing === true;
  const tidOk = /^[1-9][0-9]{0,15}$/.test(telegramId);
  const reqProfile = {
    first: str(inputs.profileFirst).trim(),
    last: str(inputs.profileLast).trim(),
    position: str(inputs.profilePosition).trim(),
    company: str(inputs.profileCompany).trim(),
    city: str(inputs.profileCity).trim()
  };
  const validProfile = (o) => {
    if (o.first.length < 2 || o.last.length < 2) return false;
    if ((o.first + ' ' + o.last).length > 80) return false;
    if (o.position === '' || o.position.length > 200) return false;
    if (o.city === '' || o.city.length > 100) return false;
    return true;
  };

  // Постфильтры повторяют фильтры шагов — defense in depth (Q25).
  const myRegs = arr(inputs.myRegs).map(flat).filter((r) => str(r.telegram_id) === telegramId);
  const eventRegs = arr(inputs.eventRegs).map(flat).filter((r) => str(r.event_id) === eventId);
  const ev = arr(inputs.eventRecords).map(flat).find((r) => str(r.id) === eventId);
  const profileDone = str(idProf.profile_completed_at) !== '';
  const storedProfile = {
    first: str(idProf.profile_first_name),
    last: str(idProf.profile_last_name),
    position: str(idProf.position),
    company: str(idProf.company),
    city: str(idProf.city)
  };
  // Тело profile-upsert: пустое — «не трогать» (null); компанию, стёртую в табе, — через clear (ID ADR-0034).
  const nul = (s) => (s === '' ? null : s.slice(0, 256));
  const upsertOf = (p, completedAt) => {
    const body = {
      telegram_id: telegramId,
      profile_first_name: nul(p.first), profile_last_name: nul(p.last),
      position: nul(p.position), company: nul(p.company), city: nul(p.city),
      profile_completed_at: completedAt
    };
    if (p.company === '' && storedProfile.company !== '') body.clear = ['company'];
    return [{ api: 'profile-upsert', body: body }];
  };
  // Согласие на рассылку — своим действием (флажок таба или шита), версия по языку бота (ADR-0060 §3).
  const mailingOf = (grant) => [{ api: 'consent-set', body: {
    telegram_id: telegramId, purpose: 'mailing', module: 'events', action: grant ? 'grant' : 'withdraw',
    text_version: grant ? 'mailing.events.v' + vMailing + '.' + verLang : 'withdraw.mailing.v' + vWithdraw + '.' + verLang
  } }];
  const title = ev ? str(ev.title) : '';

  const base = { ok: false, outcome: '', error: '', reason: '', text: '', eventId: eventId, mine: [], regId: '', consentMarketing: false, profile: {}, lang: '', pdnDone: '', httpStatus: 200, upsertItems: [], mailingItems: [] };

  // §6: ID не ответил (или ответ не разобрать) — отказ, ничего не пишем.
  if (NEEDS_ID.indexOf(action) >= 0 && (!tidOk || !idOk)) {
    return Object.assign(base, { httpStatus: 503, error: 'id_unavailable', reason: 'id_unavailable', outcome: 'id_error', text: t('id.err.unavailable') });
  }

  if (action === 'delete_account') {
    // W73 (#125, ADR-0039): самоудаление аккаунта — GDPR. Удаляется только
    // свой аккаунт: telegram_id берётся из проверенного initData (DAT-1).
    // Чужой telegram_id в теле — это попытка IDOR, отказ 403 (не «тихо свой»),
    // чтобы клиент не думал, что удалил другого. Явное подтверждение обязательно.
    const target = str(inputs.targetTelegramId);
    if (target !== '' && target !== telegramId) {
      return Object.assign(base, { httpStatus: 403, error: 'forbidden', text: t('profile.delete.forbidden') });
    }
    if (!(inputs.confirm === true || str(inputs.confirm) === 'true')) {
      return Object.assign(base, { httpStatus: 400, error: 'bad_request', text: t('profile.delete.confirm_required') });
    }
    // Само удаление — ветка `delete_account`: автор, затем account-delete ID (self-delete-gate).
    return Object.assign(base, { httpStatus: 200, ok: true, outcome: 'delete_account', text: t('profile.delete.done') });
  }

  if (action === 'mine') {
    // «Мои билеты»: только регистрации вызывающего, только живые (W43, PAR-4).
    const mine = myRegs
      .filter((r) => str(r.status) === 'registered' || str(r.status) === 'checked_in')
      .map((r) => ({
        eventId: str(r.event_id),
        status: str(r.status),
        registeredAt: str(r.registered_at),
        checkedInAt: str(r.checked_in_at)
      }));
    return Object.assign(base, { httpStatus: 200, ok: true, outcome: 'mine', mine: mine });
  }

  if (action === 'profile_get') {
    // W50 / PAR-8: таб «Профиль» — поля и отметка согласия (согласие залочено).
    // W60: и текущее состояние согласия на рассылку — таб даёт его переключить.
    // W114: и выбранный язык (переключатель таба).
    // W148: всё из ID (found:false — пусто), язык — из bot_contacts.
    return Object.assign(base, {
      httpStatus: 200, ok: true, outcome: 'profile', profile: storedProfile,
      consentMarketing: mailing,
      lang: botLang,
      pdnDone: found ? t('profile.pdn_in_id') : ''
    });
  }

  if (action === 'set_lang') {
    // W114: переключатель языка таба «Профиль» — ветка `profile_saved`.
    // W148: язык живёт в bot_contacts (ADR-0060 §4), ID не нужен; профиль не требуется.
    if (lang === '') {
      return Object.assign(base, { httpStatus: 400, error: 'bad_request', text: t('reg.err.bad_request') });
    }
    return Object.assign(base, { httpStatus: 200, ok: true, outcome: 'profile_saved', lang: lang });
  }

  if (action === 'profile_save') {
    // W50 / PAR-8: правка профиля табом; валидация та же, что в шите.
    // PAR-1 (ревью W50 круг 1): без данного согласия табом не пишем.
    // W148: согласия в силе — это found:true у profile-get (ID ADR-0025).
    if (!found) {
      return Object.assign(base, { httpStatus: 400, error: 'pdn_required', text: t('reg.err.pdn_required') });
    }
    if (!validProfile(reqProfile)) {
      return Object.assign(base, { httpStatus: 400, error: 'validation', text: t('profile.err') });
    }
    // W60: таб «Профиль» — единственное место переключить согласие на
    // рассылку без новой регистрации (владелец: «один раз отказал —
    // больше не спрашивать, включит сам»).
    // W148: consent-set только при изменении (grant или withdraw, ADR-0060 §3).
    const toggled = consentMarketing !== mailing;
    if (toggled && (consentMarketing ? vMailing : vWithdraw) === '') {
      return Object.assign(base, { httpStatus: 503, error: 'id_unavailable', reason: 'bad_version', outcome: 'id_error', text: t('id.err.unavailable') });
    }
    return Object.assign(base, {
      httpStatus: 200, ok: true, outcome: 'profile_saved', profile: reqProfile,
      consentMarketing: consentMarketing,
      pdnDone: t('profile.pdn_in_id'),
      upsertItems: upsertOf(reqProfile, profileDone ? null : now),
      mailingItems: toggled ? mailingOf(consentMarketing) : []
    });
  }

  if (action === 'register') {
    // W148: согласия даются только в чате, экранами ID (ADR-0060 §2); без них
    // (found:false) каталог не регистрирует — тот же отказ pdn_required.
    if (!found) {
      return Object.assign(base, { httpStatus: 400, error: 'pdn_required', text: t('reg.err.pdn_required') });
    }
    if (eventId === '') {
      return Object.assign(base, { httpStatus: 400, error: 'bad_request', text: t('reg.err.bad_request') });
    }
    const mineRow = eventRegs.find((r) => str(r.telegram_id) === telegramId);
    const mineStatus = mineRow ? str(mineRow.status) : '';
    if (mineStatus === 'registered' || mineStatus === 'checked_in') {
      // IDM-1: повтор — та же регистрация, второго подтверждения нет.
      // Стоит раньше профильного гейта (ревью W50 круг 1): уже
      // зарегистрированный получает existing с QR, а не profile_required.
      // W131 (ADR-0053): текст зависит от формата — на онлайне QR не обещаем.
      return Object.assign(base, { httpStatus: 200, ok: true, outcome: 'existing', text: t(str(ev.format) === 'online' ? 'reg.already_online' : 'reg.already', { title: title }) });
    }
    // W50 / PAR-8: каталог регистрирует только заполненный профиль; первое
    // касание идёт чатом (онбординг), шит профиля в каталоге — срез 6.
    // Профиль из запроса (шит) тоже годится: валиден — пишем вместе с регистрацией.
    let profile = storedProfile;
    let writeProfile = false;
    if (!profileDone) {
      if (!validProfile(reqProfile)) {
        return Object.assign(base, { httpStatus: 400, error: 'profile_required', text: t('reg.err.profile_required') });
      }
      profile = reqProfile;
      writeProfile = true;
    }
    if (!ev) {
      return Object.assign(base, { httpStatus: 404, error: 'not_found', reason: 'event_not_found', text: t('common.err.event_not_found') });
    }
    const evStatus = str(ev.status);
    if (evStatus === 'cancelled') {
      return Object.assign(base, { httpStatus: 409, error: 'declined', reason: 'event_cancelled', text: t('reg.event_cancelled') });
    }
    if (evStatus === 'finished') {
      return Object.assign(base, { httpStatus: 409, error: 'declined', reason: 'event_finished', text: t('reg.event_finished') });
    }
    if (evStatus !== 'published') {
      return Object.assign(base, { httpStatus: 409, error: 'declined', reason: 'not_published', text: t('reg.not_published') });
    }
    const deadlineIso = str(ev.reg_deadline_at);
    const deadlineMs = deadlineIso ? parseIso(deadlineIso) : NaN;
    if (isFinite(deadlineMs) && Date.now() > deadlineMs) {
      return Object.assign(base, { httpStatus: 409, error: 'declined', reason: 'deadline_passed', text: t('reg.deadline_passed', { when: fmt(deadlineIso) }) });
    }
    // Лимит мест — capacity × (1 + overbook_pct/100), округление вверх; пустой overbook_pct = 40 (OWN-15).
    const capacityRaw = str(ev.capacity);
    const capacity = capacityRaw === '' ? NaN : Number(capacityRaw);
    const overbookRaw = str(ev.overbook_pct);
    const overbook = (overbookRaw === '' || !isFinite(Number(overbookRaw))) ? 40 : Number(overbookRaw);
    const registeredCount = eventRegs.filter((r) => str(r.status) === 'registered').length;
    if (isFinite(capacity)) {
      const limit = Math.ceil(capacity * (1 + overbook / 100));
      if (registeredCount >= limit) {
        return Object.assign(base, { httpStatus: 409, error: 'declined', reason: 'no_seats', text: t('reg.no_seats') });
      }
    }
    // W148: флажок рассылки в шите только даёт согласие (снятый флажок не отзывает:
    // отзыв — в табе); profile-upsert — до регистрации, сбой ID её отменяет (§6).
    const grantMailing = consentMarketing && !mailing && vMailing !== '';
    return Object.assign(base, {
      httpStatus: 200, ok: true, outcome: writeProfile ? 'registered_profile' : 'registered',
      text: t('reg.done', { title: title }),
      regId: eventId + '-' + telegramId,
      consentMarketing: mailing || grantMailing,
      profile: profile, writeProfile: writeProfile,
      upsertItems: writeProfile ? upsertOf(profile, now) : [],
      mailingItems: grantMailing ? mailingOf(true) : []
    });
  }

  if (action === 'cancel') {
    if (eventId === '') {
      return Object.assign(base, { httpStatus: 400, error: 'bad_request', text: t('reg.err.bad_request') });
    }
    const active = eventRegs.find((r) => str(r.telegram_id) === telegramId && str(r.status) === 'registered');
    if (!ev || !active) {
      return Object.assign(base, { httpStatus: 404, error: 'not_found', reason: 'not_registered', text: t('cancel.not_found') });
    }
    // PAR-5: сервер перепроверяет срок — опоздавший запрос получает отказ, а не отмену.
    const startMs = parseIso(str(ev.starts_at));
    if (isFinite(startMs) && Date.now() >= startMs) {
      return Object.assign(base, { httpStatus: 409, error: 'declined', reason: 'too_late', text: t('cancel.too_late') });
    }
    return Object.assign(base, { httpStatus: 200, ok: true, outcome: 'cancelled', text: t('cancel.done', { title: title }) });
  }

  return Object.assign(base, { httpStatus: 400, error: 'bad_request', text: t('reg.err.bad_request') });
};
```

## Почему так

- **Согласия только экранами ID в чате.** `found:false` значит «согласий нет» (ID ADR-0025); каталог не даёт
  их сам, иначе текст на экране не совпал бы с записанной версией.
- **Снятый флажок шита не отзывает рассылку.** Отзыв — отдельное действие в табе; иначе регистрация отзывала бы
  согласие побочным эффектом (инвариант 4 ID).
- **Ничего не пишется до ответа ID.** Писать в ID решает гейт после шага ([reg-api-id-gate](reg-api-id-gate.md)).
