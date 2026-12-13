import { z } from 'zod';
import type { UserRole } from './user';

export const JWT_ALGORITHM = 'HS256' as const;
export const JWT_EXPIRES_IN = '24h';
export const BCRYPT_SALT_ROUNDS = 12;

export interface AuthenticatedUser {
  id: number;
  role: UserRole;
}

export const jwtClaimsSchema = z.object({
  userId: z.number().int().positive(),
  role: z.enum(['USER', 'ADMIN']),
});

export type JwtClaims = z.infer<typeof jwtClaimsSchema>;

export function resolveJwtSecret(explicitSecret?: string): string {
  const secret = explicitSecret ?? process.env.JWT_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new Error('JWT_SECRET environment variable is required');
  }
  return secret;
}
