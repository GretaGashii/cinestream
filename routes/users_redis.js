const express = require('express');
const router = express.Router();
const { redis, keys, TTL } = require('../config/db');
const User = require('../models/User');

// ---------------------------------------------------------------
// SESSIONS
// ---------------------------------------------------------------

// "Login": look the user up in MongoDB, then store a small session blob in
// Redis. Real auth would check a password; that is out of scope here.
router.post('/login', async (req, res) => {
  try {
    const { userId } = req.body;
    const user = await User.findOne({ userId: Number(userId) });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const session = {
      userId: user.userId,
      name: user.name,
      email: user.email,
      subscription: user.subscription,
      loginAt: new Date().toISOString(),
    };

    // SET with EX = value + expiry in one atomic call.
    await redis.set(
      keys.session(user.userId),
      JSON.stringify(session),
      'EX',
      TTL.session
    );

    res.json({ message: 'Logged in', session });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Read the current session straight from Redis — no MongoDB hit.
router.get('/:userId/session', async (req, res) => {
  try {
    const raw = await redis.get(keys.session(req.params.userId));
    if (!raw) return res.status(404).json({ error: 'No active session (expired or never logged in)' });

    const ttl = await redis.ttl(keys.session(req.params.userId));
    res.json({ session: JSON.parse(raw), expiresInSeconds: ttl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// "Logout": drop the session key.
router.post('/:userId/logout', async (req, res) => {
  try {
    await redis.del(keys.session(req.params.userId));
    res.json({ message: 'Logged out' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------
// WATCH PROGRESS
// ---------------------------------------------------------------

// Save the position in a movie. Called often during playback, so it is a
// single Redis SET — cheap. No TTL: the user may come back weeks later.
router.post('/:userId/progress/:movieId', async (req, res) => {
  try {
    const { seconds } = req.body;
    if (seconds == null || Number(seconds) < 0) {
      return res.status(400).json({ error: 'seconds (>= 0) is required' });
    }
    await redis.set(
      keys.progress(req.params.userId, req.params.movieId),
      String(Number(seconds))
    );
    res.json({
      message: 'Progress saved',
      userId: Number(req.params.userId),
      movieId: Number(req.params.movieId),
      seconds: Number(seconds),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Read the saved position when the user resumes.
router.get('/:userId/progress/:movieId', async (req, res) => {
  try {
    const val = await redis.get(keys.progress(req.params.userId, req.params.movieId));
    if (val == null) return res.json({ seconds: 0, resumed: false });
    res.json({ seconds: Number(val), resumed: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List everything this user has in progress. SCAN, not KEYS, so it does not
// block Redis on a large keyspace.
router.get('/:userId/progress', async (req, res) => {
  try {
    const pattern = keys.progress(req.params.userId, '*');
    const found = [];
    let cursor = '0';
    do {
      const [next, batch] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = next;
      for (const key of batch) {
        const seconds = Number(await redis.get(key));
        const movieId = Number(key.split(':')[2]);
        found.push({ movieId, seconds });
      }
    } while (cursor !== '0');

    res.json({ userId: Number(req.params.userId), inProgress: found });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
