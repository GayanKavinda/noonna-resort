# Noonna Resort — Evidence-Based Software Architecture

**Reviewed:** 2026-12-02  
**Scope:** Source, project configuration, documentation, and test files in this repository.  
**Evidence convention:** **Confirmed** means directly visible in code/configuration or verified against the running local app. **Inferred** describes a likely runtime characteristic, not an independently observed production deployment.

## 1. Project Overview

### Purpose

This repository implements a public marketing and guest-information website for Noonna Beach Hotel: property and stay information, regional experiences, a photo gallery, legal pages, outbound booking links, and a direct contact-inquiry form. It is not a hotel operations system or an online reservation/payment platform. The stay page explicitly describes an entire-resort presentation with no integrated booking engine, payment processing, or reservation confirmation ([stay page](../src/app/stay/page.tsx#L51)).

### Main technologies

| Area | Confirmed implementation |
|---|---|
| Web framework / routing | Next.js 16.4.5 App Router, React 19.3.0 ([package.json](../package.json#L24), [app routes](../src/app)) |
| Language / styling | Strict TypeScript ([tsconfig.json](../tsconfig.json#L1)), Tailwind CSS 4 ([package.json](../package.json#L40)) |
| Interactive UI | React client components, Framer Motion, Lucide React ([package.json](../package.json#L20)) |
| Contact form | React Hook Form + Zod ([package.json](../package.json#L22), [ContactInquiry.tsx](../src/components/sections/contact/ContactInquiry.tsx#L4)) |
| Email | Resend server SDK ([package.json](../package.json#L28), [contact API](../src/app/api/contact/route.ts#L403)) |
| Tests | Playwright E2E for routes, interactions, contact, responsive layouts, accessibility, motion, and runtime; no separate unit-test runner is declared ([package.json](../package.json#L10), [Playwright config](../playwright.config.ts#L7)) |
| Persistence | No application database, ORM, migrations, or repository layer were found. Page content is held in TypeScript/JSON modules under `src/data/`. |

### Architecture style and runtime

- **Confirmed:** One Next.js application contains public page routes, UI components, static content, and one API route. The visible pattern is a modular monolith with file-based routing and shared/section-based React components—not microservices or a separately deployed backend.
- **Confirmed:** The root layout provides one shared header, footer, and scroll-to-top control ([SiteLayout.tsx](../src/components/layout/SiteLayout.tsx#L10), [root layout](../src/app/layout.tsx#L71)).
- **Confirmed:** `/experiences/[slug]` declares static route parameters for destination pages ([dynamic route](../src/app/experiences/[slug]/page.tsx#L14)).
- **Inferred:** Pages without a `"use client"` directive use the App Router's server-component default; selected interactive components opt into client rendering.
- **Confirmed:** Development uses `next dev`; production can be built as a standalone Node 20 Alpine container ([package scripts](../package.json#L5), [Dockerfile](../Dockerfile#L3)). No production hosting provider or live deployment configuration is confirmed by the repository.

### Recruiter-ready 3–5 minute overview

This is a suggested project talk track; adjust first-person ownership claims to match your actual contribution.

> This project is a public-facing resort website using Next.js App Router, React, and strict TypeScript. It is intentionally a digital showcase and guest-information experience: users can explore the property, accommodation, gallery, dining, and curated regional destinations. The site hands reservations off to the existing Booking.com listing rather than implementing inventory, payments, or booking state itself.
>
> The code is organized as one Next.js application. Route files compose reusable layout and page-section components, while typed TypeScript data modules hold most editorial content. Interactive pieces—navigation, gallery, carousels, accordions, and the contact form—are client components; the overall site shell and page composition remain route-driven.
>
> The most complete server-side workflow is contact inquiry delivery. The browser validates the form, posts to a Next.js route handler, and the server applies strict Zod validation, a request-size limit, a honeypot, and rate limiting before sending through Resend. There is no inquiry database. The API can use Upstash Redis for shared rate-limit state, but falls back to process memory if that service is unavailable.
>
> The repository includes route, responsive, interaction, accessibility, and reduced-motion E2E coverage with Playwright, plus a standalone Docker build. The key engineering trade-offs are straightforward deployment and a lightweight static-content model versus editorial changes requiring code releases, and a simple email workflow versus lacking durable inquiry storage or queued delivery. My next priorities would be correcting the privacy description to match the live email flow, reconciling destination routes with their data and sitemap, documenting the rate-limit fallback, and adding CI checks.

**Technical decisions evidenced by the code:** static typed content instead of a content database; explicit route/page composition; server-side validation in addition to browser validation; Booking.com as an external handoff; and a standalone container build ([data modules](../src/data), [contact API](../src/app/api/contact/route.ts#L344), [Dockerfile](../Dockerfile#L21)).

### Engineering challenges addressed in the implementation

- **Reusable regional destination pages:** one `[slug]` route combines typed destination data with a shared detail-page component instead of duplicating a full React page for every beach/attraction ([route](../src/app/experiences/%5Bslug%5D/page.tsx#L14), [detail component](../src/components/sections/experiences/destination/DestinationDetailPage.tsx#L1)).
- **Safe hostname-dependent SEO:** `siteUrl.ts` validates configured origins and omits canonical/sitemap/structured URLs when the public hostname is absent or invalid rather than emitting localhost URLs ([siteUrl.ts](../src/lib/siteUrl.ts#L22)).
- **Untrusted form input:** both browser and server validation are present, with payload-size limits, a honeypot, rate limiting, and escaped HTML email fields ([contact schema](../src/lib/contactSchema.ts#L13), [contact route](../src/app/api/contact/route.ts#L344)).
- **Cross-viewport behavior:** Playwright defines desktop, laptop, tablet, mobile, and small-mobile profiles and has route-level responsive checks ([Playwright config](../playwright.config.ts#L38), [responsive suite](../tests/responsive/all-routes-responsive.spec.ts#L7)).

## 2. Architecture Diagram

Only code-backed components and integrations are shown. The contact route's Redis connection is optional; when it cannot supply a result, rate limiting falls back to memory.

```mermaid
flowchart LR
  subgraph Browser["Guest browser"]
    UI["Next.js-rendered pages and React UI"]
    Form["ContactInquiry client form"]
  end

  subgraph App["Single Next.js application"]
    Routes["App Router page routes"]
    Sections["Shared layout and page sections"]
    Content["Typed / JSON static content"]
    Assets["public/ images and video"]
    API["POST /api/contact"]
    Validate["Zod validation, body limit, honeypot"]
    Limit["Rate limiter"]
    Memory[("Process memory fallback")]
  end

  subgraph Optional["Optional external rate-limit service"]
    Redis["Upstash Redis REST API"]
  end

  subgraph Email["Email delivery"]
    Resend["Resend API"]
    Team["Configured inquiry recipient"]
    Guest["Guest confirmation"]
  end

  subgraph External["Outbound links from the site"]
    Booking["Booking.com listing"]
    Maps["Google Maps"]
    WhatsApp["WhatsApp"]
    Social["Instagram / Facebook / YouTube"]
  end

  subgraph Deploy["Production packaging found in repository"]
    Container["Node 20 Alpine Docker image"]
    Standalone["Next.js standalone server"]
  end

  UI --> Routes
  Routes --> Sections
  Sections --> Content
  Sections --> Assets
  Form --> API
  API --> Validate --> Limit
  Limit --> Redis
  Limit --> Memory
  API --> Resend
  Resend --> Team
  Resend --> Guest
  UI -. external navigation .-> Booking
  UI -. external navigation .-> Maps
  UI -. external navigation .-> WhatsApp
  UI -. external navigation .-> Social
  Container --> Standalone
  Standalone --> Routes
  Standalone --> API
```

**Not shown:** a database, authentication service, CMS, payment provider, booking API, worker, or analytics service. None was found in the implementation.

## 3. Directory Structure

| Path | Architectural role |
|---|---|
| [`src/app/`](../src/app) | Next.js App Router entry points: page routes, root layout, SEO metadata routes, and `api/contact/route.ts`. |
| [`src/app/experiences/[slug]/`](../src/app/experiences/%5Bslug%5D) | Shared dynamic destination route, static slug declaration, metadata generation, and lookup/not-found behavior. |
| [`src/components/layout/`](../src/components/layout) | Global header, footer, icons, and `SiteLayout`. |
| [`src/components/sections/`](../src/components/sections) | Page-specific sections grouped by home, stay, contact, gallery, dining, heritage, and destination features. |
| [`src/components/shared/`](../src/components/shared) | Reused page-level controls such as breadcrumbs, carousels, accordions, and pre-footer CTAs. |
| [`src/components/ui/`](../src/components/ui) | Small presentation primitives such as buttons, containers, and section headings. |
| [`src/components/motion/`](../src/components/motion) | Motion-specific reusable UI (`Reveal`). |
| [`src/data/`](../src/data) | Typed editorial content and JSON content for page sections and destinations; this is source data, not a database. |
| [`src/lib/`](../src/lib) | Contact schema/configuration/rate limiting, site URL and SEO helpers, constants, and image fallback. |
| [`src/types/`](../src/types) | Shared TypeScript interfaces and UI types. |
| [`public/`](../public) | Static images, icons, and video served as site assets. |
| [`tests/`](../tests) | Playwright route, responsive, interaction, contact, accessibility, motion, and runtime tests. |
| [`docs/`](.) and `design-references/` | Existing design, implementation-status, and asset documentation/reference material. |
| Root configuration | `package.json`, `package-lock.json`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, and `playwright.config.ts`. |
| [`Dockerfile`](../Dockerfile) / [`.dockerignore](../.dockerignore) | Multi-stage production container build and exclusions. |

There are no discovered `models/`, `repositories/`, `services/`, `middleware.ts`, database migration, job/worker, or CI workflow directories. The project keeps business behavior narrow and colocated with the API route and its `src/lib` helpers.

## 4. Request / Data Flow

### Example: guest submits a contact inquiry

1. The `/contact` page composes `ContactHero`, `ContactInquiry`, arrival/location/FAQ sections, and a CTA ([page composition](../src/app/contact/page.tsx#L42)).
2. `ContactInquiry` uses React Hook Form with `zodResolver(contactInquiryBaseSchema)` and submits JSON to `POST /api/contact` ([client form setup and handler](../src/components/sections/contact/ContactInquiry.tsx#L134), [fetch](../src/components/sections/contact/ContactInquiry.tsx#L155)).
3. The route checks for JSON and enforces a 16 KiB request-body limit, parses the payload with `contactInquiryServerSchema`, rejects invalid input, and treats a filled honeypot as an accepted no-op ([request guards](../src/app/api/contact/route.ts#L313), [POST flow](../src/app/api/contact/route.ts#L344)).
4. `getClientIdentifier()` hashes the selected client-address header; `checkContactRateLimit()` uses Upstash REST when configured and functioning, otherwise a `Map` in process memory ([identifier](../src/lib/contactClient.ts#L5), [rate limiter](../src/lib/contactRateLimit.ts#L38), [fallback](../src/lib/contactRateLimit.ts#L82)).
5. In normal delivery mode, the route reads `RESEND_API_KEY`, `CONTACT_EMAIL`, and optional `RESEND_FROM_EMAIL`, creates a Resend client, escapes user-controlled values for HTML email, and sends the inquiry ([configuration check and client](../src/app/api/contact/route.ts#L384), [team email](../src/app/api/contact/route.ts#L444)).
6. If the team email succeeds, it attempts a guest confirmation. A guest-confirmation failure is logged but does not undo the accepted team delivery ([confirmation](../src/app/api/contact/route.ts#L474)).
7. The API returns JSON; the browser shows a success/error status and resets the form after success ([client response handling](../src/components/sections/contact/ContactInquiry.tsx#L166)).

**Persistence boundary:** there is no application database write in this flow. Inquiry data is delivered to Resend and the configured inbox; the repository does not implement a durable local inquiry record.

**Failure outcomes:** invalid payload `400`, unsupported content type `415`, oversized body `413`, rate limit `429` with `Retry-After`, missing delivery configuration `503`, provider error `502`, unexpected handler failure `500`, and successful delivery/mock response `200` ([status handling](../src/app/api/contact/route.ts#L346)).

## 5. Main Components

| Role | Actual implementation |
|---|---|
| Controllers / routes | Next.js route modules under `src/app`; the only API handler is `POST /api/contact` in [route.ts](../src/app/api/contact/route.ts#L344). |
| Business logic | Contact validation and delivery are split between `contactSchema.ts`, `contactClient.ts`, `contactRateLimit.ts`, and the contact API route. No generalized service layer exists. |
| Models / entities | No persistence entities. TypeScript interfaces describe content (`DestinationDetail`, `DiningVenue`, `StaySpecification`) and UI contracts. |
| Repositories / data access | None. Static data modules are imported directly by page and section components; there is no ORM or query/repository abstraction. |
| UI | `src/components/layout`, `sections`, `shared`, `ui`, and `motion`; page components compose these feature sections. The homepage composition is explicit in [page.tsx](../src/app/page.tsx#L47). |
| Middleware | No custom Next.js middleware file was found. The API performs its own request checks. |
| Utilities | `src/lib/siteUrl.ts`, `structuredData.ts`, `imageFallback.ts`, contact validation/configuration, and shared hotel/navigation constants. |
| Jobs / workers / schedules | None found. Resend sends synchronously inside the API request; there is no queue or background worker. |

## 6. API Structure

### HTTP API

| Method | Route | Authentication | Handler / behavior | Database use |
|---|---|---|---|---|
| `POST` | `/api/contact` | None; public guest inquiry endpoint | Validates and rate-limits contact submission; sends team email and best-effort guest confirmation using Resend. | None |
| `GET` | `/api/contact` | None | `405 Method not allowed`, `Allow: POST`. | None |
| `PUT` | `/api/contact` | None | `405 Method not allowed`, `Allow: POST`. | None |
| `DELETE` | `/api/contact` | None | `405 Method not allowed`, `Allow: POST`. | None |
| `PATCH` | `/api/contact` | None | `405 Method not allowed`, `Allow: POST`. | None |

The method handlers are explicit at [route.ts:509–522](../src/app/api/contact/route.ts#L509). No other application API route files were found.

### Page and metadata routes

These are rendered Next.js pages, not JSON API endpoints:

| Method | Route(s) | Implementation |
|---|---|---|
| `GET` | `/` | [Homepage](../src/app/page.tsx#L47) |
| `GET` | `/stay` | [Stay page](../src/app/stay/page.tsx#L51) |
| `GET` | `/experiences` | [Experiences page](../src/app/experiences/page.tsx#L63) |
| `GET` | `/experiences/dining` | [Dining page](../src/app/experiences/dining/page.tsx#L40) |
| `GET` | `/experiences/southern-heritage-coastal-expeditions` | [Heritage page](../src/app/experiences/southern-heritage-coastal-expeditions/page.tsx#L62) |
| `GET` | `/experiences/[slug]` | Dynamic destination template; 13 slugs are declared in [generateStaticParams](../src/app/experiences/%5Bslug%5D/page.tsx#L14). |
| `GET` | `/gallery`, `/contact`, `/privacy`, `/terms` | [Gallery](../src/app/gallery/page.tsx#L37), [contact](../src/app/contact/page.tsx#L42), [privacy](../src/app/privacy/page.tsx#L92), [terms](../src/app/terms/page.tsx#L100). |
| `GET` | `/robots.txt`, `/sitemap.xml` | Metadata route modules [robots.ts](../src/app/robots.ts#L4) and [sitemap.ts](../src/app/sitemap.ts#L35). |

The route catalog contains 22 user-facing routes ([tests/utils/routes.ts](../tests/utils/routes.ts#L9)). One is currently inconsistent: `/experiences/coconut-tree-hill` appears in the route catalog and static parameter list, but the destination lookup data contains no matching record. A local request returned **404**. Details and a saved screenshot are included below and in [Recommendations](#12-improvement-recommendations).

## 7. Database Architecture

- **No database is present** in the inspected source/configuration: no DB connection package, schema, model, migration, seed, or query layer was found.
- Page content is statically defined in typed modules such as [`home.ts`](../src/data/home.ts#L26), [`experiencesData.ts`](../src/data/experiencesData.ts#L42), [`stayData.ts`](../src/data/stayData.ts#L31), [`diningData.ts`](../src/data/diningData.ts#L114), and [`destinationDetailData.ts`](../src/data/destinationDetailData.ts#L161).
- `destinationDetailData.ts` exports a typed list and performs an in-memory `.find()` lookup by slug ([lookup function](../src/data/destinationDetailData.ts#L4500)).
- `rawSections.json` and `parsedDestinations.json` are source files under `src/data`; they are not evidence of a live JSON database.
- No migration mechanism, relational/document relationships, or transaction boundary applies.
- Contact inquiries are sent to Resend and are not written to a first-party database.

## 8. Authentication and Authorization

- There is no login, account, session, JWT, OAuth, role, permission, or authorization implementation in the routes/components reviewed.
- All visible website pages are public. The contact endpoint is also public by design; its controls are anti-abuse and validation measures, not authentication.
- The contact route applies strict server-side Zod validation, a body-size limit, a honeypot, and a five-request/15-minute rate limit ([limits](../src/lib/contact.ts#L15), [route checks](../src/app/api/contact/route.ts#L346)).
- `getClientIdentifier()` prefers platform/proxy headers and hashes the chosen value; its own comment says correct proxy header behavior is trusted ([contactClient.ts](../src/lib/contactClient.ts#L12)). This trust assumption must match the eventual hosting proxy.

## 9. External Integrations

| Integration | Confirmed use | Implementation / boundary |
|---|---|---|
| Resend | Sends inquiry email to configured recipient and best-effort confirmation to guest. | [API route](../src/app/api/contact/route.ts#L403); env keys in [`.env.example`](../.env.example#L1). |
| Upstash Redis REST | Optional shared contact rate limit; not an application content store. | [contactRateLimit.ts](../src/lib/contactRateLimit.ts#L38). Credentials are read by code but absent from `.env.example`. |
| Booking.com | External reservation/availability handoff via configured URL. No booking API, calendar synchronization, payment processing, or in-site reservation confirmation was found. | [`HOTEL_INFO.bookingUrl`](../src/lib/constants.ts#L29); stay-page scope note at [stay/page.tsx](../src/app/stay/page.tsx#L51). |
| Google Maps | Embedded lazy-loaded map iframe on Contact, external map/directions links, and structured map metadata. | [Contact map iframe](../src/components/sections/contact/ContactLocation.tsx#L188), [stay location link](../src/components/sections/stay/StayLocationMap.tsx#L9), [property structured data](../src/app/stay/page.tsx#L81). |
| WhatsApp | External concierge/contact links. | [hotel constants](../src/lib/constants.ts#L41), destination and heritage content. |
| Instagram / Facebook / YouTube | Outbound social links; no social-feed API integration was found. | [hotel constants](../src/lib/constants.ts#L41), [home social section](../src/components/sections/home/HomeSocialFeed.tsx). |
| Remote image hosts | The Next config allows `lh3.googleusercontent.com`; other source data also references external image URLs. | [next.config.ts](../next.config.ts#L10), for example [experiences data](../src/data/experiencesData.ts#L70). |

**Not found:** payment gateway, transactional SMS, file/object storage provider, analytics SDK, CRM, social API, or booking-platform API client. A dependency on `sonner` is declared, but no Sonner import/use was found in `src`; current contact feedback is component state rather than a toast.

## 10. Configuration and Deployment

### Environment variables

| Variable | Use | Evidence |
|---|---|---|
| `RESEND_API_KEY` | Resend credential; required for live email sending. | [`.env.example`](../.env.example#L1), [route](../src/app/api/contact/route.ts#L384) |
| `CONTACT_EMAIL` | Destination for team inquiries. | [`.env.example`](../.env.example#L2), [route](../src/app/api/contact/route.ts#L384) |
| `RESEND_FROM_EMAIL` | Optional sender; route has a Resend onboarding-address default. | [`.env.example`](../.env.example#L3), [route](../src/app/api/contact/route.ts#L386) |
| `SITE_URL` | Validated public origin for canonical, sitemap, and structured URL generation. | [`.env.example`](../.env.example#L6), [siteUrl.ts](../src/lib/siteUrl.ts#L22) |
| `NEXT_PUBLIC_SITE_URL` | Code-supported alternate site-origin input; not listed in `.env.example`. | [siteUrl.ts](../src/lib/siteUrl.ts#L23) |
| `VERCEL_PROJECT_PRODUCTION_URL` | Fallback used for root metadata base if set; not proof of a Vercel deployment. | [layout.tsx](../src/app/layout.tsx#L25) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional shared rate limit; not listed in `.env.example`. | [contactRateLimit.ts](../src/lib/contactRateLimit.ts#L39) |
| `CONTACT_DELIVERY_MODE` | `"mock"` path for deterministic tests; Playwright web server sets it. | [Playwright config](../playwright.config.ts#L28), [contact API](../src/app/api/contact/route.ts#L367) |
| `PORT`, `PLAYWRIGHT_BASE_URL`, `CI` | Test server address and CI-dependent test behavior. | [playwright.config.ts](../playwright.config.ts#L3) |

### Build and deploy

- `npm run build` runs `next build`; `npm run start` runs `next start` ([package.json](../package.json#L5)).
- Next config sets `output: "standalone"` ([next.config.ts](../next.config.ts#L5)).
- Next config also enables component caching and partial prefetching ([next.config.ts](../next.config.ts#L18)), configures a Tailwind CSS Turbopack loader ([line 21](../next.config.ts#L21)), and allows `lh3.googleusercontent.com` as a remote image host ([line 10](../next.config.ts#L10)).
- The Dockerfile uses Node 20 Alpine multi-stage build, installs with `npm ci`, builds the app, copies standalone output, and runs as an unprivileged `nextjs` user on port 3000 ([Dockerfile](../Dockerfile#L3), [build](../Dockerfile#L21), [runtime user](../Dockerfile#L44)).
- `.dockerignore` excludes environment files, tests, docs, reference assets, and local scratch/test artifacts ([.dockerignore](../.dockerignore#L1)).
- No `.github/workflows`, GitLab CI, CircleCI, Docker Compose, Vercel project config, or other CI/CD/deployment-provider manifest was found. Deployment beyond the Docker target remains unconfirmed.
- `package.json` lists runtime and development dependencies; the lockfile is committed. Build/test entry points are documented above.

## 11. Key Design Patterns

1. **Modular monolith:** one Next.js app owns UI, page routing, API handling, and static content.
2. **File-based routing:** route files under `src/app` define pages and API handlers; dynamic destination pages use `[slug]`.
3. **Composition-oriented UI:** pages assemble layout, shared controls, and domain-specific section components rather than implementing every section inline.
4. **Static content modules:** TypeScript types and values encode editorial page data; simple lookup functions resolve destination slugs. This is not a repository pattern backed by persistence.
5. **Client/server validation:** the form uses the same base schema in the browser and a server schema with an email normalization transform ([contactSchema.ts](../src/lib/contactSchema.ts#L13)).
6. **Progressive SEO helpers:** canonical URL and JSON-LD utilities omit hostname-dependent URLs if no valid site origin is configured ([siteUrl.ts](../src/lib/siteUrl.ts#L22), [structuredData.ts](../src/lib/structuredData.ts#L8)).
7. **Containerized standalone runtime:** multi-stage Docker build keeps the runtime image focused on standalone output and static assets.

**Patterns not found:** MVC controller/service/repository tiers, dependency-injection container, event bus, microservices, database-backed domain entities, queue-based email processing, or background workers.

## 12. Improvement Recommendations

Prioritized by visitor/data correctness first, then operational resilience and maintainability.

| Priority | Risk / observation | Specific next change |
|---|---|---|
| **P0 — user data transparency** | The privacy page says inquiry data is not transmitted or received ([privacy/page.tsx:45](../src/app/privacy/page.tsx#L45), [line 51](../src/app/privacy/page.tsx#L51), [line 72](../src/app/privacy/page.tsx#L72)). Current form posts to the API and the API sends data to Resend ([ContactInquiry.tsx:159](../src/components/sections/contact/ContactInquiry.tsx#L159), [route.ts:444](../src/app/api/contact/route.ts#L444)). The page-implementation table also labels the form as a dummy with no API/provider ([page-implementation-status.md:13](./page-implementation-status.md#L13)). | Reconcile the live privacy copy and implementation-status documentation with the actual data path, recipient/provider, handling and retention facts confirmed by the owner. This is a material data-transparency and legal-review issue; do not claim retention/compliance facts the code cannot establish. |
| **P1 — broken destination route** | `/experiences/coconut-tree-hill` is in the test route table and `generateStaticParams`, but absent from `DESTINATION_DETAILS`; local GET returned 404. The route calls `notFound()` when lookup misses ([dynamic route](../src/app/experiences/%5Bslug%5D/page.tsx#L14), [lookup](../src/data/destinationDetailData.ts#L4500), [test catalog](../tests/utils/routes.ts#L24)). | Either provide the typed destination record or remove the unsupported slug from generated parameters, links, and route expectations. Add a test that every generated slug resolves to content and returns 200. |
| **P1 — inaccurate sitemap inventory** | `PUBLIC_ROUTES` repeats `/experiences/mirissa-coastal-promontory` and omits `/experiences/coconut-tree-hill`, despite the comment claiming a verified 22-route inventory ([sitemap.ts:6–32](../src/app/sitemap.ts#L6)). | Correct the list and derive/test it from one canonical route inventory to prevent drift. Ensure each included route resolves and exclude duplicates. |
| **P1 — rate-limit boundary and fallback** | The limiter uses Upstash if available, but on missing config, HTTP failure, invalid response, or exception it falls back to a per-process `Map` ([rateLimit.ts:38–87](../src/lib/contactRateLimit.ts#L38)). This is not shared across replicas and can silently reduce effective protection. Client identification depends on proxy headers being trustworthy ([contactClient.ts:12](../src/lib/contactClient.ts#L12)). | Document/configure the optional Redis variables, add health/metric visibility for which limiter mode is active, and make the fail-open versus fail-closed behavior an explicit deployment decision. Verify the hosting proxy overwrites trusted IP headers. |
| **P1 — contact delivery observability** | Team delivery is synchronous in the request, while the outer catch returns a generic `500` without logging the underlying exception ([route.ts:344–505](../src/app/api/contact/route.ts#L344)). No durable queue or inquiry store exists. | Add safe server-side structured error reporting and delivery monitoring without logging message contents or credentials. If inquiry loss/latency becomes unacceptable, assess a durable queue or persistence layer as a deliberate product decision. |
| **P2 — docs and feature claims drift** | README says booking “calendar sync”/reservation engine and Sonner feedback ([README.md:140–163](../README.md#L140)); code only links to Booking.com and uses inline form status state. Sonner is declared but unused. | Align README's architecture/feature claims with actual outbound handoff and form behavior; remove the unused Sonner dependency if it is not planned. Keep the privacy/implementation docs updated with the same change. |
| **P2 — missing automated delivery checks** | Playwright tests cover route, responsive, contact, accessibility, and motion behavior ([test scripts](../package.json#L10), [route spec](../tests/routes/all-routes.spec.ts#L5)); no CI workflow was found. | Add CI to run lint, type-check/build, and the relevant Playwright suite on pull requests. Add a sitemap uniqueness/coverage assertion and a generated-destination coverage assertion. |
| **P2 — homepage runtime-test media abort** | The desktop route suite failed twice on `/` because the runtime collector saw `net::ERR_ABORTED` for the local home showcase video ([video source](../src/components/sections/home/HomeVideoShowcase.tsx#L63), [failed-request filter](../tests/helpers/runtime.ts#L80)). The filter exempts some aborted RSC/image requests but not media. | Determine whether the browser cancellation is benign under the test's navigation/scroll conditions or indicates a real media-loading defect. If benign, add only a narrow, evidence-based classification; preserve reporting for actual media failures. |
| **P2 — content coupling** | Destination content is a large static TypeScript module and imported directly by route code ([destination data](../src/data/destinationDetailData.ts#L161), [lookup](../src/data/destinationDetailData.ts#L4515)). Editorial changes therefore require code changes and deployment. | Keep this approach while content is code-owned; add lightweight data validation/tests now. Consider a CMS only if non-engineers need independent publishing or content volume/approval needs justify it. |
| **P3 — content asset reliability** | Some content references externally hosted image URLs, while local assets are served from `public/`; behavior and availability differ by source ([experiencesData.ts](../src/data/experiencesData.ts#L70), [public assets](../public)). | Track external image ownership/availability, ensure configured image hosts match actual optimized usage, and prefer controlled local/CDN assets for critical hero imagery. |

### Strengths to retain

- Clear modular page sections and a shared site shell.
- Strong route and viewport test inventory, plus dedicated contact security/validation tests ([contact.spec.ts](../tests/contact/contact.spec.ts#L77)).
- Server-side validation remains in place even when client validation is present; request size, honeypot, rate-limit, HTML escaping, and no-store response behavior are implemented.
- Standalone Docker output and a non-root runtime user are already configured.
- The site avoids claiming an in-house booking/payment flow in the stay-page implementation notes.

### Scalability and security summary

- **Scales well for the current shape:** mostly static content, route-based rendering, and an isolated API endpoint keep the first-party runtime relatively small.
- **Scaling limit:** the in-memory rate limiter is process-local; only a successfully configured Upstash path provides shared rate state. Email is synchronous and depends on Resend availability.
- **Data/security boundary:** no database reduces first-party persistence, but form data is still transmitted to the server and Resend; the privacy copy must say so accurately. Public API validation and abuse controls are useful safeguards, not identity verification.
- **Deployment assumption:** IP-based throttling is only reliable if the deployment's trusted proxy headers are correctly configured. No production host was verified.
- **Content scale:** the current typed-content approach favors code review and type checking; it is less suitable for frequent non-engineer publishing.

### Local verification snapshot

- Captured all 22 routes at a 1440 × 1000 desktop viewport with a scroll pass to reveal animated sections: 21 returned `200`, and `/experiences/coconut-tree-hill` returned `404`. The statuses are recorded in [capture-results.json](./architecture-screenshots/site-routes/capture-results.json).
- Ran `PORT=3001 npm run test:e2e:routes -- --project=desktop-chrome`: **20 passed, 2 failed**. The missing destination route failed its expected-200 assertion. The homepage failed twice because Playwright recorded an aborted request for `/videos/home/see-more-of-noonna-beach/see-more-of-noonna-beach.webm`; see [HomeVideoShowcase.tsx](../src/components/sections/home/HomeVideoShowcase.tsx#L63) and [runtime.ts](../tests/helpers/runtime.ts#L80).
- Verified local links and cited line numbers in this report resolve. No application source was changed as part of this architecture review.

## Appendix A — Route Screenshots

Full-page desktop captures were requested for every user-facing route in the Playwright route inventory. Screenshots are saved under [`docs/architecture-screenshots/site-routes/`](./architecture-screenshots/site-routes). The route `/experiences/coconut-tree-hill` is included to show its current 404 state rather than imply it is implemented.

| Route | Screenshot |
|---|---|
| `/` | [home.jpg](./architecture-screenshots/site-routes/home.jpg) |
| `/stay` | [stay.jpg](./architecture-screenshots/site-routes/stay.jpg) |
| `/experiences` | [experiences.jpg](./architecture-screenshots/site-routes/experiences.jpg) |
| `/experiences/dining` | [dining.jpg](./architecture-screenshots/site-routes/dining.jpg) |
| `/experiences/southern-heritage-coastal-expeditions` | [southern-heritage.jpg](./architecture-screenshots/site-routes/southern-heritage.jpg) |
| `/experiences/midigama-beach` | [midigama-beach.jpg](./architecture-screenshots/site-routes/midigama-beach.jpg) |
| `/experiences/abimanagama-beach` | [abimanagama-beach.jpg](./architecture-screenshots/site-routes/abimanagama-beach.jpg) |
| `/experiences/weligama-beach` | [weligama-beach.jpg](./architecture-screenshots/site-routes/weligama-beach.jpg) |
| `/experiences/ahangama-beach` | [ahangama-beach.jpg](./architecture-screenshots/site-routes/ahangama-beach.jpg) |
| `/experiences/lazy-left-surf-break` | [lazy-left-surf-break.jpg](./architecture-screenshots/site-routes/lazy-left-surf-break.jpg) |
| `/experiences/rams-right-surf-break` | [rams-right-surf-break.jpg](./architecture-screenshots/site-routes/rams-right-surf-break.jpg) |
| `/experiences/awee-coco-secret-pool` | [awee-coco-secret-pool.jpg](./architecture-screenshots/site-routes/awee-coco-secret-pool.jpg) |
| `/experiences/secret-jungle-beach` | [secret-jungle-beach.jpg](./architecture-screenshots/site-routes/secret-jungle-beach.jpg) |
| `/experiences/polhena-beach-coral-reef` | [polhena-beach-coral-reef.jpg](./architecture-screenshots/site-routes/polhena-beach-coral-reef.jpg) |
| `/experiences/secret-beach-mirissa` | [secret-beach-mirissa.jpg](./architecture-screenshots/site-routes/secret-beach-mirissa.jpg) |
| `/experiences/coconut-tree-hill` | [coconut-tree-hill.jpg](./architecture-screenshots/site-routes/coconut-tree-hill.jpg) — currently 404 |
| `/experiences/parrot-rock` | [parrot-rock.jpg](./architecture-screenshots/site-routes/parrot-rock.jpg) |
| `/experiences/mirissa-coastal-promontory` | [mirissa-coastal-promontory.jpg](./architecture-screenshots/site-routes/mirissa-coastal-promontory.jpg) |
| `/gallery` | [gallery.jpg](./architecture-screenshots/site-routes/gallery.jpg) |
| `/contact` | [contact.jpg](./architecture-screenshots/site-routes/contact.jpg) |
| `/privacy` | [privacy.jpg](./architecture-screenshots/site-routes/privacy.jpg) |
| `/terms` | [terms.jpg](./architecture-screenshots/site-routes/terms.jpg) |

The capture run records response status and viewport in [`capture-results.json`](./architecture-screenshots/site-routes/capture-results.json).
