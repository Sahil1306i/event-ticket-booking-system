import type Database from 'better-sqlite3';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import { AuthController } from './controllers/authController';
import { BookingController } from './controllers/bookingController';
import { EventController } from './controllers/eventController';
import { createAuthenticateMiddleware } from './middleware/authMiddleware';
import { errorHandler } from './middleware/errorHandler';
import { authorizeRoles } from './middleware/roleMiddleware';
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

export function createApp(options: AppOptions = {}): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  if (options.db) {
    const authenticate = createAuthenticateMiddleware(options.jwtSecret);
    const authorizeAdmin = authorizeRoles('ADMIN');

    const userRepository = new UserRepository(options.db);
    const authService = new AuthService(userRepository, options.jwtSecret);
    const authController = new AuthController(authService);
    app.use('/api/auth', createAuthRoutes(authController));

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

  app.use(errorHandler);

  return app;
}

export const app = createApp();
