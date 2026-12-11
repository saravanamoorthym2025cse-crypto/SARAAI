import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => `${issue.path.join('.') || 'field'}: ${issue.message}`);
    res.status(400).json({ error: 'Validation failed', details });
    return;
  }

  if (err instanceof Error) {
    console.error('[API Error]', err.message);
    res.status(500).json({ error: err.message || 'Internal server error' });
    return;
  }

  res.status(500).json({ error: 'Unexpected internal server error' });
}
