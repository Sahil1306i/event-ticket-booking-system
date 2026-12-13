import { z } from 'zod';

export const BCRYPT_MAX_PASSWORD_BYTES = 72;

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(100, 'Name is too long'),
    email: z.string().trim().toLowerCase().email('Invalid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .refine(
        (password) => Buffer.byteLength(password, 'utf8') <= BCRYPT_MAX_PASSWORD_BYTES,
        'Password must not exceed 72 bytes'
      ),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
