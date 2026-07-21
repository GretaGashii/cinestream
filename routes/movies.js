// routes/movies.js
//
// CRUD for the Movie collection (Document DB).
//
// C - POST   /movies
// R - GET    /movies           (list, with search + pagination)
//     GET    /movies/:id       (one movie, with its reviews)
// U - PUT    /movies/:id
// D - DELETE /movies/:id

const express = require('express');
const router = express.Router();
const Movie = require('../models/Movie');
const Review = require('../models/Review');
const { redis, keys } = require('../config/db');

// CREATE ---------------------------------------------------------
router.post('/', async (req, res) => {
  try {
    // movieId is assigned as max+1 if the caller does not provide one
    let { movieId } = req.body;
    if (movieId == null) {
      const last = await Movie.findOne().sort({ movieId: -1 }).select('movieId');
      movieId = last ? last.movieId + 1 : 1;
    }
    const movie = await Movie.create({ ...req.body, movieId });
    res.status(201).json(movie);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// READ (list) ----------------------------------------------------
// Supports ?search=, ?genre=, ?page=, ?limit=
router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Number(req.query.limit) || 20);
    const filter = {};

    if (req.query.search) {
      // uses the text index on title
      filter.$text = { $search: req.query.search };
    }
    if (req.query.genre) {
      filter.genres = req.query.genre;
    }

    const [movies, total] = await Promise.all([
      Movie.find(filter).skip((page - 1) * limit).limit(limit),
      Movie.countDocuments(filter),
    ]);

    res.json({ page, limit, total, count: movies.length, movies });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// READ (one) -----------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    const movie = await Movie.findOne({ movieId: Number(req.params.id) });
    if (!movie) return res.status(404).json({ error: 'Movie not found' });

    // include the latest reviews for the movie detail page
    const reviews = await Review.find({ movieId: movie.movieId })
      .sort({ timestamp: -1 })
      .limit(10);

    res.json({ movie, reviews });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// UPDATE ---------------------------------------------------------
router.put('/:id', async (req, res) => {
  try {
    // movieId and derived fields must not be overwritten by the client
    const { movieId, avgRating, reviewCount, _id, ...updates } = req.body;

    const movie = await Movie.findOneAndUpdate(
      { movieId: Number(req.params.id) },
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!movie) return res.status(404).json({ error: 'Movie not found' });
    res.json(movie);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE ---------------------------------------------------------
router.delete('/:id', async (req, res) => {
  try {
    const movieId = Number(req.params.id);
    const movie = await Movie.findOneAndDelete({ movieId });
    if (!movie) return res.status(404).json({ error: 'Movie not found' });

    // clean up the reviews that belonged to the deleted movie
    await Review.deleteMany({ movieId });
    // and drop the trending cache, which may reference it
    await redis.del(keys.trending());

    res.json({ message: 'Movie and its reviews deleted', movieId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
