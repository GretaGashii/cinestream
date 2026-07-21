const express = require('express');
const router = express.Router();
const { redis, keys, TTL } = require('../config/db');
const Movie = require('../models/Movie');
const User = require('../models/User');

router.get('/:userId', async (req, res) => {
  try {
    const userId = Number(req.params.userId);

    // 1. cache hit? -> return straight from Redis
    const cached = await redis.get(keys.recommendations(userId));
    if (cached) {
      return res.json({ source: 'redis-cache', ...JSON.parse(cached) });
    }

    // 2. cache miss -> compute from MongoDB
    const user = await User.findOne({ userId });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const preferredGenres = user.preferences || [];
    const watchedIds = (user.watchHistory || []).map((h) => h.movieId);

    if (preferredGenres.length === 0) {
      return res.json({
        source: 'mongodb',
        userId,
        note: 'User has no genre preferences set.',
        recommendations: [],
      });
    }

    const recommendations = await Movie.aggregate([
      // movies in at least one preferred genre, not already watched,
      // with enough ratings to be trustworthy
      { $match: {
          genres: { $in: preferredGenres },
          movieId: { $nin: watchedIds },
          reviewCount: { $gte: 1 },
      }},

      // how many of the user's genres this movie hits — a better match
      // should rank higher than a single-genre hit
      { $addFields: {
          genreMatches: {
            $size: { $setIntersection: ['$genres', preferredGenres] },
          },
      }},

      { $sort: { genreMatches: -1, avgRating: -1, reviewCount: -1 } },
      { $limit: 10 },

      { $project: {
          _id: 0,
          movieId: 1,
          title: 1,
          year: 1,
          genres: 1,
          avgRating: 1,
          reviewCount: 1,
          genreMatches: 1,
      }},
    ]);

    const payload = {
      userId,
      basedOnGenres: preferredGenres,
      count: recommendations.length,
      recommendations,
    };

    // 3. write the result back to the cache for next time
    await redis.set(
      keys.recommendations(userId),
      JSON.stringify(payload),
      'EX',
      TTL.recommendations
    );

    res.json({ source: 'mongodb', ...payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Let the app drop a user's cached recommendations when their taste or
// history changes (e.g. after they watch something or edit preferences).
router.delete('/:userId/cache', async (req, res) => {
  try {
    await redis.del(keys.recommendations(Number(req.params.userId)));
    res.json({ message: 'Recommendation cache cleared' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
