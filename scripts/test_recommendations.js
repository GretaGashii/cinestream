// Verifies the genre-based recommendation aggregation using mingo. Checks: only preferred genres, excludes watched
// movies, ranks by number of matching genres then rating.

const mingo = require('mingo');
require('mingo/init/system');
const assert = require('assert');

const movies = [
  { movieId: 1, title: 'Sci-Fi Thriller A', genres: ['Sci-Fi', 'Thriller'], avgRating: 4.8, reviewCount: 50 },
  { movieId: 2, title: 'Pure Sci-Fi B',     genres: ['Sci-Fi'],             avgRating: 4.9, reviewCount: 40 },
  { movieId: 3, title: 'Comedy C',          genres: ['Comedy'],             avgRating: 4.7, reviewCount: 30 },
  { movieId: 4, title: 'Sci-Fi Thriller D', genres: ['Sci-Fi', 'Thriller'], avgRating: 4.5, reviewCount: 20 },
  { movieId: 5, title: 'Already Watched',   genres: ['Sci-Fi', 'Thriller'], avgRating: 5.0, reviewCount: 99 },
  { movieId: 6, title: 'No Reviews Yet',    genres: ['Sci-Fi'],             avgRating: 0,   reviewCount: 0 },
];

// user likes Sci-Fi + Thriller, already watched movie 5
const preferredGenres = ['Sci-Fi', 'Thriller'];
const watchedIds = [5];

const recs = mingo.aggregate(movies, [
  { $match: {
      genres: { $in: preferredGenres },
      movieId: { $nin: watchedIds },
      reviewCount: { $gte: 1 },
  }},
  { $addFields: {
      genreMatches: { $size: { $setIntersection: ['$genres', preferredGenres] } },
  }},
  { $sort: { genreMatches: -1, avgRating: -1, reviewCount: -1 } },
  { $limit: 10 },
  { $project: { _id: 0, movieId: 1, title: 1, avgRating: 1, genreMatches: 1 } },
]);

console.log('GENRE RECOMMENDATIONS for a Sci-Fi + Thriller fan');
console.log('(already watched movie 5, movie 6 has no reviews)\n');
console.table(recs);

// movie 5 excluded (watched)
assert.ok(!recs.find((r) => r.movieId === 5), 'watched movie must be excluded');
// movie 6 excluded (no reviews)
assert.ok(!recs.find((r) => r.movieId === 6), 'movie with 0 reviews must be excluded');
// movie 3 excluded (Comedy, not a preferred genre)
assert.ok(!recs.find((r) => r.movieId === 3), 'non-matching genre must be excluded');

// two-genre matches (1, 4) must rank above one-genre matches (2)
const idxA = recs.findIndex((r) => r.movieId === 1);
const idxD = recs.findIndex((r) => r.movieId === 4);
const idxB = recs.findIndex((r) => r.movieId === 2);
assert.ok(idxA < idxB, 'movie 1 (2 genres) ranks above movie 2 (1 genre)');
assert.ok(idxD < idxB, 'movie 4 (2 genres) ranks above movie 2 (1 genre)');
// within the same genreMatches, higher rating first: 1 (4.8) before 4 (4.5)
assert.ok(idxA < idxD, 'within 2-genre matches, higher rating (movie 1) ranks first');

assert.strictEqual(recs[0].movieId, 1, 'top pick is the 2-genre, highest-rated, unwatched movie');
console.log('\n-> excludes watched + no-review + wrong-genre; ranks by genre overlap then rating');
console.log('All recommendation assertions passed.');
