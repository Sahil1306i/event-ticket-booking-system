import type { NextFunction, Request, RequestHandler, Response } from 'express';

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory fixed-window rate limiter intended for authentication endpoints.
 * Limitation: stores counters per process in memory (suitable for a single-instance server).
 */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const entries = new Map<string, RateLimitEntry>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = entries.get(clientKey);

    if (!existing || existing.resetAt <= now) {
      entries.set(clientKey, {
        count: 1,
        resetAt: now + options.windowMs,
      });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        success: false,
        message: 'Too many authentication attempts. Please try again later.',
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
