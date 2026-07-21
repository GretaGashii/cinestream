const assert = require('assert');

// ---- minimal in-memory Redis fake -------------------------------
function makeFakeRedis() {
  const store = new Map();     // key -> string value
  const expiry = new Map();    // key -> epoch ms when it expires

  const alive = (k) => {
    if (expiry.has(k) && Date.now() > expiry.get(k)) {
      store.delete(k); expiry.delete(k); return false;
    }
    return store.has(k);
  };

  return {
    calls: { get: 0, setWithEx: 0, setNoEx: 0, del: 0 },

    async get(k) { this.calls.get++; return alive(k) ? store.get(k) : null; },

    async set(k, v, mode, ttl) {
      if (mode === 'EX') { this.calls.setWithEx++; expiry.set(k, Date.now() + ttl * 1000); }
      else { this.calls.setNoEx++; }
      store.set(k, v);
      return 'OK';
    },

    async del(k) { this.calls.del++; const had = store.delete(k); expiry.delete(k); return had ? 1 : 0; },

    async ttl(k) {
      if (!alive(k)) return -2;
      if (!expiry.has(k)) return -1;            // no expiry (like watch progress)
      return Math.round((expiry.get(k) - Date.now()) / 1000);
    },

    async dbsize() { return store.size; },

    // force-expire helper for the test
    _expireNow(k) { expiry.set(k, Date.now() - 1); },
  };
}

const keys = {
  session:  (u) => `session:${u}`,
  trending: () => 'trending:movies',
  progress: (u, m) => `progress:${u}:${m}`,
  recommendations: (u) => `recs:${u}`,
};
const TTL = { session: 86400, trending: 3600, recommendations: 1800 };

async function main() {
  const redis = makeFakeRedis();

  // ===============================================================
  // 1. Trending read-through cache
  // ===============================================================
  let mongoRuns = 0;
  async function getTrending() {
    const cached = await redis.get(keys.trending());
    if (cached) return { source: 'redis-cache', data: JSON.parse(cached) };
    mongoRuns++;                                   // simulate the aggregation
    const data = { trending: ['MovieA', 'MovieB'] };
    await redis.set(keys.trending(), JSON.stringify(data), 'EX', TTL.trending);
    return { source: 'mongodb', data };
  }

  const first = await getTrending();
  const second = await getTrending();
  const third = await getTrending();

  console.log('1. TRENDING CACHE');
  console.log('   1st call source:', first.source);
  console.log('   2nd call source:', second.source);
  console.log('   3rd call source:', third.source);
  console.log('   MongoDB aggregations actually run:', mongoRuns);

  assert.strictEqual(first.source, 'mongodb', 'first call is a cache miss');
  assert.strictEqual(second.source, 'redis-cache', 'second call served from cache');
  assert.strictEqual(third.source, 'redis-cache', 'third call served from cache');
  assert.strictEqual(mongoRuns, 1, 'the expensive aggregation runs ONCE for 3 calls');

  // after the TTL expires -> miss again
  redis._expireNow(keys.trending());
  const afterExpiry = await getTrending();
  assert.strictEqual(afterExpiry.source, 'mongodb', 'after TTL, cache misses and recomputes');
  assert.strictEqual(mongoRuns, 2, 'aggregation runs again after expiry');
  console.log('   after TTL expiry -> recomputed. Good.\n');

  // ===============================================================
  // 2. Session: set with 24h TTL, read, logout
  // ===============================================================
  await redis.set(keys.session(1), JSON.stringify({ userId: 1, name: 'Mario' }), 'EX', TTL.session);
  const sess = JSON.parse(await redis.get(keys.session(1)));
  const sessTtl = await redis.ttl(keys.session(1));

  console.log('2. SESSION');
  console.log('   stored session:', sess);
  console.log('   ttl (seconds):', sessTtl);
  assert.strictEqual(sess.name, 'Mario', 'session round-trips');
  assert.ok(sessTtl > 86000 && sessTtl <= 86400, 'session has ~24h TTL');

  await redis.del(keys.session(1));
  assert.strictEqual(await redis.get(keys.session(1)), null, 'logout clears the session');
  console.log('   logout cleared it. Good.\n');

  // ===============================================================
  // 3. Watch progress: no TTL, survives, updates in place
  // ===============================================================
  await redis.set(keys.progress(1, 5), '1830');   // 30m30s
  assert.strictEqual(await redis.get(keys.progress(1, 5)), '1830', 'progress saved');
  assert.strictEqual(await redis.ttl(keys.progress(1, 5)), -1, 'progress has NO expiry');

  // resume later, watch more, save new position -> overwrite
  await redis.set(keys.progress(1, 5), '3600');
  assert.strictEqual(await redis.get(keys.progress(1, 5)), '3600', 'progress updates in place');

  console.log('3. WATCH PROGRESS');
  console.log('   saved 1830s, has no TTL, updated to 3600s');
  console.log('   -> user can resume weeks later (no expiry). Good.\n');

  // ===============================================================
  // 4. Recommendations cache + invalidation on watch
  // ===============================================================
  let recRuns = 0;
  async function getRecs(userId) {
    const cached = await redis.get(keys.recommendations(userId));
    if (cached) return { source: 'redis-cache', data: JSON.parse(cached) };
    recRuns++;
    const data = { recommendations: ['RecA', 'RecB'] };
    await redis.set(keys.recommendations(userId), JSON.stringify(data), 'EX', TTL.recommendations);
    return { source: 'mongodb', data };
  }

  const r1 = await getRecs(1);
  const r2 = await getRecs(1);
  assert.strictEqual(r1.source, 'mongodb', 'first recs call computes');
  assert.strictEqual(r2.source, 'redis-cache', 'second recs call cached');
  assert.strictEqual(recRuns, 1, 'recs computed once');

  // user watches something -> cache invalidated -> recompute next time
  await redis.del(keys.recommendations(1));
  const r3 = await getRecs(1);
  assert.strictEqual(r3.source, 'mongodb', 'after invalidation, recs recompute');
  assert.strictEqual(recRuns, 2, 'recs recomputed after cache cleared');

  console.log('4. RECOMMENDATIONS CACHE');
  console.log('   computed once, served from cache, invalidated on watch, recomputed');
  console.log('   -> stale recommendations avoided. Good.\n');

  console.log('All Redis cache-flow assertions passed.');
}

main().catch((e) => { console.error(e); process.exit(1); });
