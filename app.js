// app.js
require('dotenv').config();

const express = require('express');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./config/swagger');
const { connectMongo, connectRedis } = require('./config/db');

const app = express();
app.use(express.json());

// --- REST API documentation (Swagger UI at /api-docs) ---
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// --- CRUD (Document DB) ---
app.use('/movies', require('./routes/movies'));
app.use('/users', require('./routes/users'));         // CRUD
app.use('/users', require('./routes/users_redis'));   // sessions + progress (same prefix)
app.use('/reviews', require('./routes/reviews'));

// --- Redis-backed features ---
app.use('/recommendations', require('./routes/recommendations'));

// --- Analytics ---
app.use('/analytics', require('./routes/analytics'));

app.get('/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 3000;

async function start() {
  await connectMongo();
  await connectRedis();
  app.listen(PORT, () => {
    console.log(`CineStream listening on http://localhost:${PORT}`);
    console.log(`API docs at            http://localhost:${PORT}/api-docs`);
  });
}

start().catch((err) => {
  console.error('Startup failed:', err);
  process.exit(1);
});
