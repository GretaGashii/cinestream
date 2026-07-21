const BASE = process.env.BASE || 'http://localhost:3000';
let pass = 0, fail = 0;

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  return { status: res.status, data };
}

function check(name, cond) {
  if (cond) { pass++; console.log('  PASS ', name); }
  else { fail++; console.log('  FAIL ', name); }
}

async function main() {
  console.log('CRUD end-to-end test against', BASE, '\n');

  // health
  const health = await call('GET', '/health');
  check('server is up', health.status === 200);
  if (health.status !== 200) {
    console.log('\nServer not reachable. Start it with `npm start` first.');
    process.exit(1);
  }

  // ---------------- MOVIES ----------------
  console.log('\nMOVIES');
  const created = await call('POST', '/movies', {
    title: 'Test Movie ZZZ', year: 2024, genres: ['Sci-Fi', 'Thriller'],
    cast: [{ actorId: 9999, name: 'Test Actor', character: 'Hero' }],
    director: { directorId: 8888, name: 'Test Director' },
  });
  check('create movie -> 201', created.status === 201);
  const newId = created.data && created.data.movieId;
  check('created movie has a movieId', typeof newId === 'number');

  const read = await call('GET', `/movies/${newId}`);
  check('read the new movie -> 200', read.status === 200);
  check('read returns the right title', read.data.movie.title === 'Test Movie ZZZ');

  const updated = await call('PUT', `/movies/${newId}`, { title: 'Test Movie UPDATED' });
  check('update movie -> 200', updated.status === 200);
  check('update changed the title', updated.data.title === 'Test Movie UPDATED');

  const list = await call('GET', '/movies?limit=5');
  check('list movies -> 200', list.status === 200);
  check('list is paginated (<=5)', list.data.movies.length <= 5);

  // ---------------- USERS ----------------
  console.log('\nUSERS');
  const uCreated = await call('POST', '/users', {
    name: 'Test User ZZZ', email: `test_${Date.now()}@zzz.com`,
    subscription: 'premium', preferences: ['Sci-Fi', 'Thriller'],
  });
  check('create user -> 201', uCreated.status === 201);
  const uid = uCreated.data && uCreated.data.userId;
  check('created user has a userId', typeof uid === 'number');

  const uPut = await call('PUT', `/users/${uid}`, { preferences: ['Drama'] });
  check('update user preferences -> 200', uPut.status === 200);

  // ---------------- REVIEWS ----------------
  console.log('\nREVIEWS');
  const rCreated = await call('POST', '/reviews', {
    movieId: newId, userId: uid,
    text: 'A brilliant and stunning masterpiece.', rating: 5, spoilerFlag: false,
  });
  check('create review -> 201', rCreated.status === 201);
  check('sentiment computed positive', rCreated.data.sentimentScore > 0);
  const reviewId = rCreated.data && rCreated.data._id;

  // creating the review should have bumped the movie's reviewCount
  const readAfter = await call('GET', `/movies/${newId}`);
  check('movie reviewCount became 1', readAfter.data.movie.reviewCount === 1);
  check('movie avgRating became 5', readAfter.data.movie.avgRating === 5);

  const rPut = await call('PUT', `/reviews/${reviewId}`, { rating: 3 });
  check('update review rating -> 200', rPut.status === 200);
  const readAfter2 = await call('GET', `/movies/${newId}`);
  check('movie avgRating recomputed to 3', readAfter2.data.movie.avgRating === 3);

  // ---------------- REDIS: session ----------------
  console.log('\nREDIS — session & progress');
  const login = await call('POST', '/users/login', { userId: uid });
  check('login -> 200', login.status === 200);
  const sess = await call('GET', `/users/${uid}/session`);
  check('session readable from Redis', sess.status === 200 && sess.data.session.userId === uid);
  check('session has a TTL', sess.data.expiresInSeconds > 0);

  const prog = await call('POST', `/users/${uid}/progress/${newId}`, { seconds: 900 });
  check('save watch progress -> 200', prog.status === 200);
  const progRead = await call('GET', `/users/${uid}/progress/${newId}`);
  check('progress read back = 900', progRead.data.seconds === 900);

  // ---------------- Recommendations cache ----------------
  console.log('\nRECOMMENDATIONS — cache behaviour');
  await call('DELETE', `/recommendations/${uid}/cache`);
  const rec1 = await call('GET', `/recommendations/${uid}`);
  check('first recs call from mongodb', rec1.data.source === 'mongodb');
  const rec2 = await call('GET', `/recommendations/${uid}`);
  check('second recs call from redis-cache', rec2.data.source === 'redis-cache');

  // ---------------- Trending cache ----------------
  console.log('\nANALYTICS — trending cache');
  const t1 = await call('GET', '/analytics/trending');
  const t2 = await call('GET', '/analytics/trending');
  check('trending second call is cached', t2.data.source === 'redis-cache');

  const stats = await call('GET', '/analytics/stats');
  check('stats endpoint -> 200', stats.status === 200);
  check('stats has totalUsers', typeof stats.data.totalUsers === 'number');

  // ---------------- DELETE (cleanup) ----------------
  console.log('\nDELETE — cleanup');
  const rDel = await call('DELETE', `/reviews/${reviewId}`);
  check('delete review -> 200', rDel.status === 200);
  const mDel = await call('DELETE', `/movies/${newId}`);
  check('delete movie -> 200', mDel.status === 200);
  const uDel = await call('DELETE', `/users/${uid}`);
  check('delete user -> 200', uDel.status === 200);
  const gone = await call('GET', `/movies/${newId}`);
  check('deleted movie now 404', gone.status === 404);

  console.log(`\n----------------------------------------`);
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log(`----------------------------------------`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
