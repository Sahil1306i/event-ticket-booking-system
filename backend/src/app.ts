import type Database from 'better-sqlite3';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import { AuthController } from './controllers/authController';
import { errorHandler } from './middleware/errorHandler';
import { UserRepository } from './repositories/userRepository';
import { createAuthRoutes } from './routes/authRoutes';
import { AuthService } from './services/authService';

export interface AppOptions {
  db?: Database.Database;
  jwtSecret?: string;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  if (options.db) {
    const userRepository = new UserRepository(options.db);
    const authService = new AuthService(userRepository, options.jwtSecret);
    const authController = new AuthController(authService);
    app.use('/api/auth', createAuthRoutes(authController));
  }

  app.use(errorHandler);

  return app;
}

export const app = createApp();
