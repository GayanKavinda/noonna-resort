import { test, expect } from "../fixtures/base";
import { CONTACT_RATE_LIMIT, HONEYPOT_FIELD } from "../../src/lib/contact";

const validPayload = () => ({
  fullName: "QA Test Guest",
  email: "qa@example.com",
  subject: "Entire Resort Reservation",
  preferredContact: "Email Response",
  message: "Automated QA validation check for contact form security.",
  [HONEYPOT_FIELD]: "",
});

test.describe("contact form security", () => {
  test("client shows validation feedback and accepts valid submission (mocked delivery)", async ({ page, qa }) => {
    await qa.goto("/contact");
    await expect(page.getByRole("heading", { name: /send an inquiry|connect directly/i }).first()).toBeVisible({ timeout: 15000 });
    await qa.screenshot("contact-page");

    const submit = page.getByRole("button", { name: /send message/i });
    await expect(submit).toBeVisible();

    // empty submit triggers client validation
    await expect(async () => {
      await page.locator("#inquiry-form form").evaluate((f: HTMLFormElement) => f.requestSubmit());
      await expect(page.locator("#fullName-error")).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15000 });
    await expect(page.locator("#email-error")).toBeVisible();
    await expect(page.locator("#message-error")).toBeVisible();
    await expect(page.locator("#fullName")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#email")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#message")).toHaveAttribute("aria-invalid", "true");
    await qa.screenshot("contact-validation");

    // invalid email
    await page.getByLabel(/full name/i).fill("QA Test");
    await page.getByLabel(/email address/i).fill("not-an-email");
    await page.getByLabel(/your message/i).fill("Automated QA validation check.");
    await submit.click();
    await expect(page.locator("#email")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#email-error")).toContainText(/valid email/i);
    await qa.screenshot("contact-invalid-email");

    // valid submission (intercept to observe loading state deterministically)
    await page.route("**/api/contact", async (route) => {
      await new Promise((r) => setTimeout(r, 700));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    });
    await page.getByLabel(/email address/i).fill("qa@example.com");

    const submitButton = page.locator("#inquiry-form button[type='submit']");
    await submitButton.click();
    await expect(submitButton).toBeDisabled();
    await expect(submitButton).toHaveText(/sending/i);
    await qa.screenshot("contact-loading");

    await expect(page.getByRole("status")).toContainText(/thank you|inquiry has been sent/i);
    await expect(page.getByLabel(/full name/i)).toHaveValue("");
    await qa.screenshot("contact-success");

    // FAQ interaction (preserved)
    const faqBtn = page.getByRole("button", { name: /check|policy|pet|cancel|child|age|\?/i }).first();
    if (await faqBtn.count()) {
      await faqBtn.scrollIntoViewIfNeeded();
      await faqBtn.click();
      await page.waitForTimeout(300);
      await qa.screenshot("contact-faq-expanded");
    }

    await qa.assertNoHorizontalOverflow();
    await qa.assertHealthyRuntime();
  });

  test("API rejects invalid, malformed, oversized, honeypot, and unsupported requests without leaking internals", async ({ request }, testInfo) => {
    const unique = `${testInfo.testId}-${Date.now()}`;
    const post = (data: unknown, opts: { headers?: Record<string, string>; rawBody?: string; id?: string } = {}) => {
      const headers = {
        "content-type": "application/json",
        "x-test-client-id": opts.id ?? `api-${unique}`,
        ...(opts.headers || {}),
      };
      if (opts.rawBody !== undefined) {
        return request.fetch("/api/contact", {
          method: "POST",
          headers,
          data: opts.rawBody,
        });
      }
      return request.post("/api/contact", { headers, data: data as Record<string, unknown> });
    };

    // unsupported content type
    const wrongType = await request.fetch("/api/contact", {
      method: "POST",
      headers: { "content-type": "text/plain", "x-test-client-id": `ct-${unique}` },
      data: JSON.stringify(validPayload()),
    });
    expect(wrongType.status()).toBe(415);
    await expectSafeJson(wrongType);

    // malformed JSON
    const malformed = await request.fetch("/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-client-id": `badjson-${unique}` },
      data: "{not-json",
    });
    expect(malformed.status()).toBe(400);
    await expectSafeJson(malformed);

    // missing required fields
    const missing = await post({ email: "a@b.com" }, { id: `missing-${unique}` });
    expect(missing.status()).toBe(400);

    // invalid email
    const invalidEmail = await post({ ...validPayload(), email: "nope" }, { id: `email-${unique}` });
    expect(invalidEmail.status()).toBe(400);

    // excessively long fields
    const longMsg = await post({ ...validPayload(), message: "a".repeat(2001) }, { id: `longmsg-${unique}` });
    expect(longMsg.status()).toBe(400);
    const longName = await post({ ...validPayload(), fullName: "a".repeat(101) }, { id: `longname-${unique}` });
    expect(longName.status()).toBe(400);

    // unexpected payload structure (strict)
    const unexpected = await post({ ...validPayload(), extra: "field" }, { id: `extra-${unique}` });
    expect(unexpected.status()).toBe(400);

    // oversized request body
    const big = "x".repeat(20 * 1024);
    const oversized = await request.fetch("/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-client-id": `big-${unique}` },
      data: JSON.stringify({ ...validPayload(), message: big }),
    });
    expect(oversized.status()).toBe(413);
    await expectSafeJson(oversized);

    // honeypot filled: safely handled (no delivery), accepted without error leakage
    const honeypot = await post({ ...validPayload(), [HONEYPOT_FIELD]: "bot-company" }, { id: `hp-${unique}` });
    expect(honeypot.status()).toBe(200);
    expect(await honeypot.json()).toEqual({ ok: true });

    // valid submission accepted (isolated client id + test-only reset in mock mode)
    const ok = await request.post("/api/contact", {
      headers: {
        "content-type": "application/json",
        "x-test-client-id": `ok-${unique}-${Math.random().toString(36).slice(2)}`,
        "x-test-reset-rate-limit": "1",
      },
      data: validPayload(),
    });
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });

    // method not allowed
    const get = await request.get("/api/contact");
    expect(get.status()).toBe(405);
    expect(get.headers()["allow"]).toContain("POST");
  });

  test("rate limiting triggers 429 with Retry-After and client shows retry message", async ({ request, page }, testInfo) => {
    const clientId = `rl-${testInfo.testId}-${Date.now()}`;
    let lastStatus = 0;
    let lastRes;
    for (let i = 0; i < CONTACT_RATE_LIMIT.max + 2; i++) {
      lastRes = await request.post("/api/contact", {
        headers: {
          "content-type": "application/json",
          "x-test-client-id": clientId,
          ...(i === 0 ? { "x-test-reset-rate-limit": "1" } : {}),
        },
        data: { ...validPayload(), message: `Rate limit probe ${i} ${"x".repeat(20)}` },
      });
      lastStatus = lastRes.status();
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
    expect(lastRes!.headers()["retry-after"]).toBeTruthy();
    const body = await lastRes!.json();
    expect(body.error).toMatch(/too many/i);
    expect(JSON.stringify(body).toLowerCase()).not.toMatch(/stack|resend|apikey|api_key|secret|exception/);

    // client displays retryable server error (intercept browser request before submitting)
    await page.goto("/contact");
    await expect(page.getByRole("heading", { name: /send an inquiry|connect directly/i }).first()).toBeVisible({ timeout: 15000 });
    await page.route("**/api/contact", async (route) => {
      await route.fulfill({
        status: 429,
        headers: { "content-type": "application/json", "Retry-After": "60" },
        body: JSON.stringify({ error: "Too many requests. Please try again later." }),
      });
    });
    await page.getByLabel(/full name/i).fill("QA Test");
    await page.getByLabel(/email address/i).fill("qa@example.com");
    await page.getByLabel(/your message/i).fill("Automated QA validation check message.");
    await expect(page.getByLabel(/full name/i)).toHaveValue("QA Test");
    await expect(page.getByLabel(/email address/i)).toHaveValue("qa@example.com");
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/contact") && r.request().method() === "POST"),
      page.locator("form").evaluate((f: HTMLFormElement) => f.requestSubmit()),
    ]);
    expect(response.status()).toBe(429);
    const status = page.getByRole("status");
    await expect(status).toBeVisible({ timeout: 15000 });
    await expect(status).toContainText(/too many|try again/i);
  });
});

async function expectSafeJson(res: { json: () => Promise<unknown> }) {
  const body = await res.json();
  const text = JSON.stringify(body).toLowerCase();
  expect(text).not.toMatch(/stack|trace|resend|apikey|api_key|secret|exception|bearer/);
}
