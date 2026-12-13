import type { NextFunction, Request, Response } from 'express';
import type { AuthService } from '../services/authService';
import { registerSchema } from '../validators/authValidator';

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = registerSchema.parse(req.body);
      const user = await this.authService.register(input);

      res.status(201).json({
        success: true,
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  };
}
