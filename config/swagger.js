const swaggerJSDoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'CineStream API',
      version: '1.0.0',
      description:
        'Movie streaming platform. Document DB (MongoDB) for the catalog, ' +
        'reviews and users; Key-Value DB (Redis) for sessions, the trending ' +
        'cache, cached recommendations and watch progress.',
    },
    servers: [{ url: 'http://localhost:3000', description: 'Local' }],
    tags: [
      { name: 'Movies', description: 'CRUD for the movie catalog' },
      { name: 'Users', description: 'CRUD for users' },
      { name: 'Reviews', description: 'CRUD for reviews' },
      { name: 'Sessions & Progress (Redis)', description: 'Login, watch progress' },
      { name: 'Recommendations', description: 'Genre-based, cached in Redis' },
      { name: 'Analytics', description: 'Aggregation pipelines & statistics' },
    ],
  },
  apis: ['./routes/*.js', './config/swagger-paths.js'],
};

module.exports = swaggerJSDoc(options);
