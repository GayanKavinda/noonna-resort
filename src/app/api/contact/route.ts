import { Resend } from "resend";
import { NextResponse } from "next/server";
import { CONTACT_MAX_BODY_BYTES, CONTACT_RATE_LIMIT, HONEYPOT_FIELD } from "@/lib/contact";
import { contactInquiryServerSchema } from "@/lib/contactSchema";
import { getClientIdentifier } from "@/lib/contactClient";
import { checkContactRateLimit, resetContactRateLimitForTest } from "@/lib/contactRateLimit";

/** Edit this to match what your team can really promise guests. */
const RESPONSE_WINDOW = "within 24 hours";

/** Escape user input before placing it inside the HTML email. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* Noonna brand palette (deep sea to lagoon blue, with ice tints) */
const c = {
  deep: "#173F56",
  brand: "#0D628A",
  lagoon: "#8CC4DE",
  ice: "#F1F9FD",
  mist: "#D9EAF3",
  page: "#E9F2F7",
  text: "#1E3A4C",
  muted: "#5F7C8D",
  white: "#FFFFFF",
  font: "'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
};

const LOGO_URL =
  "https://raw.githubusercontent.com/GayanKavinda/noonna-resort/main/public/images/branding/logo.png";

/* ------------------------------------------------------------------ */
/* Shared email shell: hero + body + footer, used by both emails       */
/* ------------------------------------------------------------------ */
function emailShell(opts: {
  preheader: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  body: string;
  footerLine: string;
}) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${opts.title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: ${c.page}; font-family: ${c.font}; color: ${c.text}; -webkit-font-smoothing: antialiased;">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; color: transparent;">
    ${opts.preheader}
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: ${c.page};">
    <tr>
      <td align="center" style="padding: 40px 16px;">

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 580px; background-color: ${c.white}; border-radius: 20px; overflow: hidden; box-shadow: 0 12px 40px -12px rgba(23, 63, 86, 0.28);">

          <!-- HERO -->
          <tr>
            <td bgcolor="${c.deep}" style="background-color: ${c.deep}; background-image: linear-gradient(135deg, ${c.deep} 0%, ${c.brand} 100%); padding: 32px 36px 38px 36px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align: middle; width: 44px;">
                    <img src="${LOGO_URL}" alt="Noonna Beach Hotel" width="44" height="44" style="display: block; width: 44px; height: 44px; border-radius: 12px; background-color: ${c.white};" />
                  </td>
                  <td style="vertical-align: middle; padding-left: 14px;">
                    <div style="font-size: 16px; line-height: 20px; font-weight: 600; color: ${c.white}; letter-spacing: -0.01em;">Noonna Beach Hotel</div>
                    <div style="font-size: 12px; line-height: 16px; color: ${c.lagoon}; letter-spacing: 0.04em;">Kumbalgama &middot; Coastal Sanctuary</div>
                  </td>
                </tr>
              </table>

              <div style="height: 32px; line-height: 32px; font-size: 0;">&nbsp;</div>

              <div style="font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: ${c.lagoon};">
                ${opts.eyebrow}
              </div>
              <h1 style="margin: 8px 0 0 0; font-size: 28px; line-height: 34px; font-weight: 600; letter-spacing: -0.02em; color: ${c.white};">
                ${opts.title}
              </h1>
              <p style="margin: 12px 0 0 0; font-size: 14px; line-height: 22px; color: ${c.mist};">
                ${opts.subtitle}
              </p>
            </td>
          </tr>

          ${opts.body}

          <!-- FOOTER -->
          <tr>
            <td bgcolor="${c.deep}" style="background-color: ${c.deep}; padding: 22px 36px; text-align: center;">
              <p style="margin: 0; font-size: 12px; line-height: 18px; font-weight: 600; color: ${c.white}; letter-spacing: 0.02em;">Noonna Beach Hotel</p>
              <p style="margin: 2px 0 0 0; font-size: 12px; line-height: 18px; color: ${c.lagoon};">${opts.footerLine}</p>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

const sectionLabel = (text: string) => `
  <div style="font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: ${c.muted}; margin-bottom: 10px;">${text}</div>`;

const messagePanel = (safeMessage: string) => `
  <div style="background-color: ${c.ice}; border-left: 4px solid ${c.brand}; border-radius: 4px 14px 14px 4px; padding: 20px 22px; font-size: 15px; line-height: 26px; color: ${c.text}; white-space: pre-wrap; word-break: break-word;">${safeMessage}</div>`;

function buildTeamEmail(d: {
  safeName: string;
  safeEmail: string;
  safeSubject: string;
  safeContact: string;
  safeMessage: string;
  initial: string;
  receivedAt: string;
  mailtoHref: string;
  gmailHref: string;
}) {
  const body = `
    <!-- GUEST & METADATA CARD -->
    <tr>
      <td style="padding: 28px 36px 12px 36px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: ${c.ice}; border: 1px solid ${c.mist}; border-radius: 14px; overflow: hidden;">
          <tr>
            <td style="padding: 16px 20px; border-bottom: 1px solid ${c.mist};">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="width: 44px; vertical-align: middle;">
                    <div style="width: 40px; height: 40px; line-height: 40px; text-align: center; border-radius: 20px; background-color: ${c.white}; border: 1px solid ${c.mist}; font-size: 16px; font-weight: 600; color: ${c.brand};">${d.initial}</div>
                  </td>
                  <td style="vertical-align: middle; padding-left: 12px;">
                    <div style="font-size: 16px; line-height: 20px; font-weight: 600; color: ${c.deep};">${d.safeName}</div>
                    <div style="font-size: 12px; line-height: 16px; color: ${c.muted};">${d.receivedAt} &middot; Sri Lanka time</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 12px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-size: 13px; line-height: 22px; color: ${c.muted}; width: 34%;">Email</td>
                  <td style="font-size: 13px; line-height: 22px; font-weight: 600; color: ${c.deep};">
                    <a href="mailto:${d.safeEmail}" style="color: ${c.brand}; text-decoration: none;">${d.safeEmail}</a>
                  </td>
                </tr>
                <tr>
                  <td style="font-size: 13px; line-height: 22px; color: ${c.muted};">Preferred contact</td>
                  <td style="font-size: 13px; line-height: 22px;">
                    <span style="display: inline-block; padding: 2px 10px; font-size: 11px; font-weight: 600; color: ${c.brand}; background-color: ${c.white}; border: 1px solid ${c.mist}; border-radius: 9999px;">
                      ${d.safeContact}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- MESSAGE -->
    <tr>
      <td style="padding: 16px 36px 8px 36px;">
        ${sectionLabel("Guest message")}
        ${messagePanel(d.safeMessage)}
      </td>
    </tr>

    <!-- ACTIONS -->
    <tr>
      <td style="padding: 24px 36px 32px 36px;">
        <table role="presentation" cellspacing="0" cellpadding="0">
          <tr>
            <td bgcolor="${c.brand}" style="border-radius: 10px; background-color: ${c.brand};">
              <a href="${d.mailtoHref}" style="display: inline-block; padding: 12px 22px; font-size: 13px; line-height: 18px; font-weight: 600; color: ${c.white}; text-decoration: none; border-radius: 10px;">
                Reply by email &rarr;
              </a>
            </td>
            <td style="width: 10px;">&nbsp;</td>
            <td style="border-radius: 10px; border: 1px solid ${c.mist}; background-color: ${c.white};">
              <a href="${d.gmailHref}" style="display: inline-block; padding: 11px 20px; font-size: 13px; line-height: 18px; font-weight: 600; color: ${c.brand}; text-decoration: none; border-radius: 10px;">
                Open in Gmail
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>`;

  return emailShell({
    preheader: `${d.safeName} sent a new inquiry: ${d.safeSubject}`,
    eyebrow: "New website inquiry",
    title: d.safeSubject,
    subtitle: "A guest just reached out through your website. Reply to continue the conversation.",
    body,
    footerLine: "Kumbalgama, Southern Province, Sri Lanka",
  });
}

function buildGuestEmail(d: {
  safeFirstName: string;
  safeSubject: string;
  safeContact: string;
  safeMessage: string;
  receivedAt: string;
}) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>We received your inquiry &mdash; Noonna Beach Hotel</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0F172A; -webkit-font-smoothing: antialiased;">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; color: transparent;">
    Thank you for reaching out to Noonna Beach Hotel. We have received your inquiry and will be in touch shortly.
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #F8FAFC; padding: 48px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 560px; background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 20px; overflow: hidden; box-shadow: 0 4px 24px -2px rgba(15, 23, 42, 0.04);" cellspacing="0" cellpadding="0">
          <tr>
            <td style="padding: 32px 36px 24px 36px; border-bottom: 1px solid #F1F5F9;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align: middle; width: 42px;">
                    <img src="${LOGO_URL}" alt="Noonna Beach Hotel" width="42" height="42" style="display: block; width: 42px; height: 42px; border-radius: 10px; object-fit: contain;" />
                  </td>
                  <td style="vertical-align: middle; padding-left: 12px;">
                    <div style="font-size: 16px; font-weight: 700; color: #173F56; letter-spacing: -0.01em; line-height: 1.2;">Noonna Beach Hotel</div>
                    <div style="font-size: 12px; color: #64748B; margin-top: 2px;">Kumbalgama &bull; Southern Sri Lanka</div>
                  </td>
                  <td align="right" style="vertical-align: middle;">
                    <span style="display: inline-block; padding: 4px 10px; font-size: 11px; font-weight: 600; color: #0D628A; background-color: #F1F9FD; border: 1px solid #D9EAF3; border-radius: 9999px;">
                      Received
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 36px 20px 36px;">
              <h1 style="margin: 0 0 10px 0; font-size: 22px; font-weight: 700; color: #0F172A; letter-spacing: -0.02em; line-height: 1.3;">
                Thank you, ${d.safeFirstName}.
              </h1>
              <p style="margin: 0; font-size: 14px; line-height: 22px; color: #475569;">
                We&rsquo;ve safely received your inquiry regarding <strong style="color: #0F172A;">${d.safeSubject}</strong>. Our guest reservations team will personally review and get back to you <span style="color: #0D628A; font-weight: 600;">${RESPONSE_WINDOW}</span> via your preferred contact method (<strong style="color: #0F172A;">${d.safeContact}</strong>).
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 0 36px 28px 36px;">
              <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 14px; padding: 20px;">
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
                  <span style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #64748B;">Your Inquiry Details</span>
                  <span style="font-size: 11px; color: #94A3B8; float: right;">${d.receivedAt}</span>
                </div>
                <div style="clear: both; font-size: 14px; line-height: 24px; color: #334155; white-space: pre-wrap; word-break: break-word;">${d.safeMessage}</div>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 24px 36px; background-color: #F8FAFC; border-top: 1px solid #F1F5F9; text-align: center;">
              <p style="margin: 0 0 4px 0; font-size: 12px; font-weight: 600; color: #173F56;">
                Noonna Beach Hotel
              </p>
              <p style="margin: 0 0 10px 0; font-size: 11px; color: #64748B;">
                Kumbalgama &bull; Matara District &bull; Southern Province &bull; Sri Lanka
              </p>
              <p style="margin: 0; font-size: 11px; color: #94A3B8;">
                &copy; ${new Date().getFullYear()} Noonna Beach Hotel. You received this because you reached out through our official website.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

function jsonError(message: string, status: number, headers?: HeadersInit) {
  return NextResponse.json({ error: message }, { status, headers });
}

function isJsonContentType(request: Request) {
  const ct = request.headers.get("content-type") || "";
  return ct.toLowerCase().includes("application/json");
}

async function readJsonWithLimit(request: Request): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  const len = request.headers.get("content-length");
  if (len && Number(len) > CONTACT_MAX_BODY_BYTES) {
    return { ok: false, response: jsonError("Request is too large.", 413) };
  }
  const text = await request.text();
  const size = new TextEncoder().encode(text).length;
  if (size > CONTACT_MAX_BODY_BYTES) {
    return { ok: false, response: jsonError("Request is too large.", 413) };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, response: jsonError("Invalid request format.", 400) };
  }
}

function withSecurityHeaders(res: NextResponse, extra?: HeadersInit) {
  if (extra) {
    const h = new Headers(extra);
    h.forEach((v, k) => res.headers.set(k, v));
  }
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function POST(request: Request) {
  try {
    if (!isJsonContentType(request)) {
      return withSecurityHeaders(jsonError("Unsupported content type.", 415));
    }

    const bodyResult = await readJsonWithLimit(request);
    if (!bodyResult.ok) return withSecurityHeaders(bodyResult.response);

    const parsed = contactInquiryServerSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return withSecurityHeaders(
        jsonError("Invalid inquiry details. Please check your form and try again.", 400)
      );
    }

    // Honeypot: if filled, safely accept without processing/sending.
    const honeypotValue = (parsed.data as Record<string, unknown>)[HONEYPOT_FIELD];
    if (typeof honeypotValue === "string" && honeypotValue.trim().length > 0) {
      return withSecurityHeaders(NextResponse.json({ ok: true }, { status: 200 }));
    }

    const identifier = getClientIdentifier(request);
    const deliveryMode = process.env.CONTACT_DELIVERY_MODE;

    // Test-only deterministic isolation for automated tests (unavailable in normal production mode).
    if (deliveryMode === "mock" && request.headers.get("x-test-reset-rate-limit") === "1") {
      resetContactRateLimitForTest(identifier);
    }

    const rate = await checkContactRateLimit(identifier);
    if (!rate.ok) {
      const retryAfter = rate.retryAfterSeconds ?? CONTACT_RATE_LIMIT.windowSeconds;
      return withSecurityHeaders(
        jsonError("Too many requests. Please try again later.", 429, {
          "Retry-After": String(retryAfter),
        })
      );
    }

    const apiKey = process.env.RESEND_API_KEY;
    const to = process.env.CONTACT_EMAIL;
    const from = process.env.RESEND_FROM_EMAIL || "Noonna Beach Hotel <onboarding@resend.dev>";

    if (deliveryMode !== "mock" && (!apiKey || !to)) {
      return withSecurityHeaders(
        jsonError(
          "Online message delivery is not configured yet. Please contact us directly via WhatsApp or phone.",
          503
        )
      );
    }

    const { fullName, email, subject, preferredContact, message } = parsed.data;

    if (deliveryMode === "mock") {
      return withSecurityHeaders(NextResponse.json({ ok: true }, { status: 200 }));
    }

    const resend = new Resend(apiKey as string);

    const receivedAt = new Date().toLocaleString("en-GB", {
      timeZone: "Asia/Colombo",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    const safeName = escapeHtml(fullName);
    const safeEmail = escapeHtml(email);
    const safeSubject = escapeHtml(subject);
    const safeContact = escapeHtml(preferredContact);
    const safeMessage = escapeHtml(message);
    const initial = escapeHtml(fullName.trim().charAt(0).toUpperCase() || "G");
    const safeFirstName = escapeHtml(fullName.trim().split(/\s+/)[0]);

    const replySubject = `Re: ${subject}, Noonna Beach Hotel`;
    const mailtoHref = escapeHtml(`mailto:${email}?subject=${encodeURIComponent(replySubject)}`);
    const gmailHref = escapeHtml(
      `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(replySubject)}`
    );

    const plainText = [
      "New inquiry received from the Noonna Beach Hotel website",
      "────────────────────────────────────────────────────",
      `Guest Name: ${fullName}`,
      `Guest Email: ${email}`,
      `Inquiry Subject: ${subject}`,
      `Preferred Contact: ${preferredContact}`,
      `Received: ${receivedAt} (Sri Lanka time)`,
      "",
      "Message:",
      message,
      "────────────────────────────────────────────────────",
      "Hit 'Reply' in your email client to answer the guest directly.",
    ].join("\n");

    const { error } = await resend.emails.send({
      from,
      to: [to as string],
      replyTo: email,
      subject: `[Website Inquiry] ${subject}, ${fullName}`,
      text: plainText,
      html: buildTeamEmail({
        safeName,
        safeEmail,
        safeSubject,
        safeContact,
        safeMessage,
        initial,
        receivedAt,
        mailtoHref,
        gmailHref,
      }),
    });

    if (error) {
      return withSecurityHeaders(
        jsonError(
          "We couldn't send your message right now. Please try again or contact us via WhatsApp.",
          502
        )
      );
    }

    // Best-effort guest confirmation (failure does not affect accepted team delivery).
    try {
      const guestResult = await resend.emails.send({
        from,
        to: [email],
        replyTo: to as string,
        subject: "We received your inquiry, Noonna Beach Hotel",
        text: [
          `Thank you, ${fullName.trim().split(/\s+/)[0]}.`,
          "",
          `We received your inquiry about "${subject}" and our team will get back to you ${RESPONSE_WINDOW}, through your preferred method (${preferredContact}).`,
          "",
          "Your message:",
          message,
          "",
          "Forgot something? Just reply to this email.",
          "",
          "Noonna Beach Hotel, Kumbalgama, Sri Lanka",
        ].join("\n"),
        html: buildGuestEmail({ safeFirstName, safeSubject, safeContact, safeMessage, receivedAt }),
      });

      if (guestResult.error) {
        console.warn("[contact] Guest confirmation could not be delivered.");
      }
    } catch {
      console.warn("[contact] Guest confirmation failed.");
    }

    return withSecurityHeaders(NextResponse.json({ ok: true }, { status: 200 }));
  } catch {
    return withSecurityHeaders(
      jsonError("Something went wrong. Please try again or contact us via WhatsApp.", 500)
    );
  }
}

export async function GET() {
  return withSecurityHeaders(jsonError("Method not allowed.", 405, { Allow: "POST" }));
}

export async function PUT() {
  return withSecurityHeaders(jsonError("Method not allowed.", 405, { Allow: "POST" }));
}

export async function DELETE() {
  return withSecurityHeaders(jsonError("Method not allowed.", 405, { Allow: "POST" }));
}

export async function PATCH() {
  return withSecurityHeaders(jsonError("Method not allowed.", 405, { Allow: "POST" }));
}
