import { z } from 'zod';

const nonEmptyString = (field: string) =>
  z.string().trim().min(1, `${field} is required`).max(200, `${field} is too long`);

const nonNegativeSafeInt = (field: string) =>
  z
    .number({ invalid_type_error: `${field} must be a number` })
    .int(`${field} must be an integer`)
    .min(0, `${field} must be non-negative`)
    .refine(Number.isSafeInteger, `${field} must be a safe integer`);

export const eventBodySchema = z
  .object({
    eventCode: z
      .string()
      .trim()
      .min(1, 'eventCode is required')
      .max(64, 'eventCode is too long')
      .transform((value) => value.toUpperCase()),
    name: nonEmptyString('name'),
    venue: nonEmptyString('venue'),
    category: nonEmptyString('category'),
    eventDatetime: z
      .string()
      .trim()
      .datetime({ offset: true, message: 'eventDatetime must be an ISO-8601 datetime with timezone' })
      .transform((value) => new Date(value).toISOString()),
    ticketPrice: nonNegativeSafeInt('ticketPrice'),
    availableSeats: nonNegativeSafeInt('availableSeats'),
  })
  .strict();

export type EventBodyInput = z.infer<typeof eventBodySchema>;
