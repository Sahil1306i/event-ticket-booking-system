import type Database from 'better-sqlite3';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import { AuthController } from './controllers/authController';
import { BookingController } from './controllers/bookingController';
import { EventController } from './controllers/eventController';
import { createAuthenticateMiddleware } from './middleware/authMiddleware';
import { errorHandler } from './middleware/errorHandler';
import { createRateLimiter } from './middleware/rateLimit';
import { authorizeRoles } from './middleware/roleMiddleware';
import { securityHeaders } from './middleware/securityHeaders';
import { BookingRepository } from './repositories/bookingRepository';
import { EventRepository } from './repositories/eventRepository';
import { UserRepository } from './repositories/userRepository';
import { createAuthRoutes } from './routes/authRoutes';
import { createBookingRoutes } from './routes/bookingRoutes';
import { createEventRoutes } from './routes/eventRoutes';
import { AuthService } from './services/authService';
import { BookingService } from './services/bookingService';
import { EventService } from './services/eventService';

export interface AuthRateLimitOptions {
  windowMs: number;
  maxRequests: number;
}

export interface AppOptions {
  db?: Database.Database;
  jwtSecret?: string;
  now?: () => Date;
  corsOrigin?: string | string[];
  authRateLimit?: AuthRateLimitOptions;
}

const DEFAULT_CORS_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const DEFAULT_AUTH_RATE_LIMIT: AuthRateLimitOptions = {
  windowMs: 15 * 60 * 1000,
  maxRequests: 60,
};

function resolveCorsOrigin(optionOrigin?: string | string[]): string | string[] {
  if (optionOrigin !== undefined) {
    return optionOrigin;
  }

  const envOrigin = process.env.CORS_ORIGIN?.trim();
  if (!envOrigin) {
    return DEFAULT_CORS_ORIGINS;
  }

  if (envOrigin === '*') {
    return '*';
  }

  const origins = envOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  return origins.length > 0 ? origins : DEFAULT_CORS_ORIGINS;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(cors({ origin: resolveCorsOrigin(options.corsOrigin) }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  if (options.db) {
    const userRepository = new UserRepository(options.db);
    const authenticate = createAuthenticateMiddleware(options.jwtSecret, (id) =>
      userRepository.findById(id)
    );
    const authorizeAdmin = authorizeRoles('ADMIN');
    const authRateLimiter = createRateLimiter(options.authRateLimit ?? DEFAULT_AUTH_RATE_LIMIT);

    const authService = new AuthService(userRepository, options.jwtSecret);
    const authController = new AuthController(authService);
    app.use('/api/auth', authRateLimiter, createAuthRoutes(authController));

    const eventRepository = new EventRepository(options.db);
    const eventService = new EventService(eventRepository, options.now, options.db);
    const eventController = new EventController(eventService);

    const bookingRepository = new BookingRepository(options.db);
    const bookingService = new BookingService(
      options.db,
      eventRepository,
      bookingRepository,
      options.now
    );
    const bookingController = new BookingController(bookingService);

    app.use(
      '/api/events',
      createEventRoutes(eventController, bookingController, authenticate, authorizeAdmin)
    );
    app.use('/api/bookings', createBookingRoutes(bookingController, authenticate));
  }

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      message: 'Route not found',
    });
  });

  app.use(errorHandler);

  return app;
}

export const app = createApp();
