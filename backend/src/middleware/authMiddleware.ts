import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { JWT_ALGORITHM, jwtClaimsSchema, resolveJwtSecret } from '../models/auth';
import { UnauthorizedError } from '../models/errors';

function extractBearerToken(authorizationHeader: string | undefined): string {
  if (!authorizationHeader) {
    throw new UnauthorizedError('Authentication token is required');
  }

  const parts = authorizationHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    throw new UnauthorizedError('Invalid authorization header format');
  }

  return parts[1];
}

export type UserLookupFn = (
  userId: number
) => { id: number; role: 'USER' | 'ADMIN' } | null | undefined;

export function createAuthenticateMiddleware(
  jwtSecret?: string,
  findUserById?: UserLookupFn
): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const token = extractBearerToken(req.headers.authorization);
      const secret = resolveJwtSecret(jwtSecret);

      let decoded: string | jwt.JwtPayload;
      try {
        decoded = jwt.verify(token, secret, { algorithms: [JWT_ALGORITHM] });
      } catch {
        throw new UnauthorizedError('Invalid or expired authentication token');
      }

      const claimsResult = jwtClaimsSchema.safeParse(decoded);
      if (!claimsResult.success) {
        throw new UnauthorizedError('Invalid authentication token claims');
      }

      if (findUserById) {
        const persistedUser = findUserById(claimsResult.data.userId);
        if (!persistedUser) {
          throw new UnauthorizedError('Invalid or expired authentication token');
        }

        req.user = {
          id: persistedUser.id,
          role: persistedUser.role,
        };
      } else {
        req.user = {
          id: claimsResult.data.userId,
          role: claimsResult.data.role,
        };
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

export const authenticate: RequestHandler = createAuthenticateMiddleware();
