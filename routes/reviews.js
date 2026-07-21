const express = require('express');
const router = express.Router();
const Review = require('../models/Review');
const Movie = require('../models/Movie');
const User = require('../models/User');
const { redis, keys } = require('../config/db');

// Sentiment scorer (same lexicon as the seed) — keeps sentimentScore
// consistent whether a review comes from the seed or from the API.
const POS = ['brilliant', 'best', 'stunning', 'masterpiece', 'beautiful',
  'moving', 'hooked', 'great', 'excellent', 'perfect', 'love', 'amazing'];
const NEG = ['disappointing', 'boring', 'predictable', 'waste', 'poorly',
  'slow', 'bad', 'awful', 'mess', 'forgettable', 'terrible', 'hate'];

function sentiment(text) {
  const words = String(text).toLowerCase().split(/\W+/);
  let s = 0;
  for (const w of words) {
    if (POS.includes(w)) s += 1;
    if (NEG.includes(w)) s -= 1;
  }
  return Math.max(-1, Math.min(1, s / 3));
}

// Recompute avgRating + reviewCount for one movie from its reviews.
async function recomputeMovieStats(movieId) {
  const [stat] = await Review.aggregate([
    { $match: { movieId } },
    { $group: { _id: '$movieId', avg: { $avg: '$rating' }, n: { $sum: 1 } } },
  ]);
  await Movie.updateOne(
    { movieId },
    { $set: {
        avgRating: stat ? Math.round(stat.avg * 100) / 100 : 0,
        reviewCount: stat ? stat.n : 0,
    }}
  );
}

// CREATE ---------------------------------------------------------
router.post('/', async (req, res) => {
  try {
    const { movieId, userId, text, rating, spoilerFlag } = req.body;

    // denormalize movieTitle + userName at write time
    const [movie, user] = await Promise.all([
      Movie.findOne({ movieId: Number(movieId) }).select('title'),
      User.findOne({ userId: Number(userId) }).select('name'),
    ]);
    if (!movie) return res.status(404).json({ error: 'Movie not found' });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const review = await Review.create({
      movieId: Number(movieId),
      userId: Number(userId),
      movieTitle: movie.title,
      userName: user.name,
      text,
      rating: Number(rating),
      spoilerFlag: Boolean(spoilerFlag),
      sentimentScore: sentiment(text),
      timestamp: new Date(),
    });

    await recomputeMovieStats(Number(movieId));
    await redis.del(keys.trending()); // trending may have changed

    res.status(201).json(review);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// READ (list) — by movie or by user, newest first, paginated ------
router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Number(req.query.limit) || 20);
    const filter = {};
    if (req.query.movieId) filter.movieId = Number(req.query.movieId);
    if (req.query.userId) filter.userId = Number(req.query.userId);

    const [reviews, total] = await Promise.all([
      Review.find(filter).sort({ timestamp: -1 }).skip((page - 1) * limit).limit(limit),
      Review.countDocuments(filter),
    ]);

    res.json({ page, limit, total, count: reviews.length, reviews });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// READ (one) -----------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) return res.status(404).json({ error: 'Review not found' });
    res.json(review);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// UPDATE — editing rating/text recomputes stats and sentiment -----
router.put('/:id', async (req, res) => {
  try {
    const { text, rating, spoilerFlag } = req.body;
    const update = {};
    if (text != null) { update.text = text; update.sentimentScore = sentiment(text); }
    if (rating != null) update.rating = Number(rating);
    if (spoilerFlag != null) update.spoilerFlag = Boolean(spoilerFlag);

    const review = await Review.findByIdAndUpdate(
      req.params.id, { $set: update }, { new: true, runValidators: true }
    );
    if (!review) return res.status(404).json({ error: 'Review not found' });

    await recomputeMovieStats(review.movieId);
    await redis.del(keys.trending());

    res.json(review);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE — also used by the admin to remove a reported review -----
router.delete('/:id', async (req, res) => {
  try {
    const review = await Review.findByIdAndDelete(req.params.id);
    if (!review) return res.status(404).json({ error: 'Review not found' });

    await recomputeMovieStats(review.movieId);
    await redis.del(keys.trending());

    res.json({ message: 'Review deleted', id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Vote a review helpful (small extra write endpoint).
router.post('/:id/helpful', async (req, res) => {
  try {
    const review = await Review.findByIdAndUpdate(
      req.params.id, { $inc: { helpfulVotes: 1 } }, { new: true }
    );
    if (!review) return res.status(404).json({ error: 'Review not found' });
    res.json({ id: review._id, helpfulVotes: review.helpfulVotes });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
