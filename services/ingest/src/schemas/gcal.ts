import { z } from "zod";

const AttendeeSchema = z.object({
  email: z.string().email(),
  displayName: z.string().nullish(),
  responseStatus: z.string().optional(),
  self: z.boolean().optional(),
});

const DateTimeSchema = z.object({
  dateTime: z.string().optional(),
  date: z.string().optional(),
});

export const GCalEventSchema = z.object({
  id: z.string(),
  summary: z.string().nullish(),
  description: z.string().nullish(),
  htmlLink: z.string().optional(),
  status: z.string().optional(),
  start: DateTimeSchema,
  end: DateTimeSchema.optional(),
  attendees: z.array(AttendeeSchema).optional(),
});

export type GCalEvent = z.infer<typeof GCalEventSchema>;
export type GCalAttendee = z.infer<typeof AttendeeSchema>;
