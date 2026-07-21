// models/Movie.js
//
// Embedding decision:
//   cast[]   -> embedded. The movie page is read very often and the cast
//               almost never changes. Embedding avoids a $lookup.
//   director -> embedded. Same reason. One director directs many movies,
//               so the same directorId appears in many Movie documents.
//               That duplication is the denormalization trade-off: we pay
//               it on the rare write to save a join on every read.

const mongoose = require('mongoose');

// Embedded sub-document: one entry per actor in this movie.
// The character is what makes the entry specific to this movie —
// DiCaprio is "Cobb" in Inception and "Jack" in Titanic.
const castMemberSchema = new mongoose.Schema({
  actorId:   { type: Number, required: true },  // from TMDB
  name:      { type: String, required: true },
  character: { type: String },
}, { _id: false });

// Embedded sub-document: the director of this movie.
const directorSchema = new mongoose.Schema({
  directorId: { type: Number, required: true }, // from TMDB
  name:       { type: String, required: true },
}, { _id: false });

const movieSchema = new mongoose.Schema({
  movieId:    { type: Number, required: true, unique: true }, // from MovieLens
  title:      { type: String, required: true },
  year:       { type: Number },
  genres:     [{ type: String }],
  overview:   { type: String },
  budget:     { type: Number },
  revenue:    { type: Number },
  language:   { type: String },
  popularity: { type: Number },

  cast:     [castMemberSchema],   // embedded
  director: directorSchema,       // embedded

  // Derived fields, recomputed when a review is written.
  // Stored so the catalog list does not have to aggregate on every request.
  avgRating:   { type: Number, default: 0 },
  reviewCount: { type: Number, default: 0 },
});

movieSchema.index({ title: 'text' });
movieSchema.index({ genres: 1 });
movieSchema.index({ year: 1 });
movieSchema.index({ 'director.directorId': 1 }); // "all movies by this director"

module.exports = mongoose.model('Movie', movieSchema);
