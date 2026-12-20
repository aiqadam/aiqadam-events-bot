import { load, suite } from './_load.mjs';
const { code } = await load('idr-key');
const t = suite();
const A = '9000000000000971';

let r = await code({ telegram_id: A, now: '2026-12-20T15:00:00.000Z' });
t.ok(r.key === 'idr:' + A && r.ttl === 9 * 3600, 'key and TTL until UTC midnight');
r = await code({ telegram_id: A, now: '2026-12-20T00:00:00.000Z' });
t.ok(r.ttl === 86400, 'at midnight → full day');
r = await code({ telegram_id: A, now: '2026-12-20T23:59:30.000Z' });
t.ok(r.ttl === 60, '30 s before midnight → 60 s floor');
r = await code({ telegram_id: A, now: '2026-12-20T23:58:59.500Z' });
t.ok(r.ttl === 61, 'part of a second rounds up');
r = await code({ telegram_id: A, now: '2026-12-31T20:00:00.000Z' });
t.ok(r.ttl === 4 * 3600, 'year end rolls over');
r = await code({ telegram_id: A, now: '2026-12-20T19:00:00.000+05:00' });
t.ok(r.ttl === 10 * 3600, 'offset time is read as an instant');
r = await code({ telegram_id: 9000000000000971, now: '2026-12-20T15:00:00.000Z' });
t.ok(r.key === 'idr:' + A, 'numeric id → string');
const before = Date.now();
r = await code({ telegram_id: A, now: 'not a date' });
t.ok(r.key === 'idr:' + A && r.ttl >= 60 && r.ttl <= 86400, 'bad now → current time');
r = await code({ telegram_id: A });
t.ok(r.ttl >= 60 && r.ttl <= 86400 && Date.now() - before < 5000, 'missing now → current time');
for (const bad of ['', '0123', '12345678901234567', 'abc', "{{step_1['output'].tgId}}", null, undefined, 1.5, 2 ** 60]) {
  r = await code({ telegram_id: bad, now: '2026-12-20T15:00:00.000Z' });
  t.ok(r.key === '' && r.ttl === 60, `bad id ${String(bad)} → empty key`);
}
t.done('idr-key');
