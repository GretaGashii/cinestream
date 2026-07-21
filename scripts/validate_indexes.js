require('dotenv').config();
const mongoose = require('mongoose');
const { connectMongo, closeConnections } = require('../config/db');
const Movie = require('../models/Movie');
const Review = require('../models/Review');
const User = require('../models/User');

function summarize(explain) {
  const exec = explain.executionStats;
  const stage = exec.executionStages;
  // walk down to find whether a COLLSCAN or IXSCAN was used
  function findStage(s) {
    if (!s) return '';
    if (s.stage === 'COLLSCAN') return 'COLLSCAN (full scan)';
    if (s.stage === 'IXSCAN') return 'IXSCAN (index used)';
    if (s.inputStage) return findStage(s.inputStage);
    if (s.inputStages) return s.inputStages.map(findStage).join(', ');
    return s.stage;
  }
  return {
    plan: findStage(stage),
    docsExamined: exec.totalDocsExamined,
    keysExamined: exec.totalKeysExamined,
    nReturned: exec.nReturned,
    timeMs: exec.executionTimeMillis,
  };
}

async function measure(model, query, sort) {
  let q = model.find(query);
  if (sort) q = q.sort(sort);
  const explain = await q.explain('executionStats');
  return summarize(explain);
}

async function dropIfExists(coll, indexName) {
  try {
    await coll.dropIndex(indexName);
  } catch (e) {
    // index may not exist yet — fine
  }
}

function printRow(label, before, after) {
  console.log(`\n${label}`);
  console.log('             without index        with index');
  console.log(`  plan       ${before.plan.padEnd(22)} ${after.plan}`);
  console.log(`  docs exam. ${String(before.docsExamined).padEnd(22)} ${after.docsExamined}`);
  console.log(`  keys exam. ${String(before.keysExamined).padEnd(22)} ${after.keysExamined}`);
  console.log(`  returned   ${String(before.nReturned).padEnd(22)} ${after.nReturned}`);
  console.log(`  time (ms)  ${String(before.timeMs).padEnd(22)} ${after.timeMs}`);
}

async function main() {
  await connectMongo();
  console.log('Validating MongoDB indexes experimentally\n');
  console.log('Collections:',
    'movies=', await Movie.countDocuments(),
    'users=', await User.countDocuments(),
    'reviews=', await Review.countDocuments());

  const movies = mongoose.connection.collection('movies');
  const reviews = mongoose.connection.collection('reviews');
  const users = mongoose.connection.collection('users');

  // ===============================================================
  // INDEX 1 — Review.timestamp  (used by the trending query)
  // ===============================================================
  // Justification: the trending aggregation filters reviews from the last
  // 7 days. Without an index on timestamp this filter scans every review.
  {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const query = { timestamp: { $gte: sevenDaysAgo } };

    await dropIfExists(reviews, 'timestamp_-1');
    const before = await measure(Review, query, { timestamp: -1 });

    await reviews.createIndex({ timestamp: -1 });
    const after = await measure(Review, query, { timestamp: -1 });

    printRow('INDEX 1  Review.timestamp  (trending: reviews in last 7 days)', before, after);
  }

  // ===============================================================
  // INDEX 2 — Movie.genres  (used by recommendations + genre queries)
  // ===============================================================
  // Justification: recommendations match movies whose genres are in the
  // user's preferences. Without an index this scans every movie.
  {
    const query = { genres: 'Sci-Fi' };

    await dropIfExists(movies, 'genres_1');
    const before = await measure(Movie, query);

    await movies.createIndex({ genres: 1 });
    const after = await measure(Movie, query);

    printRow('INDEX 2  Movie.genres  (recommendations by favourite genre)', before, after);
  }

  // ===============================================================
  // INDEX 3 — Movie.director.directorId  ("all movies by a director")
  // ===============================================================
  // Justification: showing a director's filmography filters by directorId
  // inside the embedded director sub-document.
  {
    const query = { 'director.directorId': 2000 };

    await dropIfExists(movies, 'director.directorId_1');
    const before = await measure(Movie, query);

    await movies.createIndex({ 'director.directorId': 1 });
    const after = await measure(Movie, query);

    printRow('INDEX 3  Movie.director.directorId  (a director\'s movies)', before, after);
  }

  // ===============================================================
  // INDEX 4 — Review.movieId  (load the reviews of a movie)
  // ===============================================================
  // Justification: the movie detail page loads the reviews for one movie.
  {
    const query = { movieId: 1 };

    await dropIfExists(reviews, 'movieId_1');
    await dropIfExists(reviews, 'movieId_1_timestamp_-1');
    const before = await measure(Review, query, { timestamp: -1 });

    await reviews.createIndex({ movieId: 1, timestamp: -1 });
    const after = await measure(Review, query, { timestamp: -1 });

    printRow('INDEX 4  Review.movieId+timestamp  (reviews of one movie)', before, after);
  }

  console.log('\n\nConclusion:');
  console.log('  Without an index the plan is COLLSCAN and docsExamined equals the whole');
  console.log('  collection. With the index the plan is IXSCAN and docsExamined drops to');
  console.log('  roughly the number of matching documents. This justifies each index.');
  console.log('\n  (On a 200-doc seed the times are tiny; the docsExamined column is the');
  console.log('  meaningful evidence. On the full dataset the time difference is large.)');

  await closeConnections();
}

main().catch(async (err) => {
  console.error('Validation failed:', err);
  await closeConnections();
  process.exit(1);
});
