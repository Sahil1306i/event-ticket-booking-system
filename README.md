# Evently — Event Ticket Booking System

Evently is a full-stack Event Ticket Booking System built for the Incubyte TDD hiring assessment. It combines a layered Express + TypeScript + SQLite REST API designed around transactional inventory safety with a responsive React + TypeScript + Tailwind CSS web application.

## Application Preview

| Event Discovery | Ticket Booking |
| :---: | :---: |
| ![Event Discovery](docs/screenshots/03-event-discovery.png) | ![Ticket Booking Dialog](docs/screenshots/05-booking-dialog.png) |

| My Bookings | Admin Dashboard |
| :---: | :---: |
| ![My Bookings](docs/screenshots/07-my-bookings.png) | ![Admin Dashboard](docs/screenshots/09-admin-dashboard.png) |

All 12 live application screenshots (including login, registration, search filters, booking confirmation, cancelled tickets, create-event modal, seat addition, and mobile responsive views) are available in [docs/screenshots/](docs/screenshots/).

---

## Main Features

### Customer Experience
- **Authentication:** User registration and login with client-side validation, password visibility toggle, and session-scoped JWT persistence.
- **Event Discovery & Combinable Search:** Browse upcoming events ordered earliest first (including sold-out events marked clearly with disabled booking controls) and filter dynamically by name, venue, category, date range, and price range in INR.
- **Atomic Ticket Booking:** Select validated ticket quantities, view real-time INR totals calculated in integer paise, confirm bookings against authoritative server inventory, and prevent duplicate in-flight submissions.
- **My Bookings & Cancellation:** View both `CONFIRMED` and `CANCELLED` digital ticket cards with status filtering, preserve historical booking prices, and cancel eligible upcoming bookings with confirmation dialogs and atomic seat restoration.

### Administrator Console
- **Upcoming Event Management:** Dedicated `/admin/events` dashboard protected by client route guards and server-side RBAC.
- **Full Event Lifecycle:** Create upcoming events, full-update metadata/pricing (with server guards against unsafe date/inventory edits once bookings exist), delete unbooked events (`409 Conflict` if any booking exists), and atomically add seats via `/api/events/:id/add-seats`.

---

## Technology Stack

- **Backend:** Node.js (`v22.22.0`), Express (`^4.21.2`), TypeScript (`^5.8.2`), SQLite via `better-sqlite3` (`^11.8.1`), `jsonwebtoken`, `bcrypt`, Zod (`^3.24.2`)
- **Frontend:** React (`^18.3.1`), Vite (`^6.2.0`), TypeScript (`^5.8.2`), Tailwind CSS (`^4.0.9`), React Router (`^7.18.7`), Lucide React
- **Testing & Quality:** Vitest (`3.2.7` backend / `5.1.2` frontend), `@vitest/coverage-v8`, Supertest, React Testing Library, Playwright (`@playwright/test@1.66.0`), ESLint (`^10.17.0`), GitHub Actions

---

## Application Architecture

The backend follows a clean layered architecture (`Routes -> Middleware -> Controller -> Service -> Repository -> SQLite`), keeping Express HTTP details inside controllers, business rules and transactions inside services, and parameterized SQL inside repositories.

```mermaid
flowchart LR
    UI["React SPA (Vite + Tailwind)"] -->|"HTTP JSON + Bearer JWT"| Router["Express Router"]
    Router --> Security["Security Headers, CORS & Rate Limit"]
    Security --> AuthMW["JWT Auth & RBAC Middleware"]
    AuthMW --> Controllers["Controllers (Zod Validation)"]
    Controllers --> Services["Services (Business Rules & Transactions)"]
    Services --> Repos["Repositories (Parameterized SQL)"]
    Repos --> DB[("SQLite DB (WAL + Foreign Keys)")]
    Services --> ErrMW["Centralized Error Handler"]
    ErrMW --> UI
```

### Repository Layout

```text
.
├── .github/workflows/ci.yml      # Automated lint, typecheck, coverage, build & E2E pipeline
├── backend/                      # Express TypeScript API, repositories, services & Vitest suites
├── frontend/                     # React + Vite SPA ("Evently") & RTL/Vitest suites
├── e2e/                          # Playwright E2E seeders, launchers & scenario specs
├── docs/screenshots/             # Live verification screenshots
├── prompts/                      # Original AI conversation export(s)
├── reports/                      # Test & compliance checklists
├── .env.example                  # Sample environment variables (no secrets)
└── playwright.config.ts          # Reproducible E2E harness configuration
```

---

## Database Design

Monetary values (`ticket_price`, `total_price`) are stored as integer paise (`1 INR = 100 paise`) to prevent floating-point rounding drift, and all timestamps are stored in UTC ISO-8601 format. Foreign keys use `ON DELETE RESTRICT` to prevent accidental deletion of referenced events or users.

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : places
    EVENTS ||--o{ BOOKINGS : receives

    USERS {
        integer id PK
        text name
        text email UK "COLLATE NOCASE"
        text password_hash
        text role "USER | ADMIN"
        text created_at "UTC ISO-8601"
    }

    EVENTS {
        integer id PK
        text event_code UK
        text name
        text venue
        text category
        text event_datetime "UTC ISO-8601"
        integer ticket_price "paise >= 0"
        integer available_seats "integer >= 0"
        text created_at "UTC ISO-8601"
        text updated_at "UTC ISO-8601"
    }

    BOOKINGS {
        integer id PK
        integer user_id FK
        integer event_id FK
        integer tickets "integer > 0"
        integer total_price "paise snapshot"
        text booked_at "UTC ISO-8601"
        text status "CONFIRMED | CANCELLED"
    }
```

---

## Business Rules

- **Unique Event Codes:** `eventCode` is trimmed, normalized to uppercase, and enforced unique in both service logic and SQLite (`409 Conflict` on duplicate).
- **Ticket Count Validation:** Requested `tickets` must be a positive safe integer (`>= 1` and `<= availableSeats`); rejected requests leave inventory unchanged.
- **No Past Events:** Events starting at or before the current clock timestamp (`eventDatetime <= now`) cannot be booked (`409 Conflict`).
- **Historical Price Preservation:** `bookings.total_price` snapshots `ticketPrice * tickets` at booking time and stays immutable if an administrator later updates the event's ticket price.
- **Owner-Only Cancellation:** Only the booking creator (never another user or administrator) may cancel a booking (`403 Forbidden`), and only once before the event starts (`409 Conflict` if already `CANCELLED` or started). Cancellation updates status to `CANCELLED`, restores seats atomically, and retains the record.
- **Safe Inventory Updates:** Once an event has bookings, `PUT /api/events/:id` rejects unsafe schedule or direct seat-count replacements (`409 Conflict`). Additional inventory uses `POST /api/events/:id/add-seats`, which verifies `available_seats + confirmed_tickets + seats <= Number.MAX_SAFE_INTEGER`.

---

## API Endpoint Reference

Successful responses follow `{ "success": true, "data": { ... } }` (except `204 No Content` on event deletion and `/health`); errors return `{ "success": false, "message": "..." }`.

| Method | Endpoint | Auth / Role | Request / Query | Status Codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | `{ name, email, password }` | `201`, `400`, `409`, `429` |
| `POST` | `/api/auth/login` | Public | `{ email, password }` | `200`, `400`, `401`, `429` |
| `POST` | `/api/events` | `ADMIN` | `{ eventCode, name, venue, category, eventDatetime, ticketPrice, availableSeats }` | `201`, `400`, `401`, `403`, `409` |
| `GET` | `/api/events` | Authenticated | Upcoming events sorted by `eventDatetime ASC` | `200`, `401` |
| `GET` | `/api/events/search` | Authenticated | Optional: `name`, `venue`, `category`, `startDate`, `endDate`, `minPrice`, `maxPrice` | `200`, `400`, `401` |
| `PUT` | `/api/events/:id` | `ADMIN` | Full event payload (same schema as `POST /api/events`) | `200`, `400`, `401`, `403`, `404`, `409` |
| `DELETE` | `/api/events/:id` | `ADMIN` | Path `:id` (blocked if any bookings exist) | `204`, `400`, `401`, `403`, `404`, `409` |
| `POST` | `/api/events/:id/book` | Authenticated | `{ tickets }` (positive safe integer) | `201`, `400`, `401`, `404`, `409` |
| `POST` | `/api/events/:id/add-seats` | `ADMIN` | `{ seats }` (positive safe integer) | `200`, `400`, `401`, `403`, `404`, `409` |
| `GET` | `/api/bookings/me` | Authenticated | Returns `CONFIRMED` & `CANCELLED` bookings with `event` & `canCancel` | `200`, `401` |
| `POST` | `/api/bookings/:id/cancel` | Owner | Path `:id` | `200`, `400`, `401`, `403`, `404`, `409` |

---

## Transactions & Concurrency Protection

All state-changing booking, cancellation, and inventory operations run inside `better-sqlite3` `.immediate()` transactions (`BEGIN IMMEDIATE`), acquiring the SQLite write lock before reading dependent inventory state. Connections enable `journal_mode = WAL` and `busy_timeout = 5000`.

```mermaid
sequenceDiagram
    autonumber
    participant Client
    participant Service as BookingService
    participant DB as SQLite (BEGIN IMMEDIATE)

    Client->>Service: POST /api/events/:id/book { tickets }
    Service->>DB: Begin IMMEDIATE transaction
    Service->>DB: SELECT event WHERE id = ?
    alt Missing / Started / Insufficient seats
        DB-->>Service: Validation or conflict
        Service-->>Client: 404 Not Found or 409 Conflict (Rollback)
    else Eligible
        Service->>DB: UPDATE events SET available_seats = available_seats - ? WHERE id = ? AND available_seats >= ? AND event_datetime > ?
        Service->>DB: INSERT INTO bookings (status = 'CONFIRMED')
        alt Insert fails
            DB-->>Service: Error triggers automatic ROLLBACK
        else Both succeed
            DB-->>Service: COMMIT
            Service-->>Client: 201 Created { booking }
        end
    end
```

---

## Local Setup & Running the Application

### Prerequisites
- Node.js `v22+` and npm (`v10+`)
- Git
- Chromium (installed via `npx playwright install chromium` for running end-to-end tests)

### 1. Environment Configuration
Create `backend/.env` based on [.env.example](.env.example):

```env
PORT=3000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173
DATABASE_PATH=./data/events.db
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=24h
ADMIN_NAME=System Administrator
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace-with-a-strong-password
```

Optionally set `VITE_API_BASE_URL=http://localhost:3000/api` in `frontend/.env` (defaults to `http://localhost:3000/api`).

### 2. Install Dependencies & Seed Data

```bash
# Install backend and frontend packages
cd backend && npm ci
cd ../frontend && npm ci

# Create initial administrator (idempotent; never promotes an existing USER)
cd ../backend
npm run seed:admin

# Optional: seed 11 realistic upcoming demo events (+ admin if env vars set)
npm run seed:demo
```

### 3. Start Backend & Frontend

```bash
# Terminal 1: Start Express API (http://localhost:3000)
cd backend
npm run dev
# Or production build: npm run build && npm start

# Terminal 2: Start Vite frontend (http://localhost:5173)
cd frontend
npm run dev
```

---

## Testing, Coverage & CI Verification

### Commands

```bash
# Backend checks & coverage
cd backend
npm run lint
npm run typecheck
npm run test:coverage
npm run build

# Frontend checks & coverage
cd ../frontend
npm run lint
npm run typecheck
npm run test:coverage
npm run build

# End-to-end Playwright suite (from repository root; uses isolated ./backend/data/e2e-test.db)
cd ..
npm ci
npx playwright install chromium
npm run test:e2e
npx playwright show-report
```

### Latest Verified Results (2026-12-13)

- **Backend (`vitest` `3.2.7`):** **21 files, 127/127 passed** (`90.45%` statements, `87.00%` branches, `93.63%` functions, `90.45%` lines) — includes `worker_threads` concurrency tests, SQLite trigger rollback verification, and API security hardening checks.
- **Frontend (`vitest` `5.1.2` + React Testing Library):** **8 files, 33/33 passed** (`84.55%` statements, `77.17%` branches, `82.37%` functions, `86.55%` lines).
- **Playwright E2E (`@playwright/test@1.66.0`):** **2 files, 6/6 scenarios passed** covering customer journeys, admin CRUD/seats, authorization boundaries, sold-out states, cancellation restrictions, and desktop/mobile responsiveness.
- **Static Checks & Builds:** `eslint` (`0` errors, `0` warnings), `tsc --noEmit` / `tsc -b --noEmit`, and production builds pass in both packages.
- **GitHub Actions (`.github/workflows/ci.yml`):** Verified passing on `ubuntu-latest` / Node `22` (runs `49106091925` and `49106466512`), executing lint, typecheck, coverage, builds, and Playwright E2E and uploading report artifacts.

Detailed breakdowns and reproduction instructions are available in [reports/TEST_REPORT.md](reports/TEST_REPORT.md) and [reports/ASSESSMENT_CHECKLIST.md](reports/ASSESSMENT_CHECKLIST.md).

---

## TDD Development Approach

Business logic and security fixes follow strict **Red-Green-Refactor** cycles preserved in chronological Git history:
1. Write failing tests (`test:` RED commit) targeting expected behavior before production code exists.
2. Implement the minimal clean solution (`feat:` / `fix:` GREEN commit) using isolated SQLite databases.
3. Refactor and style iteratively without rewriting or squashing development history.

---

## Security Considerations & Known Limitations

- **API Hardening:** `x-powered-by` disabled; responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`; CORS restricted via `CORS_ORIGIN`; JSON body size capped at `100kb` (`413`); invalid JSON returns `400`; unknown routes return JSON `404`; JWT authentication verifies persisted user existence and authoritative DB role.
- **In-Memory Rate Limiter Limitation:** `/api/auth/register` and `/api/auth/login` use a lightweight in-memory per-IP fixed-window rate limiter (`60` requests per `15` minutes). Suitable for a single Node server instance; horizontal scaling would require a shared store such as Redis.
- **Token Storage (`sessionStorage`) Limitation:** For this assessment, the JWT is kept in `window.sessionStorage` to remain tab-scoped without cross-tab leakage, which means JavaScript on the origin could access it if an XSS vulnerability occurred. Production deployments should issue `HttpOnly`, `Secure`, `SameSite` cookies paired with CSRF protection.
- **Upcoming-Only Dashboard:** Matches `GET /api/events` semantics by listing upcoming events only.

---

## My AI Usage

This project used two AI tools in complementary roles under candidate direction and decision-making control:

### ChatGPT
- Interpreting the assessment requirements and constraints.
- Recommending the technology stack (`Node.js`/`Express`/`TypeScript`/`better-sqlite3` + `React`/`Vite`/`Tailwind`) and Spring Boot–inspired layered architecture (`Routes -> Middleware -> Controller -> Service -> Repository -> Database`).
- Planning implementation phases across database, authentication, event management, bookings/cancellations, frontend UI, and QA/submission readiness.
- Designing business rules and transaction strategies (paise representation, UTC timestamps, `BEGIN IMMEDIATE`, guarded SQL inventory/cancellation updates).
- Identifying edge cases (safe integer bounds, `addSeats` capacity accounting for confirmed bookings, SQL `LIKE` wildcard escaping, stale search responses, dialog focus trapping).
- Preparing structured development prompts for each phase.
- Reviewing Antigravity's phase completion reports.
- Planning testing, coverage targets, security checks, E2E scenarios, and final submission verification.

### Antigravity
- Implementing the specified architecture across backend and frontend workspaces.
- Writing and executing automated unit, integration, `worker_threads` concurrency, and Playwright E2E tests.
- Developing backend REST endpoints, repositories, services, validators, middleware, seed scripts, and the React Evently SPA.
- Debugging implementation issues (TypeScript/ESLint errors, SQLite lock/trigger behavior, datetime modal spacing, Playwright assertions, GitHub path/line redaction).
- Executing RED-GREEN-REFACTOR TDD cycles and maintaining incremental Git commits and pushes.
- Performing browser verification and capturing live application screenshots in [docs/screenshots/](docs/screenshots/).
- Configuring Vitest coverage, ESLint, and the GitHub Actions CI workflow.
- Preparing technical documentation, [reports/TEST_REPORT.md](reports/TEST_REPORT.md), and [reports/ASSESSMENT_CHECKLIST.md](reports/ASSESSMENT_CHECKLIST.md).

### How the Tools Worked Together
Development followed an iterative loop: ChatGPT translated assessment goals and candidate architectural preferences into phased specifications, edge-case checklists, and review criteria; Antigravity executed each RED-GREEN-REFACTOR cycle against real local files, SQLite databases, Vite builds, browsers, and CI runners, producing test outputs and artifacts that were then reviewed before moving to the next phase.

### Candidate Personal Reflection
During the assessment, I used both ChatGPT and Antigravity as supplementary AI systems for development. ChatGPT allowed me to understand the assessment requirements, assess architectural solutions, find edge cases and split the project into phases of development. Antigravity was helpful with implementing the designed functionality, conducting tests, debugging and managing Git.

The development process was incrementally managed by providing instructions for implementation, assessing the progress reports and requiring additional verification before moving to the next phase.

Instead of just assessing the functionality of the application based on how it works, we focused on automated testing, maintaining database consistency, transactions, security and reproducibility of the results. The special attention was paid to preventing overbooking of seats due to booking concurrency and restoring seats after cancelations.

The exercise showed how AI could assist in many stages of the software development life cycle – from planning and implementing to testing and documenting. It also highlighted the importance of verifying the work done by AI through testing, version control and reproducibility.
