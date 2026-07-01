const path = require('path');
const express = require('express');
const cors = require('cors');
const compression = require('compression');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const mangaRoutes = require('./routes/manga.routes');
const cacheHelper = require('./utils/cache-helper');

const app = express();
const PORT = process.env.PORT || 4000;

// Security HTTP headers
app.use(helmet({
  contentSecurityPolicy: false // Disable CSP if it blocks static frontend assets loading
}));

// Enable CORS
app.use(cors());

// Compression for response bodies
app.use(compression());

// Rate limiting (100 requests per minute per IP)
const limiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 100, // limit each IP to 100 requests per windowMs
  message: {
    status: 'error',
    message: 'Demasiadas peticiones desde esta IP. Por favor, intente de nuevo en un minuto.'
  },
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api', limiter);

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static front-end
app.use(express.static(path.join(__dirname, '../public')));

// Serve API routes
app.use('/api/manga', mangaRoutes);

// Fallback 404 Route
app.use((req, res, next) => {
  res.status(404).json({
    status: 'fail',
    message: `Route ${req.originalUrl} not found`
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const status = err.status || 'error';
  
  res.status(statusCode).json({
    status: status,
    message: err.message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
  });
});

// Start Server
const server = app.listen(PORT, () => {
  console.log(`[${new Date().toISOString()}] Server running on http://localhost:${PORT}`);
});

// Graceful Shutdown to ensure in-memory cache is flushed to disk
const gracefulShutdown = (signal) => {
  console.log(`\n[Server] Recibido ${signal}. Cerrando servidor...`);
  
  server.close(() => {
    console.log('[Server] Servidor HTTP cerrado.');
    
    // Force immediate sync save of manga cache
    cacheHelper.forceSave();
    
    console.log('[Server] Apagado completo.');
    process.exit(0);
  });
  
  // Force kill after 5 seconds if connection close hangs
  setTimeout(() => {
    console.error('[Server] Apagado forzado por tiempo de espera excedido.');
    cacheHelper.forceSave();
    process.exit(1);
  }, 5000);
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));