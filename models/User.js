// models/User.js
//
// Embedding decision:
//   watchHistory -> embedded, but BOUNDED to the last 20 entries.
//                   The profile page shows the recent activity, so
//                   embedding keeps it to a single read. The array cannot
//                   grow without a limit because $slice drops the oldest
//                   entry on every push. The full history lives in Neo4j
//                   as (User)-[:WATCHED]->(Movie).

const mongoose = require('mongoose');

const watchHistorySchema = new mongoose.Schema({
  movieId:   { type: Number, required: true },
  title:     { type: String },      // denormalized, avoids a join on the profile
  watchedAt: { type: Date, default: Date.now },
  progress:  { type: Number, default: 0 },  // seconds watched
  completed: { type: Boolean, default: false },
}, { _id: false });

const userSchema = new mongoose.Schema({
  userId: { type: Number, required: true, unique: true },
  name:   { type: String, required: true },
  email:  { type: String, required: true, unique: true },

  subscription: { type: String, enum: ['free', 'premium'], default: 'free' },
  preferences:  [{ type: String }],  // favourite genres

  watchHistory: [watchHistorySchema], // embedded, max 20

  createdAt: { type: Date, default: Date.now },
});

// Note: userId and email already get an index from `unique: true` above,
// so they are not repeated here.

module.exports = mongoose.model('User', userSchema);
