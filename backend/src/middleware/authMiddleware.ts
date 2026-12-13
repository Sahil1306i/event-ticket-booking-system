import type { NextFunction, Request, RequestHandler, Response } from 'express';

export function createAuthenticateMiddleware(_jwtSecret?: string): RequestHandler {
  return (_req: Request, _res: Response, next: NextFunction): void => {
    next();
  };
}

export const authenticate: RequestHandler = createAuthenticateMiddleware();
