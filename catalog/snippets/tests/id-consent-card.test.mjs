import { readFileSync } from 'node:fs';
import { load, suite } from './_load.mjs';
const { code } = await load('id-consent-card');
const t = suite();
const URL_ = 'https://id-qa.example.org/legal.html';
const i18n = (lang) => JSON.parse(readFileSync(new URL(`../../../i18n/${lang}.json`, import.meta.url), 'utf8'));

// Every MarkdownV2 special char in the output is escaped, except the markup we emit ourselves.
const SPECIAL = /[_*\[\]()~`>#+\-=|{}.!\\]/;
function wellFormed(s) {
  let r = s.replace(/\\[\s\S]/g, 'x');                                   // escaped chars
  r = r.replace(/\[([^\]]*)\]\((?:[^)\\]|\\.)*\)/g, '$1');               // links we emit
  r = r.replace(/\*([^*]*)\*/g, '$1');                                   // bold pairs
  r = r.replace(/^_([^_]*)_\n\n/, '$1\n\n');                             // banner
  return !SPECIAL.test(r);
}

let r = await code({ text: 'Привет. **Жирный** текст (скобки) - дефис!', lang: 'ru' });
t.ok(r.text === 'Привет\\. *Жирный* текст \\(скобки\\) \\- дефис\\!', 'bold kept, specials escaped');
r = await code({ text: '**Срок:** до отзыва.', lang: 'ru' });
t.ok(r.text === '*Срок:* до отзыва\\.', 'bold label with colon');
r = await code({ text: 'a **b** c **d**', lang: 'en' });
t.ok(r.text === 'a *b* c *d*', 'two bold pairs');
r = await code({ text: 'a **b c', lang: 'en' });
t.ok(r.text === 'a \\*\\*b c' && wellFormed(r.text), 'unclosed ** stays text');
r = await code({ text: '- one;\n- two.', lang: 'ru' });
t.ok(r.text === '• one;\n• two\\.', 'list items become bullets');
r = await code({ text: '-no space\n- ', lang: 'ru' });
t.ok(r.text === '\\-no space\n• ', 'only "- " starts a list item');
r = await code({ text: 'Я даю [ОПЕРАТОР: наименование, ИНН/ПИНФЛ, адрес] согласие.', lang: 'ru' });
t.ok(r.text === 'Я даю \\[ОПЕРАТОР: наименование, ИНН/ПИНФЛ, адрес\\] согласие\\.', 'placeholder brackets are text');
r = await code({ text: 'См. [Условия]({terms_url}) и [Политику]({privacy_url}).', lang: 'uz', legal_url: URL_ });
t.ok(r.text === 'См\\. [Условия](https://id-qa.example.org/legal.html?doc=terms&lang=uz) и [Политику](https://id-qa.example.org/legal.html?doc=privacy&lang=uz)\\.', 'terms and privacy become links with lang');
r = await code({ text: 'Go [here](https://evil.example) now', lang: 'en' });
t.ok(r.text === 'Go \\[here\\]\\(https://evil\\.example\\) now' && wellFormed(r.text), 'foreign link stays text');
r = await code({ text: 'x [a]({other_url}) y', lang: 'en', legal_url: URL_ });
t.ok(!r.text.includes('](h') && wellFormed(r.text), 'unknown placeholder link stays text');
r = await code({ text: '[A]({terms_url}) **B**', lang: 'en', legal_url: 'https://h.example/a(b)\\c' });
t.ok(r.text.startsWith('[A](https://h.example/a(b\\)\\\\c?doc=terms&lang=en)') && r.text.endsWith(' *B*'), 'url: ) and \\ escaped');
r = await code({ text: 'Текст.', lang: 'ru', banner: 'ЧЕРНОВИК · тест (QA).' });
t.ok(r.text === '_ЧЕРНОВИК · тест \\(QA\\)\\._\n\nТекст\\.', 'banner in italics above');
r = await code({ text: 'Текст', lang: 'ru', banner: '   ' });
t.ok(r.text === 'Текст', 'blank banner → none');
r = await code({ text: 'a_b *c* `d` ~e~ >f #g +h =i |j {k} \\l', lang: 'en' });
t.ok(wellFormed(r.text) && !/(^|[^\\])\*c/.test(r.text), 'every special char escaped; single * is text');
r = await code({ text: 'Мне исполнилось 18 лет.', lang: 'ru', legal_url: 'http://bad' });
t.ok(r.text === 'Мне исполнилось 18 лет\\.', 'legal_url not checked when the text has no legal link');

// The real ID texts copied into the bot (i18n/*.json): all render well-formed, links only to legal_url.
for (const lang of ['ru', 'uz', 'en']) {
  const d = i18n(lang);
  for (const k of ['age.text', 'base.text', 'module.events.text', 'mailing.events.text']) {
    if (typeof d[k] !== 'string') { t.ok(false, `${lang} ${k} missing in bot i18n`); continue; }
    r = await code({ text: d[k], lang, legal_url: URL_, banner: d['id.qa_banner'] });
    t.ok(wellFormed(r.text), `${lang} ${k} well-formed`);
    t.ok(r.text.length <= 4096, `${lang} ${k} fits one message`);
    const links = [...r.text.matchAll(/\]\(([^)]*)\)/g)].map((m) => m[1]);
    t.ok(links.every((u) => u.startsWith(URL_ + '?doc=') && u.endsWith('&lang=' + lang)), `${lang} ${k} links only to legal_url`);
    if (k === 'base.text') t.ok(links.length === 2, `${lang} base.text has terms and privacy links`);
  }
}

await t.throws(() => code({ text: '', lang: 'ru' }), /^no_text$/, 'empty text');
await t.throws(() => code({ text: '  \n ', lang: 'ru' }), /^no_text$/, 'blank text');
await t.throws(() => code({ lang: 'ru' }), /^no_text$/, 'missing text');
await t.throws(() => code({ text: 'x', lang: 'de' }), /^bad_lang$/, 'unknown lang');
await t.throws(() => code({ text: 'x', lang: "{{step_27['output'].lang}}" }), /^bad_lang$/, 'unresolved template lang');
await t.throws(() => code({ text: '[T]({terms_url})', lang: 'ru' }), /^bad_legal_url$/, 'legal link without url');
await t.throws(() => code({ text: '[T]({terms_url})', lang: 'ru', legal_url: 'http://h.example/l' }), /^bad_legal_url$/, 'http url');
await t.throws(() => code({ text: '[T]({privacy_url})', lang: 'ru', legal_url: 'https://h.example/l?x=1' }), /^bad_legal_url$/, 'url with query');
await t.throws(() => code({ text: '[T]({terms_url})', lang: 'ru', legal_url: 'javascript:alert(1)' }), /^bad_legal_url$/, 'javascript url');
t.done('id-consent-card');
