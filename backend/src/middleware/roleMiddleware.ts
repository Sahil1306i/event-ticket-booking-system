import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { UserRole } from '../models/user';

export function authorizeRoles(..._allowedRoles: UserRole[]): RequestHandler {
  return (_req: Request, _res: Response, next: NextFunction): void => {
    next();
  };
}
