import { z } from 'zod';

// A calendar date like 2026-12-09. The regex checks the shape, the refine rejects 2026-02-31.
export const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, 'Not a valid date');

export const idParam = z.coerce.number().int().positive();

export const loginBody = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const courtFields = {
  name: z.string().trim().min(1).max(80),
  sport: z.string().trim().toLowerCase().min(1).max(40),
  hourlyPriceCents: z.number().int().min(0).max(1_000_000),
  opensHour: z.number().int().min(0).max(23),
  closesHour: z.number().int().min(1).max(24),
  isActive: z.boolean(),
};

export const createCourtBody = z
  .object({ ...courtFields, isActive: courtFields.isActive.default(true) })
  .refine((c) => c.closesHour > c.opensHour, {
    message: 'Closing hour must be after opening hour',
    path: ['closesHour'],
  });

// Partial update. Opening/closing order is checked after merging with the stored court.
export const updateCourtBody = z
  .object(courtFields)
  .partial()
  .refine((c) => Object.keys(c).length > 0, 'Nothing to update');

export const createBookingBody = z.object({
  courtId: z.number().int().positive(),
  date: dateString,
  startHour: z.number().int().min(0).max(23),
  hours: z.union([z.literal(1), z.literal(2)]),
});

export const dateQuery = z.object({ date: dateString });

export type CreateCourtInput = z.infer<typeof createCourtBody>;
export type UpdateCourtInput = z.infer<typeof updateCourtBody>;
export type CreateBookingInput = z.infer<typeof createBookingBody>;
