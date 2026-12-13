import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../models/errors';

interface JsonSyntaxError extends SyntaxError {
  status?: number;
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    res.status(400).json({
      success: false,
      message: firstIssue?.message ?? 'Invalid request payload',
    });
    return;
  }

  const payloadError = error as { status?: number; type?: string };
  if (payloadError.status === 413 || payloadError.type === 'entity.too.large') {
    res.status(413).json({
      success: false,
      message: 'Request payload is too large',
    });
    return;
  }

  if (error instanceof SyntaxError && (error as JsonSyntaxError).status === 400) {
    res.status(400).json({
      success: false,
      message: 'Invalid JSON payload',
    });
    return;
  }

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
    return;
  }

  res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
}
