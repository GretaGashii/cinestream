const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Review = require('../models/Review');
const { redis, keys } = require('../config/db');

// CREATE ---------------------------------------------------------
router.post('/', async (req, res) => {
  try {
    let { userId } = req.body;
    if (userId == null) {
      const last = await User.findOne().sort({ userId: -1 }).select('userId');
      userId = last ? last.userId + 1 : 1;
    }
    const user = await User.create({ ...req.body, userId });
    res.status(201).json(user);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// READ (list) ----------------------------------------------------
router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Number(req.query.limit) || 20);

    const [users, total] = await Promise.all([
      User.find().skip((page - 1) * limit).limit(limit),
      User.countDocuments(),
    ]);

    res.json({ page, limit, total, count: users.length, users });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// READ (one) -----------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    const user = await User.findOne({ userId: Number(req.params.id) });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// UPDATE ---------------------------------------------------------
// Editing preferences invalidates the cached recommendations for the user.
router.put('/:id', async (req, res) => {
  try {
    const { userId, _id, watchHistory, ...updates } = req.body;

    const user = await User.findOneAndUpdate(
      { userId: Number(req.params.id) },
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (updates.preferences) {
      await redis.del(keys.recommendations(user.userId));
    }

    res.json(user);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE ---------------------------------------------------------
router.delete('/:id', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const user = await User.findOneAndDelete({ userId });
    if (!user) return res.status(404).json({ error: 'User not found' });

    // remove the user's reviews and any Redis keys they own
    await Review.deleteMany({ userId });
    await redis.del(keys.session(userId));
    await redis.del(keys.recommendations(userId));

    res.json({ message: 'User and related data deleted', userId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ADD a movie to the user's watch history (bounded to 20 via $slice).
// This is the write that keeps the embedded array from growing forever.
router.post('/:id/watch', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const { movieId, title, progress, completed } = req.body;

    const entry = {
      movieId: Number(movieId),
      title,
      watchedAt: new Date(),
      progress: Number(progress) || 0,
      completed: Boolean(completed),
    };

    const user = await User.findOneAndUpdate(
      { userId },
      { $push: { watchHistory: { $each: [entry], $slice: -20 } } },
      { new: true }
    );
    if (!user) return res.status(404).json({ error: 'User not found' });

    // watching something changes what we would recommend
    await redis.del(keys.recommendations(userId));

    res.json({ message: 'Added to watch history', watchHistory: user.watchHistory });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
