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

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_WITH_TZ = z.string().datetime({ offset: true });

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parseSearchDate(raw: string, boundary: 'start' | 'end'): string | null {
  const trimmed = raw.trim();
  const dateOnlyMatch = DATE_ONLY_REGEX.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return null;
    }
    return boundary === 'start'
      ? `${trimmed}T00:00:00.000Z`
      : `${trimmed}T23:59:59.999Z`;
  }

  const parsedIso = ISO_DATETIME_WITH_TZ.safeParse(trimmed);
  if (!parsedIso.success) {
    return null;
  }

  return new Date(parsedIso.data).toISOString();
}

const optionalSearchText = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

const optionalPriceQueryParam = (field: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value === '') {
        return undefined;
      }
      if (!/^\d+$/.test(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${field} must be a non-negative integer`,
        });
        return z.NEVER;
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${field} must be a safe integer`,
        });
        return z.NEVER;
      }
      return parsed;
    });

const optionalDateQueryParam = (field: string, boundary: 'start' | 'end') =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value === '') {
        return undefined;
      }
      const parsed = parseSearchDate(value, boundary);
      if (!parsed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${field} must be a valid YYYY-MM-DD date or ISO-8601 datetime with timezone`,
        });
        return z.NEVER;
      }
      return parsed;
    });

export const eventSearchQuerySchema = z
  .object({
    name: optionalSearchText,
    venue: optionalSearchText,
    category: optionalSearchText,
    startDate: optionalDateQueryParam('startDate', 'start'),
    endDate: optionalDateQueryParam('endDate', 'end'),
    minPrice: optionalPriceQueryParam('minPrice'),
    maxPrice: optionalPriceQueryParam('maxPrice'),
  })
  .superRefine((data, ctx) => {
    if (data.startDate && data.endDate && data.startDate > data.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'startDate cannot be after endDate',
      });
    }
    if (
      data.minPrice !== undefined &&
      data.maxPrice !== undefined &&
      data.minPrice > data.maxPrice
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'minPrice cannot exceed maxPrice',
      });
    }
  });

export type EventSearchQueryInput = z.infer<typeof eventSearchQuerySchema>;

export const eventIdParamSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d*$/, 'Invalid event ID')
  .transform(Number)
  .refine(Number.isSafeInteger, 'Invalid event ID');

export const addSeatsSchema = z
  .object({
    seats: z
      .number({ invalid_type_error: 'seats must be a number' })
      .int('seats must be an integer')
      .positive('seats must be greater than 0')
      .refine(Number.isSafeInteger, 'seats must be a safe integer'),
  })
  .strict();

export type AddSeatsInput = z.infer<typeof addSeatsSchema>;
