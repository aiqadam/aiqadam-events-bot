# Эталон: id-consent-card

**Инвариант:** текст согласия из AI Qadam ID показывается в Telegram как есть, без своих правок: та же
версия текста, что уходит в `consent-set` (`text_version`). Разметка ID (подмножество Markdown)
переводится в MarkdownV2; всё остальное экранируется как данные. Ссылками становятся только
`{terms_url}` и `{privacy_url}` ([ADR-0060](../../docs/adr/0060-id-switch-flows-to-id-api.md) §2).

**Встраивают:** `reg-consent-pdn` — экраны «Мне 18 лет», базового согласия ID, согласия модуля
`events`; `reg-consent-mkt` и `reg-api` — экран согласия на рассылку (список уточняется при сборке).

## Что делает

**Входы:**

- `text` — значение ключа `i18n` из ID (`age.text`, `base.text`, `module.events.text`,
  `mailing.events.text`), через `{{$t['…']}}`;
- `legal_url` — переменная проекта `id_legal_url` (страница юридических текстов ID, без параметров);
- `lang` — язык прогона (`ru` | `uz` | `en`);
- `banner` — текст пометки черновика (`id.qa_banner`) или пусто: на QA тексты — черновики ID
  (исключение владельца от 2026-11-19, ADR-0060 §2).

**Выход:** `{ text }` — строка MarkdownV2, `format: "MarkdownV2"` в шаге отправки.

Разметка ID, которую понимает конвертер (ровно та, что есть в текстах согласий):

- `**жирный**` внутри строки → `*жирный*`;
- `[текст]({terms_url})`, `[текст]({privacy_url})` → ссылка на `legal_url?doc=terms|privacy&lang=<lang>`;
  любая другая `[…](…)` — текст, не ссылка;
- строка, начинающаяся с `- `, → `• ` и остаток;
- пустые строки и переносы сохраняются.

Ошибки (шаг падает, человек сообщения не получает — дефект настройки, а не данных):
`no_text` — пустой текст; `bad_lang` — язык не из трёх; `bad_legal_url` — не `https://` или с `?`/`#`,
если текст содержит ссылку на условия или политику.

## Код

```js
// id-consent-card (ADR-0060 §2): ID consent markdown → Telegram MarkdownV2. No personal data in or out.
export const code = async (inputs) => {
  const esc = (v) => String(v === undefined || v === null ? '' : v)
    .replace(/\\/g, '\\\\')
    .replace(/([_*\[\]()~`>#+\-=|{}.!])/g, '\\$1');
  const escUrl = (u) => u.replace(/\\/g, '\\\\').replace(/\)/g, '\\)');
  const text = inputs.text;
  if (typeof text !== 'string' || text.trim() === '') throw new Error('no_text');
  const lang = inputs.lang;
  if (!['ru', 'uz', 'en'].includes(lang)) throw new Error('bad_lang');
  const LINK = /\[([^\]\n]+)\]\(\{(terms_url|privacy_url)\}\)/g;
  let legal = null;
  if (/\]\(\{(terms_url|privacy_url)\}\)/.test(text)) {
    const u = inputs.legal_url;
    if (typeof u !== 'string' || !/^https:\/\/[^\s?#]+$/.test(u)) throw new Error('bad_legal_url');
    legal = u;
  }
  const inline = (s) => {
    let out = '';
    let last = 0;
    const parts = [];
    s.replace(LINK, (m, label, which, at) => { parts.push({ at, m, label, which }); return m; });
    for (const p of parts) {
      out += bold(s.slice(last, p.at));
      const doc = p.which === 'terms_url' ? 'terms' : 'privacy';
      out += '[' + esc(p.label) + '](' + escUrl(legal + '?doc=' + doc + '&lang=' + lang) + ')';
      last = p.at + p.m.length;
    }
    return out + bold(s.slice(last));
  };
  const bold = (s) => s.split('**').map((seg, i, all) =>
    i % 2 === 1 && i < all.length - 1 ? '*' + esc(seg) + '*' : (i % 2 === 1 ? esc('**' + seg) : esc(seg))).join('');
  const lines = text.split('\n').map((line) =>
    line.startsWith('- ') ? '• ' + inline(line.slice(2)) : inline(line));
  const banner = typeof inputs.banner === 'string' && inputs.banner.trim() !== ''
    ? '_' + esc(inputs.banner.trim()) + '_\n\n' : '';
  return { text: banner + lines.join('\n') };
};
```

## Почему так

- **Экранирование — эталон [markdown-v2](markdown-v2.md)**, побайтово. Текст согласия — данные:
  `[ОПЕРАТОР: …]`, точки, дефисы и скобки остаются текстом.
- **Ссылки только на два адреса.** Как на странице ID (`md.js`): из текстов согласий ссылками
  становятся только условия и политика. Чужой адрес в тексте не превратится в ссылку, даже если
  текст поменяют.
- **`**` без пары** остаётся текстом (`\*\*`), а не ломает сообщение: Telegram отвечает `400` на
  незакрытую разметку, и касание теряется молча.
- **Пометка черновика — курсивом над текстом**, отдельным абзацем. Её текст — ключ `id.qa_banner`
  (копия `qa.banner` ID); на prod пометки нет: экраны там показываются только после юриста
  (ADR-0060 §2, «Prod»).
