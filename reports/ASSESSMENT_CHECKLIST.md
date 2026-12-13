# Incubyte Assessment Compliance Checklist

**Source Specification:** `Event Ticket Booking System Incubyte Assessment.pdf`  
**Audit Date:** 2026-12-13  
**Repository:** `https://github.com/Sahil1306i/event-ticket-booking-system` (`master`)

Status legend:
- **PASS**: Implemented, verified by automated tests or direct inspection, and ready.
- **PARTIAL**: Implemented or verified with an explicitly documented gap or pending user-supplied item.
- **FAIL**: Missing or non-compliant.

---

## 1. Backend API & Persistence Requirements

| Requirement | Status | Source Files | Tests & Evidence |
| :--- | :---: | :--- | :--- |
| Node.js / TypeScript + Express API | **PASS** | `backend/src/app.ts`, `backend/src/server.ts`, `backend/tsconfig.json` | `backend` `tsc --noEmit`, `tsc` build, `app.test.ts` |
| Persistent database (SQLite via `better-sqlite3`, no in-memory app DB) | **PASS** | `backend/src/database/index.ts`, `backend/src/database/schema.ts` | `backend/tests/database.test.ts` (11 tests); WAL mode, `PRAGMA foreign_keys = ON`, CHECK constraints & indexes |
| User registration (`POST /api/auth/register`) | **PASS** | `backend/src/routes/authRoutes.ts`, `authController.ts`, `authService.ts`, `userRepository.ts`, `authValidator.ts` | `backend/tests/auth.register.test.ts` (8 tests); bcrypt 12 rounds, 72-byte cap, case-insensitive 409 conflict, role forced to `USER` |
| User login (`POST /api/auth/login`) | **PASS** | `backend/src/routes/authRoutes.ts`, `authController.ts`, `authService.ts`, `models/auth.ts` | `backend/tests/auth.login.test.ts` (5 tests); HS256 JWT (24h expiry), requires `JWT_SECRET`, generic 401 message |
| Token-based authentication & RBAC middleware | **PASS** | `backend/src/middleware/authMiddleware.ts`, `roleMiddleware.ts`, `types/express.d.ts` | `backend/tests/auth.middleware.test.ts` (10 tests), `security.test.ts`; validates Bearer token, claims, DB user existence & role (`401`/`403`) |
| Administrator creation (`seed:admin`) | **PASS** | `backend/src/scripts/seedAdmin.ts`, `services/adminSeedService.ts` | `backend/tests/adminSeed.test.ts` (5 tests); idempotent, refuses silent USER promotion |
| `POST /api/events` (Admin only) | **PASS** | `backend/src/routes/eventRoutes.ts`, `eventController.ts`, `eventService.ts`, `eventValidator.ts`, `eventRepository.ts` | `backend/tests/events.create.test.ts` (11 tests) |
| `GET /api/events` (Protected, upcoming ordered earliest first) | **PASS** | `backend/src/routes/eventRoutes.ts`, `eventController.ts`, `eventService.ts`, `eventRepository.ts` | `backend/tests/events.list.test.ts` (3 tests) |
| `GET /api/events/search` (name, venue, category, date range, price range) | **PASS** | `backend/src/routes/eventRoutes.ts`, `eventController.ts`, `eventService.ts`, `eventValidator.ts`, `eventRepository.ts` | `backend/tests/events.search.test.ts` (11 tests); wildcard escaping, combinable filters |
| `PUT /api/events/:id` (Admin only) | **PASS** | `backend/src/routes/eventRoutes.ts`, `eventController.ts`, `eventService.ts`, `eventRepository.ts` | `backend/tests/events.update.test.ts` (8 tests); rejects unsafe seat/date changes when bookings exist |
| `DELETE /api/events/:id` (Admin only) | **PASS** | `backend/src/routes/eventRoutes.ts`, `eventController.ts`, `eventService.ts`, `eventRepository.ts` | `backend/tests/events.delete.test.ts` (6 tests); `409` if confirmed/cancelled bookings exist, `ON DELETE RESTRICT` |
| `POST /api/events/:id/book` (Protected) | **PASS** | `backend/src/routes/eventRoutes.ts`, `bookingController.ts`, `bookingService.ts`, `bookingRepository.ts`, `bookingValidator.ts` | `backend/tests/bookings.create.test.ts`, `bookings.validation.test.ts`, `bookings.concurrency.test.ts` (14 tests total) |
| `POST /api/events/:id/add-seats` (Admin only) | **PASS** | `backend/src/routes/eventRoutes.ts`, `eventController.ts`, `eventService.ts`, `eventRepository.ts` | `backend/tests/events.addSeats.test.ts` (7 tests) + `bookings.cancelConcurrency.test.ts` capacity guard |
| `GET /api/bookings/me` (Protected) | **PASS** | `backend/src/routes/bookingRoutes.ts`, `bookingController.ts`, `bookingService.ts`, `bookingRepository.ts` | `backend/tests/bookings.history.test.ts` (4 tests); SQL `INNER JOIN`, derived `canCancel` |
| `POST /api/bookings/:id/cancel` (Protected, owner-only) | **PASS** | `backend/src/routes/bookingRoutes.ts`, `bookingController.ts`, `bookingService.ts`, `bookingRepository.ts` | `backend/tests/bookings.cancel.test.ts`, `bookings.cancelValidation.test.ts`, `bookings.cancelConcurrency.test.ts` (15 tests total) |
| Malformed & oversized JSON handling + API security hardening | **PASS** | `backend/src/middleware/errorHandler.ts`, `rateLimit.ts`, `securityHeaders.ts`, `app.ts` | `backend/tests/security.test.ts` (6 tests) |

---

## 2. Core Business Rules

| Business Rule | Status | Enforcement Layer | Verification |
| :--- | :---: | :--- | :--- |
| Unique event code (case-normalized uppercase, create & update) | **PASS** | `eventValidator.ts`, `eventService.ts`, `eventRepository.ts`, `events.event_code UNIQUE` | `events.create.test.ts`, `events.update.test.ts` |
| Whole-number ticket count (`>= 1` and `<= availableSeats`), failed requests do not change seats | **PASS** | `bookingValidator.ts`, `bookingService.ts`, guarded SQL `UPDATE` in `eventRepository.ts` | `bookings.validation.test.ts`, `bookings.concurrency.test.ts` |
| No booking for past events (`eventDatetime <= now` rejected) | **PASS** | `bookingService.ts`, `eventRepository.ts` (`AND event_datetime > ?`) | `bookings.validation.test.ts`, `bookings.concurrency.test.ts` |
| Complete booking record (`user`, `event`, `tickets`, `totalPrice`, `bookedAt`, `status`) | **PASS** | `schema.ts` (`bookings`), `bookingService.ts`, `bookingRepository.ts` | `bookings.create.test.ts`, `bookings.history.test.ts` |
| Historical booking price preservation on subsequent event price edits | **PASS** | Stored `bookings.total_price` snapshot at booking time | `bookings.concurrency.test.ts`, `bookings.history.test.ts` |
| Owner-only cancellation (`403` for non-owners including admins) | **PASS** | `bookingService.ts` (`booking.userId !== userId`) + guarded `WHERE user_id = ?` | `bookings.cancelValidation.test.ts`, Playwright Scenario 5 |
| Cancellation only before event starts & never twice; seats restored atomically | **PASS** | `bookingService.ts`, `bookingRepository.ts` (`status = 'CONFIRMED'`), `eventRepository.ts`, `runImmediateTransaction` | `bookings.cancel.test.ts`, `bookings.cancelValidation.test.ts`, `bookings.cancelConcurrency.test.ts` |

---

## 3. Frontend Application Requirements (`Evently`)

| Requirement | Status | Source Files | Verification |
| :--- | :---: | :--- | :--- |
| React, HTML5, CSS3, Tailwind CSS SPA | **PASS** | `frontend/package.json`, `index.html`, `src/index.css`, `src/App.tsx` | `npm run typecheck`, `npm run build` |
| User registration & login forms | **PASS** | `frontend/src/pages/LoginPage.tsx`, `RegisterPage.tsx`, `context/AuthContext.tsx` | `frontend/src/tests/auth.test.tsx`, `routes.test.tsx`, Playwright Scenario 1 |
| Upcoming events dashboard | **PASS** | `frontend/src/pages/EventsPage.tsx`, `components/events/EventCard.tsx` | `frontend/src/tests/events.test.tsx`, Playwright Scenarios 1, 4, 6 |
| Search & filter functionality | **PASS** | `frontend/src/components/events/EventFiltersBar.tsx`, `EventsPage.tsx`, `eventService.ts` | `frontend/src/tests/events.test.tsx`, Playwright Scenario 1 |
| Booking dialog + disabled controls for sold-out / started events | **PASS** | `frontend/src/components/events/EventCard.tsx`, `components/bookings/BookTicketsModal.tsx`, `ui/Modal.tsx` | `bookingDialog.test.tsx`, `events.test.tsx`, `modalAccessibility.test.tsx`, Playwright Scenarios 1, 4 |
| My Bookings page + Cancel confirmation | **PASS** | `frontend/src/pages/MyBookingsPage.tsx`, `components/bookings/TicketCard.tsx`, `ui/ConfirmDialog.tsx` | `myBookings.test.tsx`, Playwright Scenarios 1, 5 |
| Admin UI (create, update, delete events, add seats) | **PASS** | `frontend/src/pages/AdminEventsPage.tsx`, `components/admin/EventFormModal.tsx`, `AddSeatsModal.tsx`, `auth/AdminRoute.tsx` | `adminEvents.test.tsx`, `routes.test.tsx`, Playwright Scenarios 2, 3 |
| Responsive layout across desktop and mobile | **PASS** | `Navbar.tsx`, `AppLayout.tsx`, `EventsPage.tsx`, `MyBookingsPage.tsx`, `AdminEventsPage.tsx` | Playwright Scenario 6 (`1280x800` & `390x844` zero overflow), `docs/screenshots/12-mobile-view.png` |

---

## 4. Process, AI Transparency & Submission Deliverables

| Deliverable / Guideline | Status | Evidence & Notes |
| :--- | :---: | :--- |
| Genuine Red-Green-Refactor TDD commit history | **PASS** | Chronological `test:` (RED) -> `feat:`/`fix:` (GREEN) commits throughout Git history without squashing or backdating. |
| AI co-author trailers on AI-assisted commits | **PARTIAL** | All commits include `Co-authored-by: Antigravity <AI@users.noreply.github.com>`. From commit `b74c12e` onward, commits include both `Antigravity` and `ChatGPT` trailers; the first 36 commits (`05d5607`..`7df7fd3`) lacked the `ChatGPT` trailer and were intentionally not rewritten to preserve genuine history. |
| Comprehensive `README.md` (setup, stack, architecture, endpoints, screenshots) | **PASS** | Root `README.md` covers architecture, DB schema, rules, API reference, setup, tests, CI, and screenshots. |
| Mandatory `## My AI Usage` section in `README.md` | **PARTIAL** | `## My AI Usage` documents exact ChatGPT & Antigravity workflows and roles; candidate's personal reflection section is clearly left marked as pending user input rather than fabricated. |
| Actual application screenshots | **PASS** | 12 live screenshots stored in `docs/screenshots/01-login.png` through `12-mobile-view.png` (`10-create-event.png` recaptured after modal layout fix). |
| Test report (`reports/TEST_REPORT.md`) | **PASS** | Verified metrics (Backend 127, Frontend 33, Playwright E2E 6), coverage summaries, concurrency/security verification, CI runs, and commands. |
| Complete AI chat history in `prompts/` | **PARTIAL** | Complete Antigravity transcript (`prompts/conversation_transcript.jsonl`, starting from `step_index: 0`) is committed with only permitted redactions. **ChatGPT conversation export / share link is pending candidate provision.** |
| Fresh repository & non-reused codebase | **PASS** | Initialized specifically for this assessment (`05d5607`, `2026-12-13 11:31:11 +0530`), verified independent of other katas. |
| Historical repository privacy & hygiene | **PARTIAL** | Zero DB files, `.env` files, private keys, or GitHub PATs in history. `HEAD` redacts personal email & local paths cleanly; however, Git commit author metadata uses the user's configured email, and 2 historical transcript revisions (`c531e71`, `785d0a1`) retain that email text before `83daf04` redacted it. |
| Submission mechanism (Public GitHub link OR `.bundle`) | **PARTIAL** | Kept `PRIVATE` (`https://github.com/Sahil1306i/event-ticket-booking-system`) without deployment or bundle generation yet, awaiting final user review, ChatGPT export, and personal reflection. |
