// routes/analytics.js
//
// The three MongoDB aggregations. The trending one is wrapped in a Redis
// read-through cache: the pipeline is expensive and the result is the same
// for every user for an hour, so it is computed once and served from Redis
// until it expires.

const express = require('express');
const router = express.Router();
const Review = require('../models/Review');
const Movie = require('../models/Movie');
const { redis, keys, TTL } = require('../config/db');

// ===============================================================
// 1. Trending movies of the last 7 days   (Redis-cached)
// ===============================================================
// Score = how many recent reviews (velocity) x how positive they were
// (sentiment). A movie with 50 angry reviews should not beat one with 40
// enthusiastic ones.
router.get('/trending', async (req, res) => {
  try {
    // cache hit -> straight from Redis, no MongoDB
    const cached = await redis.get(keys.trending());
    if (cached) {
      return res.json({ source: 'redis-cache', ...JSON.parse(cached) });
    }

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const trending = await Review.aggregate([
      { $match: { timestamp: { $gte: sevenDaysAgo } } },
      { $group: {
          _id: '$movieId',
          reviewCount:  { $sum: 1 },
          avgSentiment: { $avg: '$sentimentScore' },
          avgRating:    { $avg: '$rating' },
      }},
      // avgSentiment is -1..+1, shifted to 0..2 so a negative score does not
      // flip the sign of the whole product
      { $addFields: {
          trendingScore: { $multiply: ['$reviewCount', { $add: ['$avgSentiment', 1] }] },
      }},
      { $sort: { trendingScore: -1 } },
      { $limit: 10 },
      // only 10 docs reach the join, so it is cheap
      { $lookup: { from: 'movies', localField: '_id', foreignField: 'movieId', as: 'movie' } },
      { $unwind: '$movie' },
      { $project: {
          _id: 0,
          movieId: '$_id',
          title: '$movie.title',
          year: '$movie.year',
          genres: '$movie.genres',
          reviewCount: 1,
          avgSentiment: { $round: ['$avgSentiment', 3] },
          avgRating: { $round: ['$avgRating', 2] },
          trendingScore: { $round: ['$trendingScore', 2] },
      }},
    ]);

    const payload = { window: 'last 7 days', count: trending.length, trending };

    // write back to the cache with a 1h expiry
    await redis.set(keys.trending(), JSON.stringify(payload), 'EX', TTL.trending);

    res.json({ source: 'mongodb', ...payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 2. Genre popularity over the years

router.get('/genre-evolution', async (req, res) => {
  try {
    const evolution = await Movie.aggregate([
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
    ]);
    res.json({ count: evolution.length, evolution });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 3. Most reviewed actors  (pays off the embedded cast: no $lookup)

router.get('/top-actors', async (req, res) => {
  try {
    const topActors = await Movie.aggregate([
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
    ]);
    res.json({ count: topActors.length, topActors });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});



// 4. Global statistics  (Analytics & Statistics on the dataset)

// Requirement: "Include Analytics and Statistics on the dataset as main
// functionalities of the application."
router.get('/stats', async (req, res) => {
  try {
    const [movieAgg] = await Movie.aggregate([
      { $group: {
          _id: null,
          totalMovies: { $sum: 1 },
          avgRating: { $avg: '$avgRating' },
          totalBudget: { $sum: '$budget' },
          totalRevenue: { $sum: '$revenue' },
      }},
      { $project: { _id: 0,
          totalMovies: 1,
          avgRating: { $round: ['$avgRating', 2] },
          totalBudget: 1, totalRevenue: 1 } },
    ]);

    const [reviewAgg] = await Review.aggregate([
      { $group: {
          _id: null,
          totalReviews: { $sum: 1 },
          avgSentiment: { $avg: '$sentimentScore' },
          spoilerCount: { $sum: { $cond: ['$spoilerFlag', 1, 0] } },
      }},
      { $project: { _id: 0,
          totalReviews: 1,
          avgSentiment: { $round: ['$avgSentiment', 3] },
          spoilerCount: 1 } },
    ]);

    const genreCount = await Movie.aggregate([
      { $unwind: '$genres' },
      { $group: { _id: '$genres', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $project: { _id: 0, genre: '$_id', count: 1 } },
    ]);

    const totalUsers = await require('../models/User').countDocuments();

    res.json({
      movies: movieAgg || {},
      reviews: reviewAgg || {},
      totalUsers,
      moviesPerGenre: genreCount,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
