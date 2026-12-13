import type Database from 'better-sqlite3';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import { AuthController } from './controllers/authController';
import { EventController } from './controllers/eventController';
import { createAuthenticateMiddleware } from './middleware/authMiddleware';
import { errorHandler } from './middleware/errorHandler';
import { authorizeRoles } from './middleware/roleMiddleware';
import { EventRepository } from './repositories/eventRepository';
import { UserRepository } from './repositories/userRepository';
import { createAuthRoutes } from './routes/authRoutes';
import { createEventRoutes } from './routes/eventRoutes';
import { AuthService } from './services/authService';
import { EventService } from './services/eventService';

export interface AppOptions {
  db?: Database.Database;
  jwtSecret?: string;
  now?: () => Date;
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
    const eventService = new EventService(eventRepository, options.now);
    const eventController = new EventController(eventService);
    app.use('/api/events', createEventRoutes(eventController, authenticate, authorizeAdmin));
  }

  app.use(errorHandler);

  return app;
}

export const app = createApp();
