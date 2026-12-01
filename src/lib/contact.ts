export const SUBJECT_OPTIONS = [
  "Entire Resort Reservation",
  "Group or Family Private Resort Stay",
  "Airport Transfer & Arrival",
  "Experiences & Surf Advice",
  "Other Inquiry",
] as const;

export const CONTACT_METHOD_OPTIONS = [
  "Email Response",
  "WhatsApp Message",
  "Telephone Call",
] as const;

export const CONTACT_MAX_BODY_BYTES = 16 * 1024;
export const CONTACT_FIELD_LIMITS = {
  fullName: 100,
  email: 254,
  message: 2000,
  honeypot: 100,
} as const;

export const HONEYPOT_FIELD = "company" as const;

export const CONTACT_RATE_LIMIT = {
  max: 5,
  windowSeconds: 15 * 60,
} as const;
