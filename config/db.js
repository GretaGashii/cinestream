// config/db.js
// Two databases: MongoDB (catalog, users, reviews) and Redis (sessions,
// trending cache, watch progress).

const mongoose = require('mongoose');
const Redis = require('ioredis');

// ---------------------------------------------------------------
// MongoDB
// ---------------------------------------------------------------
async function connectMongo() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/cinestream';

  // When a replica set is used (MONGO_URI contains replicaSet=rs0), these
  // options manage the consistency trade-off the requirement asks about:
  //   readPreference primaryPreferred -> reads normally hit the primary, but
  //     fall back to a secondary if the primary is down (availability).
  //   writeConcern { w: majority } -> a write is acknowledged only after it
  //     reached a majority of the 3 nodes, so an elected new primary always
  //     has it (no lost writes). This is "eventual consistency" managed
  //     explicitly: secondaries catch up asynchronously, but a majority is
  //     always in sync.
  const isReplica = /replicaSet=/.test(uri);
  const options = isReplica
    ? { readPreference: 'primaryPreferred', writeConcern: { w: 'majority' } }
    : {};

  await mongoose.connect(uri, options);
  console.log('MongoDB connected:', uri, isReplica ? '(replica set, w=majority)' : '(single node)');
  return mongoose.connection;
}

// ---------------------------------------------------------------
// Redis
// ---------------------------------------------------------------
// Redis holds only fast, short-lived data. Everything in it can be rebuilt
// from MongoDB, so losing Redis is a speed problem, never a correctness one.
const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: Number(process.env.REDIS_PORT || 6379),
  maxRetriesPerRequest: 2,
});

redis.on('connect', () => console.log('Redis connected'));
redis.on('error', (err) => console.error('Redis error:', err.message));

// Key builders — one place so the format never drifts.
const keys = {
  session:  (userId) => `session:${userId}`,
  trending: () => 'trending:movies',
  progress: (userId, movieId) => `progress:${userId}:${movieId}`,
  recommendations: (userId) => `recs:${userId}`,
};

// TTLs in seconds.
const TTL = {
  session: 24 * 60 * 60,     // 24 hours
  trending: 60 * 60,         // 1 hour
  recommendations: 30 * 60,  // 30 minutes
  // watch progress: no TTL — a user may resume a movie weeks later.
};

async function connectRedis() {
  await redis.ping();
  console.log('Redis ping ok');
}

async function closeConnections() {
  await mongoose.connection.close();
  await redis.quit();
}

module.exports = {
  connectMongo,
  connectRedis,
  redis,
  keys,
  TTL,
  closeConnections,
};
