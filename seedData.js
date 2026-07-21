require('dotenv').config();
const { connectMongo, connectRedis, redis, keys, closeConnections } = require('./config/db');

const Movie = require('./models/Movie');
const User = require('./models/User');
const Review = require('./models/Review');

const N_MOVIES  = 200;
const N_USERS   = 100;
const N_REVIEWS = 800;

const GENRES = ['Action', 'Drama', 'Comedy', 'Sci-Fi', 'Thriller',
  'Horror', 'Romance', 'Crime', 'Adventure', 'Animation'];

const ACTORS = [
  'Leonardo DiCaprio', 'Meryl Streep', 'Denzel Washington', 'Cate Blanchett',
  'Tom Hanks', 'Viola Davis', 'Joaquin Phoenix', 'Frances McDormand',
  'Brad Pitt', 'Tilda Swinton', 'Christian Bale', 'Emma Stone',
  'Ryan Gosling', 'Saoirse Ronan', 'Oscar Isaac', 'Lupita Nyongo',
];

// 12 directors for 200 movies, on purpose: makes one-director-many-movies
// visible in the data.
const DIRECTORS = [
  'Christopher Nolan', 'Greta Gerwig', 'Denis Villeneuve', 'Sofia Coppola',
  'Martin Scorsese', 'Kathryn Bigelow', 'Quentin Tarantino', 'Chloe Zhao',
  'David Fincher', 'Ava DuVernay', 'Bong Joon-ho', 'Jane Campion',
];

const CHARACTERS = ['Cobb', 'Jack', 'Sarah', 'The Detective', 'Maya',
  'Alex', 'Dr. Chen', 'The Stranger', 'Nina', 'Marcus'];

const TITLE_A = ['The Last', 'Silent', 'Broken', 'Crimson', 'Eternal',
  'Hidden', 'Frozen', 'Burning', 'Lost', 'Final'];
const TITLE_B = ['Horizon', 'Echo', 'Kingdom', 'Machine', 'Garden',
  'Signal', 'Harbour', 'Cathedral', 'Circuit', 'Voyage'];

const POSITIVE = [
  'Absolutely brilliant from start to finish. The pacing never lets up.',
  'One of the best films I have seen this year. Stunning cinematography.',
  'A masterpiece. The performances carry every single scene.',
  'I was hooked the whole way through. Beautiful and moving.',
];
const NEUTRAL = [
  'Decent film. Some parts work better than others.',
  'Watchable but forgettable. The middle act drags a little.',
  'Good performances, but the script is uneven.',
  'Fine for a weekend watch. Nothing special.',
];
const NEGATIVE = [
  'Disappointing. The plot makes no sense in the final act.',
  'I could not finish it. Slow and self-indulgent.',
  'A waste of a great cast. Poorly written throughout.',
  'Boring and predictable from the first ten minutes.',
];

const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

const POS_WORDS = ['brilliant', 'best', 'stunning', 'masterpiece', 'beautiful',
  'moving', 'hooked', 'great', 'excellent', 'perfect'];
const NEG_WORDS = ['disappointing', 'boring', 'predictable', 'waste', 'poorly',
  'slow', 'bad', 'awful', 'mess', 'forgettable'];

function computeSentiment(text) {
  const words = text.toLowerCase().split(/\W+/);
  let score = 0;
  for (const w of words) {
    if (POS_WORDS.includes(w)) score += 1;
    if (NEG_WORDS.includes(w)) score -= 1;
  }
  return Math.max(-1, Math.min(1, score / 3));
}

function makeMovies() {
  const movies = [];
  for (let i = 1; i <= N_MOVIES; i++) {
    const castSize = randInt(3, 6);
    const cast = [];
    const used = new Set();
    while (cast.length < castSize) {
      const idx = randInt(0, ACTORS.length - 1);
      if (used.has(idx)) continue;
      used.add(idx);
      cast.push({ actorId: 1000 + idx, name: ACTORS[idx], character: rand(CHARACTERS) });
    }
    const dIdx = randInt(0, DIRECTORS.length - 1);
    const nGenres = randInt(1, 3);
    const genres = [];
    while (genres.length < nGenres) {
      const g = rand(GENRES);
      if (!genres.includes(g)) genres.push(g);
    }
    movies.push({
      movieId: i,
      title: `${rand(TITLE_A)} ${rand(TITLE_B)}`,
      year: randInt(1970, 2024),
      genres,
      overview: 'A story about people making difficult choices under pressure.',
      budget: randInt(1, 200) * 1_000_000,
      revenue: randInt(1, 800) * 1_000_000,
      language: 'en',
      popularity: Math.round(Math.random() * 100 * 100) / 100,
      cast,
      director: { directorId: 2000 + dIdx, name: DIRECTORS[dIdx] },
      avgRating: 0,
      reviewCount: 0,
    });
  }
  return movies;
}

function makeUsers(movies) {
  const first = ['Mario', 'Greta', 'Luca', 'Sara', 'Marco', 'Elena', 'Paolo',
    'Chiara', 'Andrea', 'Giulia', 'Matteo', 'Anna'];
  const last = ['Rossi', 'Bianchi', 'Ferrari', 'Russo', 'Costa', 'Gashi',
    'Romano', 'Greco', 'Conti', 'Marino'];

  const users = [];
  for (let i = 1; i <= N_USERS; i++) {
    const nPrefs = randInt(1, 3);
    const preferences = [];
    while (preferences.length < nPrefs) {
      const g = rand(GENRES);
      if (!preferences.includes(g)) preferences.push(g);
    }

    // give each user a small watch history (bounded to 20 by the schema use)
    const nWatched = randInt(0, 15);
    const watchHistory = [];
    const usedMovies = new Set();
    for (let k = 0; k < nWatched; k++) {
      const m = movies[randInt(0, movies.length - 1)];
      if (usedMovies.has(m.movieId)) continue;
      usedMovies.add(m.movieId);
      watchHistory.push({
        movieId: m.movieId,
        title: m.title,
        watchedAt: new Date(Date.now() - randInt(0, 300) * 86400000),
        progress: randInt(0, 7200),
        completed: Math.random() < 0.7,
      });
    }

    users.push({
      userId: i,
      name: `${rand(first)} ${rand(last)}`,
      email: `user${i}@cinestream.test`,
      subscription: Math.random() < 0.3 ? 'premium' : 'free',
      preferences,
      watchHistory,
      createdAt: new Date(Date.now() - randInt(0, 700) * 86400000),
    });
  }
  return users;
}

function makeReviews(movies, users) {
  const reviews = [];
  for (let i = 0; i < N_REVIEWS; i++) {
    const movie = rand(movies);
    const user = rand(users);
    const rating = randInt(1, 5);
    let text;
    if (rating >= 4) text = rand(POSITIVE);
    else if (rating === 3) text = rand(NEUTRAL);
    else text = rand(NEGATIVE);

    // 60% inside the last 7 days so /analytics/trending has data immediately
    const daysAgo = Math.random() < 0.6 ? randInt(0, 6) : randInt(7, 200);

    reviews.push({
      movieId: movie.movieId,
      userId: user.userId,
      movieTitle: movie.title,
      userName: user.name,
      text,
      rating,
      spoilerFlag: Math.random() < 0.15,
      sentimentScore: computeSentiment(text),
      helpfulVotes: randInt(0, 60),
      timestamp: new Date(Date.now() - daysAgo * 86400000),
    });
  }
  return reviews;
}

async function seed() {
  console.log('Connecting...');
  await connectMongo();
  await connectRedis();

  console.log('Clearing MongoDB...');
  await Promise.all([Movie.deleteMany({}), User.deleteMany({}), Review.deleteMany({})]);

  console.log('Clearing Redis...');
  await redis.flushdb();

  console.log(`Inserting ${N_MOVIES} movies...`);
  const movies = makeMovies();
  await Movie.insertMany(movies);

  console.log(`Inserting ${N_USERS} users...`);
  const users = makeUsers(movies);
  await User.insertMany(users);

  console.log(`Inserting ${N_REVIEWS} reviews...`);
  const reviews = makeReviews(movies, users);
  await Review.insertMany(reviews);

  console.log('Recomputing avgRating and reviewCount...');
  const stats = await Review.aggregate([
    { $group: { _id: '$movieId', avg: { $avg: '$rating' }, n: { $sum: 1 } } },
  ]);
  const ops = stats.map((s) => ({
    updateOne: {
      filter: { movieId: s._id },
      update: { $set: { avgRating: Math.round(s.avg * 100) / 100, reviewCount: s.n } },
    },
  }));
  if (ops.length) await Movie.bulkWrite(ops);

  // Seed a couple of Redis progress keys for user 1 so the endpoint shows data.
  console.log('Seeding a few Redis watch-progress keys for user 1...');
  await redis.set(keys.progress(1, 5), '1830');   // 30m 30s into movie 5
  await redis.set(keys.progress(1, 12), '600');    // 10m into movie 12

  console.log('\n--- Done ---');
  console.log('MongoDB movies :', await Movie.countDocuments());
  console.log('MongoDB users  :', await User.countDocuments());
  console.log('MongoDB reviews:', await Review.countDocuments());
  console.log('Redis keys     :', await redis.dbsize());
  console.log('\nTry:');
  console.log('  curl localhost:3000/analytics/trending');
  console.log('  curl localhost:3000/analytics/top-actors');
  console.log('  curl -X POST localhost:3000/users/login -H "Content-Type: application/json" -d \'{"userId":1}\'');
  console.log('  curl localhost:3000/users/1/session');
  console.log('  curl localhost:3000/users/1/progress');
  console.log('  curl localhost:3000/recommendations/1');

  await closeConnections();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await closeConnections();
  process.exit(1);
});
