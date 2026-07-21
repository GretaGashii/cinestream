// models/Review.js
//
// Linking decision:
//   Review is its OWN collection, not embedded in Movie.
//   Reason: reviews are written very often and a popular movie can have
//   thousands. Embedding them would make the Movie document grow without
//   a limit and every movie page read would drag all of them along.
//
//   But it denormalizes movieTitle and userName, so rendering a feed of
//   reviews needs no join back to Movie or User.

const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  movieId: { type: Number, required: true },
  userId:  { type: Number, required: true },

  // Denormalized — copied at write time so the feed needs no $lookup.
  movieTitle: { type: String, required: true },
  userName:   { type: String, required: true },

  text:   { type: String, required: true },              // long-form review
  rating: { type: Number, required: true, min: 1, max: 5 },

  spoilerFlag:    { type: Boolean, default: false },
  sentimentScore: { type: Number, default: 0 },  // -1 negative .. +1 positive
  helpfulVotes:   { type: Number, default: 0 },

  timestamp: { type: Date, default: Date.now },
});

reviewSchema.index({ movieId: 1 });
reviewSchema.index({ userId: 1 });
reviewSchema.index({ timestamp: -1 });          // trending: last 7 days
reviewSchema.index({ movieId: 1, timestamp: -1 });

module.exports = mongoose.model('Review', reviewSchema);
