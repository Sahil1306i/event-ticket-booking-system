import { z } from 'zod';

export const bookEventSchema = z
  .object({
    tickets: z
      .number({ invalid_type_error: 'tickets must be a number' })
      .int('tickets must be an integer')
      .positive('tickets must be greater than 0')
      .refine(Number.isSafeInteger, 'tickets must be a safe integer'),
  })
  .strict();

export type BookEventInput = z.infer<typeof bookEventSchema>;

export const bookingIdParamSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d*$/, 'Invalid booking ID')
  .transform(Number)
  .refine(Number.isSafeInteger, 'Invalid booking ID');
