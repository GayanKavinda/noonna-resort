import { z } from "zod";
import {
  CONTACT_FIELD_LIMITS,
  CONTACT_METHOD_OPTIONS,
  HONEYPOT_FIELD,
  SUBJECT_OPTIONS,
} from "./contact";

const trimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max);

export const contactInquiryBaseSchema = z
  .object({
    fullName: trimmed(CONTACT_FIELD_LIMITS.fullName).min(
      2,
      "Please enter your full name (at least 2 characters)"
    ),
    email: trimmed(CONTACT_FIELD_LIMITS.email)
      .min(1, "Email address is required")
      .email("Please enter a valid email address"),
    subject: z.enum(SUBJECT_OPTIONS, { message: "Please select a subject" }),
    preferredContact: z.enum(CONTACT_METHOD_OPTIONS, {
      message: "Please select a preferred contact method",
    }),
    message: trimmed(CONTACT_FIELD_LIMITS.message).min(
      10,
      "Please enter a message (at least 10 characters)"
    ),
    [HONEYPOT_FIELD]: trimmed(CONTACT_FIELD_LIMITS.honeypot),
  })
  .strict();

export const contactInquiryServerSchema = contactInquiryBaseSchema.extend({
  email: trimmed(CONTACT_FIELD_LIMITS.email)
    .min(1)
    .email()
    .transform((v) => v.toLowerCase()),
});

export type ContactInquiryInput = z.infer<typeof contactInquiryBaseSchema>;
export type ContactInquiryServerInput = z.infer<typeof contactInquiryServerSchema>;
