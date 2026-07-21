// Runs the three aggregation pipelines through mingo, a pure-JS
// implementation of the MongoDB aggregation framework. This checks the
// pipeline logic without needing a MongoDB server.

const mingo = require('mingo');
require('mingo/init/system');

const assert = require('assert');

const day = 86400000;
const now = Date.now();


const movies = [
  { movieId: 1, title: 'Inception', year: 2010, genres: ['Sci-Fi', 'Thriller'],
    cast: [
      { actorId: 1000, name: 'Leonardo DiCaprio', character: 'Cobb' },
      { actorId: 1001, name: 'Cate Blanchett', character: 'Maya' },
    ],
    director: { directorId: 2000, name: 'Christopher Nolan' },
    avgRating: 5, reviewCount: 2 },

  { movieId: 2, title: 'Interstellar', year: 2014, genres: ['Sci-Fi', 'Drama'],
    cast: [{ actorId: 1000, name: 'Leonardo DiCaprio', character: 'Coop' }],
    director: { directorId: 2000, name: 'Christopher Nolan' }, // same director
    avgRating: 2, reviewCount: 1 },

  { movieId: 3, title: 'Lady Bird', year: 2017, genres: ['Drama', 'Comedy'],
    cast: [{ actorId: 1002, name: 'Saoirse Ronan', character: 'Christine' }],
    director: { directorId: 2001, name: 'Greta Gerwig' },
    avgRating: 5, reviewCount: 1 },
];

const reviews = [
  { movieId: 1, userId: 1, rating: 5, sentimentScore: 0.9, timestamp: new Date(now - 1 * day) },
  { movieId: 1, userId: 2, rating: 5, sentimentScore: 0.8, timestamp: new Date(now - 2 * day) },
  { movieId: 2, userId: 1, rating: 2, sentimentScore: -0.7, timestamp: new Date(now - 3 * day) },
  { movieId: 3, userId: 2, rating: 5, sentimentScore: 0.6, timestamp: new Date(now - 60 * day) }, // old
];

const run = (pipeline, docs, ctx) =>
  mingo.aggregate(docs, pipeline, ctx ? { collectionResolver: ctx } : undefined);

// ===============================================================
// 1. Trending — last 7 days, weighted by velocity x sentiment
// ===============================================================
const sevenDaysAgo = new Date(now - 7 * day);

const trending = run([
  { $match: { timestamp: { $gte: sevenDaysAgo } } },
  { $group: {
      _id: '$movieId',
      reviewCount:  { $sum: 1 },
      avgSentiment: { $avg: '$sentimentScore' },
      avgRating:    { $avg: '$rating' },
  }},
  { $addFields: {
      trendingScore: { $multiply: ['$reviewCount', { $add: ['$avgSentiment', 1] }] },
  }},
  { $sort: { trendingScore: -1 } },
  { $limit: 10 },
  { $lookup: { from: 'movies', localField: '_id', foreignField: 'movieId', as: 'movie' } },
  { $unwind: '$movie' },
  { $project: {
      _id: 0,
      movieId: '$_id',
      title: '$movie.title',
      reviewCount: 1,
      avgSentiment: { $round: ['$avgSentiment', 2] },
      trendingScore: { $round: ['$trendingScore', 2] },
  }},
], reviews, () => movies);

console.log('1. TRENDING (last 7 days)');
console.table(trending);

assert.strictEqual(trending.length, 2, 'the 60-day-old review must be excluded');
assert.strictEqual(trending[0].title, 'Inception', 'Inception must rank first');
assert.ok(!trending.find((t) => t.title === 'Lady Bird'), 'Lady Bird is outside the window');
// Inception: 2 reviews x (0.85 + 1) = 3.7   Interstellar: 1 x (-0.7 + 1) = 0.3
assert.strictEqual(trending[0].trendingScore, 3.7, 'Inception score = 2 * 1.85');
assert.strictEqual(trending[1].trendingScore, 0.3, 'Interstellar score = 1 * 0.3');
console.log('   -> recent+positive beats recent+negative, old excluded\n');

// ===============================================================
// 2. Genre evolution
// ===============================================================
const evolution = run([
  { $unwind: '$genres' },
  { $match: { genres: { $ne: '(no genres listed)' }, year: { $ne: null, $gte: 1950 } } },
  { $group: {
      _id: { genre: '$genres', year: '$year' },
      movieCount: { $sum: 1 },
      avgRating:  { $avg: '$avgRating' },
  }},
  { $sort: { '_id.year': 1, '_id.genre': 1 } },
  { $project: {
      _id: 0,
      genre: '$_id.genre',
      year: '$_id.year',
      movieCount: 1,
      avgRating: { $round: ['$avgRating', 2] },
  }},
], movies);

console.log('2. GENRE EVOLUTION');
console.table(evolution);

assert.strictEqual(evolution.length, 6, '3 movies x 2 genres each = 6 rows');
assert.strictEqual(evolution[0].year, 2010, 'sorted by year ascending');
console.log('   -> $unwind splits each movie into one row per genre\n');

// ===============================================================
// 3. Top actors — no $lookup, cast is embedded
// ===============================================================
const topActors = run([
  { $match: { reviewCount: { $gt: 0 } } },
  { $unwind: '$cast' },
  { $group: {
      _id: { actorId: '$cast.actorId', name: '$cast.name' },
      totalReviews: { $sum: '$reviewCount' },
      movieCount:   { $sum: 1 },
      avgRating:    { $avg: '$avgRating' },
  }},
  { $sort: { totalReviews: -1 } },
  { $limit: 10 },
  { $project: {
      _id: 0,
      actorId: '$_id.actorId',
      actorName: '$_id.name',
      totalReviews: 1,
      movieCount: 1,
      avgRating: { $round: ['$avgRating', 2] },
  }},
], movies);

console.log('3. TOP ACTORS (cast embedded -> no join)');
console.table(topActors);

assert.strictEqual(topActors[0].actorName, 'Leonardo DiCaprio', 'DiCaprio has the most reviews');
assert.strictEqual(topActors[0].totalReviews, 3, '2 from Inception + 1 from Interstellar');
assert.strictEqual(topActors[0].movieCount, 2, 'DiCaprio appears in 2 movies');
console.log('   -> DiCaprio: 2 movies, 3 reviews, counted without a join\n');

// ===============================================================
// 4. One director -> many movies  (what Frati asked to fix)
// ===============================================================
const nolanMovies = new mingo.Query({ 'director.directorId': 2000 }).find(movies).all();
console.log('4. DIRECTOR 1-TO-MANY');
console.log('   directorId 2000 (Nolan) directs:', nolanMovies.map((m) => m.title).join(', '));
assert.strictEqual(nolanMovies.length, 2, 'one director, two movies');

const byDirector = run([
  { $group: {
      _id: { directorId: '$director.directorId', name: '$director.name' },
      movieCount: { $sum: 1 },
      titles: { $push: '$title' },
  }},
  { $sort: { movieCount: -1 } },
  { $project: { _id: 0, director: '$_id.name', movieCount: 1, titles: 1 } },
], movies);
console.table(byDirector);
assert.strictEqual(byDirector[0].movieCount, 2, 'Nolan has 2 movies');
console.log('   -> the same directorId appears in many Movie documents\n');

console.log('All assertions passed.');
