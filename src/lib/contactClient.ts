import { createHash } from "crypto";

export function getClientIdentifier(request: Request): string {
  // Test isolation: allow explicit identifier only when delivery is mocked (automated tests).
  if (process.env.CONTACT_DELIVERY_MODE === "mock") {
    const testId = request.headers.get("x-test-client-id")?.trim();
    if (testId) {
      return createHash("sha256").update(`test:${testId}`).digest("hex").slice(0, 32);
    }
  }

  // Prefer platform-provided trusted client IP where available.
  // In proxied deployments, trust the platform/proxy to set these headers correctly.
  const vercel = request.headers.get("x-vercel-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const cf = request.headers.get("cf-connecting-ip");
  const forwarded = request.headers.get("x-forwarded-for");
  const raw =
    vercel?.split(",")[0]?.trim() ||
    realIp?.trim() ||
    cf?.trim() ||
    forwarded?.split(",")[0]?.trim() ||
    "unknown";
  // Hash to avoid logging/storing complete IP addresses.
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}
