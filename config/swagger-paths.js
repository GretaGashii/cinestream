// config/swagger-paths.js
// JSDoc @openapi blocks for every endpoint. Kept in one file so the route
// files stay readable. swagger-jsdoc reads the comments below.

/**
 * @openapi
 * /movies:
 *   get:
 *     tags: [Movies]
 *     summary: List movies (search + pagination)
 *     parameters:
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *         description: Full-text search on the title
 *       - in: query
 *         name: genre
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200: { description: A page of movies }
 *   post:
 *     tags: [Movies]
 *     summary: Create a movie
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title: { type: string, example: "Inception" }
 *               year: { type: integer, example: 2010 }
 *               genres: { type: array, items: { type: string }, example: ["Sci-Fi","Thriller"] }
 *               cast:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     actorId: { type: integer }
 *                     name: { type: string }
 *                     character: { type: string }
 *               director:
 *                 type: object
 *                 properties:
 *                   directorId: { type: integer }
 *                   name: { type: string }
 *     responses:
 *       201: { description: Created }
 *
 * /movies/{id}:
 *   get:
 *     tags: [Movies]
 *     summary: Get one movie with its latest reviews
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200: { description: The movie and its reviews }
 *       404: { description: Not found }
 *   put:
 *     tags: [Movies]
 *     summary: Update a movie
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title: { type: string }
 *               genres: { type: array, items: { type: string } }
 *     responses:
 *       200: { description: Updated }
 *       404: { description: Not found }
 *   delete:
 *     tags: [Movies]
 *     summary: Delete a movie (and its reviews)
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     responses:
 *       200: { description: Deleted }
 *       404: { description: Not found }
 */

/**
 * @openapi
 * /users:
 *   get:
 *     tags: [Users]
 *     summary: List users
 *     responses:
 *       200: { description: A page of users }
 *   post:
 *     tags: [Users]
 *     summary: Create a user
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string, example: "Mario Rossi" }
 *               email: { type: string, example: "mario@test.com" }
 *               subscription: { type: string, enum: [free, premium] }
 *               preferences: { type: array, items: { type: string }, example: ["Sci-Fi","Drama"] }
 *     responses:
 *       201: { description: Created }
 *
 * /users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Get one user
 *     parameters: [{ in: path, name: id, required: true, schema: { type: integer } }]
 *     responses: { 200: { description: The user }, 404: { description: Not found } }
 *   put:
 *     tags: [Users]
 *     summary: Update a user (editing preferences clears the recs cache)
 *     parameters: [{ in: path, name: id, required: true, schema: { type: integer } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               preferences: { type: array, items: { type: string } }
 *     responses: { 200: { description: Updated }, 404: { description: Not found } }
 *   delete:
 *     tags: [Users]
 *     summary: Delete a user (and their reviews + Redis keys)
 *     parameters: [{ in: path, name: id, required: true, schema: { type: integer } }]
 *     responses: { 200: { description: Deleted }, 404: { description: Not found } }
 *
 * /users/{id}/watch:
 *   post:
 *     tags: [Users]
 *     summary: Add a movie to the watch history (bounded to 20)
 *     parameters: [{ in: path, name: id, required: true, schema: { type: integer } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               movieId: { type: integer }
 *               title: { type: string }
 *               progress: { type: integer }
 *               completed: { type: boolean }
 *     responses: { 200: { description: Updated history } }
 */

/**
 * @openapi
 * /users/login:
 *   post:
 *     tags: [Sessions & Progress (Redis)]
 *     summary: Log in — creates a Redis session (TTL 24h)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties: { userId: { type: integer, example: 1 } }
 *     responses: { 200: { description: Session created }, 404: { description: User not found } }
 *
 * /users/{userId}/session:
 *   get:
 *     tags: [Sessions & Progress (Redis)]
 *     summary: Read the active session from Redis
 *     parameters: [{ in: path, name: userId, required: true, schema: { type: integer } }]
 *     responses: { 200: { description: The session + TTL }, 404: { description: No active session } }
 *
 * /users/{userId}/logout:
 *   post:
 *     tags: [Sessions & Progress (Redis)]
 *     summary: Log out — deletes the session key
 *     parameters: [{ in: path, name: userId, required: true, schema: { type: integer } }]
 *     responses: { 200: { description: Logged out } }
 *
 * /users/{userId}/progress/{movieId}:
 *   post:
 *     tags: [Sessions & Progress (Redis)]
 *     summary: Save the watch position (seconds). No TTL.
 *     parameters:
 *       - { in: path, name: userId, required: true, schema: { type: integer } }
 *       - { in: path, name: movieId, required: true, schema: { type: integer } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { seconds: { type: integer, example: 900 } } }
 *     responses: { 200: { description: Saved } }
 *   get:
 *     tags: [Sessions & Progress (Redis)]
 *     summary: Read the saved watch position
 *     parameters:
 *       - { in: path, name: userId, required: true, schema: { type: integer } }
 *       - { in: path, name: movieId, required: true, schema: { type: integer } }
 *     responses: { 200: { description: The position } }
 *
 * /users/{userId}/progress:
 *   get:
 *     tags: [Sessions & Progress (Redis)]
 *     summary: List everything this user has in progress
 *     parameters: [{ in: path, name: userId, required: true, schema: { type: integer } }]
 *     responses: { 200: { description: In-progress movies } }
 */

/**
 * @openapi
 * /reviews:
 *   get:
 *     tags: [Reviews]
 *     summary: List reviews (filter by movieId or userId)
 *     parameters:
 *       - { in: query, name: movieId, schema: { type: integer } }
 *       - { in: query, name: userId, schema: { type: integer } }
 *     responses: { 200: { description: A page of reviews } }
 *   post:
 *     tags: [Reviews]
 *     summary: Create a review (recomputes movie stats, clears trending cache)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               movieId: { type: integer, example: 1 }
 *               userId: { type: integer, example: 1 }
 *               text: { type: string, example: "A brilliant, stunning masterpiece." }
 *               rating: { type: integer, example: 5 }
 *               spoilerFlag: { type: boolean, example: false }
 *     responses: { 201: { description: Created } }
 *
 * /reviews/{id}:
 *   get:
 *     tags: [Reviews]
 *     summary: Get one review
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses: { 200: { description: The review }, 404: { description: Not found } }
 *   put:
 *     tags: [Reviews]
 *     summary: Update a review (recomputes stats + sentiment)
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object, properties: { rating: { type: integer }, text: { type: string } } }
 *     responses: { 200: { description: Updated } }
 *   delete:
 *     tags: [Reviews]
 *     summary: Delete a review (admin moderation)
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses: { 200: { description: Deleted } }
 *
 * /reviews/{id}/helpful:
 *   post:
 *     tags: [Reviews]
 *     summary: Mark a review helpful (+1)
 *     parameters: [{ in: path, name: id, required: true, schema: { type: string } }]
 *     responses: { 200: { description: New helpful count } }
 */

/**
 * @openapi
 * /recommendations/{userId}:
 *   get:
 *     tags: [Recommendations]
 *     summary: Genre-based recommendations (MongoDB, cached in Redis 30m)
 *     parameters: [{ in: path, name: userId, required: true, schema: { type: integer } }]
 *     responses:
 *       200:
 *         description: Recommendations. `source` is "mongodb" (fresh) or "redis-cache".
 *
 * /recommendations/{userId}/cache:
 *   delete:
 *     tags: [Recommendations]
 *     summary: Clear a user's cached recommendations
 *     parameters: [{ in: path, name: userId, required: true, schema: { type: integer } }]
 *     responses: { 200: { description: Cleared } }
 */

/**
 * @openapi
 * /analytics/trending:
 *   get:
 *     tags: [Analytics]
 *     summary: Trending movies of the last 7 days (cached in Redis 1h)
 *     responses:
 *       200:
 *         description: Trending list. `source` is "mongodb" or "redis-cache".
 *
 * /analytics/genre-evolution:
 *   get:
 *     tags: [Analytics]
 *     summary: Genre popularity over the years
 *     responses: { 200: { description: Movie count + avg rating per genre per year } }
 *
 * /analytics/top-actors:
 *   get:
 *     tags: [Analytics]
 *     summary: Most reviewed actors (uses the embedded cast, no join)
 *     responses: { 200: { description: Top actors by total reviews } }
 *
 * /analytics/stats:
 *   get:
 *     tags: [Analytics]
 *     summary: Global platform statistics
 *     responses: { 200: { description: Totals and averages across the dataset } }
 */

module.exports = {};
