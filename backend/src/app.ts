import type Database from 'better-sqlite3';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';

export interface AppOptions {
  db?: Database.Database;
  jwtSecret?: string;
}

export function createApp(_options: AppOptions = {}): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  return app;
}

export const app = createApp();
