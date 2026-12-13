# Event Ticket Booking System

Incubyte TDD hiring assessment project.

## Tech Stack

- **Backend:** Node.js, Express, TypeScript, SQLite (`better-sqlite3`), JWT, `bcrypt`, Zod
- **Frontend:** React, Vite, TypeScript, Tailwind CSS, React Router, Lucide React
- **Testing:** Vitest, Supertest, React Testing Library

## Project Structure

```text
.
├── backend/         # Express TypeScript API server & tests
├── frontend/        # React Vite TypeScript + Tailwind CSS UI
├── prompts/         # AI prompt logs
├── reports/         # Test and assessment reports
└── docs/screenshots/# UI and verification screenshots
```

## Setup

### Backend
```bash
cd backend
npm install
npm run build
npm test
```

### Creating an Administrator

Administrator accounts are never created through public registration. Use the explicit seed command instead:

1. Configure `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` (minimum 8 characters, maximum 72 bytes) in your `.env` file or environment (see `.env.example`).
2. Run the seed command from `backend/`:
   ```bash
   npm run seed:admin
   ```

The command is idempotent:
- If an `ADMIN` with `ADMIN_EMAIL` already exists, it exits safely without overwriting the existing password.
- If a regular `USER` already exists with `ADMIN_EMAIL`, it refuses to silently promote the account.

### Seeding Demonstration Events

To populate 11 realistic upcoming demo events across `Music`, `Technology`, `Sports`, `Theatre`, `Workshops`, and `Business` (including a sold-out event and a free event) and optionally seed the configured administrator:

```bash
cd backend
npm run seed:demo
```

The script generates future dates relative to the execution date and is idempotent—existing events and their seat inventory are never overwritten on repeated runs.

### Frontend (`Evently`)

1. Configure `VITE_API_BASE_URL` (defaults to `http://localhost:3000/api` — see `.env.example`).
2. Install, verify, and run from `frontend/`:
```bash
cd frontend
npm install
npm test
npm run typecheck
npm run build
npm run dev
```

#### Token Storage Security Note
For this assessment, the JWT and safe user profile are persisted in `window.sessionStorage` so sessions stay scoped to the active browser tab. Because `sessionStorage` (like `localStorage`) is accessible to JavaScript running on the same origin, any XSS vulnerability could expose the token; in a production deployment, `HttpOnly`, `Secure`, `SameSite` cookies paired with CSRF protection are preferable.

## Event Management & Search API

All event endpoints require a valid `Authorization: Bearer <token>` header.

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `POST` | `/api/events` | `ADMIN` | Create a new event (`201 Created`) |
| `GET` | `/api/events` | `USER` / `ADMIN` | List upcoming events ordered earliest first |
| `GET` | `/api/events/search` | `USER` / `ADMIN` | Search upcoming events with combinable filters |
| `PUT` | `/api/events/:id` | `ADMIN` | Full-update an event |
| `DELETE` | `/api/events/:id` | `ADMIN` | Delete an unbooked event (`204 No Content`) |

### Create / Update Request Body (`POST /api/events`, `PUT /api/events/:id`)

```json
{
  "eventCode": "EVT-2026-01",
  "name": "Tech Summit 2026",
  "venue": "Bengaluru Convention Center",
  "category": "Technology",
  "eventDatetime": "2026-12-25T18:30:00+05:30",
  "ticketPrice": 49900,
  "availableSeats": 150
}
```

### Search Query Parameters (`GET /api/events/search`)

All parameters are optional and combinable (`AND`):
- `name`: case-insensitive partial match (SQL `LIKE` wildcards escaped)
- `venue`: case-insensitive partial match (SQL `LIKE` wildcards escaped)
- `category`: case-insensitive category match
- `startDate` / `endDate`: `YYYY-MM-DD` or ISO-8601 datetime with timezone (`startDate <= endDate`)
- `minPrice` / `maxPrice`: non-negative integer paise (`0` supported, `minPrice <= maxPrice`)

### Key Design Decisions
- **Monetary values & timestamps**: `ticketPrice` is stored and exchanged in integer paise; `eventDatetime` requires an explicit timezone and is normalized to UTC ISO-8601.
- **Event codes & categories**: `eventCode` is trimmed, normalized to uppercase, and enforced unique in both service and SQLite; `category` accepts arbitrary non-empty strings.
- **Upcoming visibility**: `GET /api/events` and `GET /api/events/search` return upcoming events (`eventDatetime > now`), including sold-out events (`availableSeats === 0`), ordered earliest first.
- **Booking history safety**:
  - `PUT /api/events/:id` uses full-update semantics; once bookings exist, unsafe changes to `eventDatetime` or `availableSeats` are rejected with `409 Conflict`, while metadata/price updates preserve historical `bookings.total_price`.
  - `DELETE /api/events/:id` rejects deletion with `409 Conflict` if any booking (confirmed or cancelled) references the event, backed by SQLite `ON DELETE RESTRICT`.

## Ticket Booking & Seat Management API

All booking and seat management endpoints require `Authorization: Bearer <token>`.

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `POST` | `/api/events/:id/book` | `USER` / `ADMIN` | Book tickets atomically (`201 Created`) |
| `POST` | `/api/events/:id/add-seats` | `ADMIN` | Atomically add seat inventory (`200 OK`) |
| `GET` | `/api/bookings/me` | `USER` / `ADMIN` | Get authenticated user's booking history (`200 OK`) |
| `POST` | `/api/bookings/:id/cancel` | `Owner` (`USER` / `ADMIN`) | Cancel a confirmed upcoming booking (`200 OK`) |

### Book Tickets (`POST /api/events/:id/book`)

```json
// Request
{
  "tickets": 2
}

// 201 Created
{
  "success": true,
  "data": {
    "booking": {
      "id": 1,
      "userId": 2,
      "eventId": 1,
      "tickets": 2,
      "totalPrice": 99800,
      "bookedAt": "2026-12-15T12:00:00.000Z",
      "status": "CONFIRMED"
    }
  }
}
```

### Add Seats (`POST /api/events/:id/add-seats` — Admin)

```json
// Request
{
  "seats": 50
}

// 200 OK
{
  "success": true,
  "data": {
    "event": {
      "id": 1,
      "eventCode": "EVT-2026-01",
      "name": "Tech Summit 2026",
      "venue": "Bengaluru Convention Center",
      "category": "Technology",
      "eventDatetime": "2026-12-25T13:00:00.000Z",
      "ticketPrice": 49900,
      "availableSeats": 200,
      "createdAt": "2026-12-13T06:40:00.000Z",
      "updatedAt": "2026-12-15T12:00:00.000Z"
    }
  }
}
```

### Business Rules, Transactions & Concurrency Protection
- **Monetary values**: All prices (`ticketPrice`, `totalPrice`) are stored and calculated in integer paise. Requests producing a `totalPrice` or seat sum beyond `Number.MAX_SAFE_INTEGER` are rejected with `400 Bad Request`.
- **Booking validation & timing**: `tickets` must be a positive safe integer (`.strict()` rejects unknown fields). Bookings for past events or events starting exactly at the current timestamp (`eventDatetime <= now`) are rejected with `409 Conflict`. `userId` is always taken from the verified JWT.
- **Booking history (`GET /api/bookings/me`)**: Uses a single parameterized SQL `INNER JOIN` with `events`, returning both `CONFIRMED` and `CANCELLED` bookings ordered by `bookedAt DESC, id DESC`. Includes nested event details (`eventCode`, `name`, `venue`, `category`, `eventDatetime`), preserves historical `totalPrice`, and computes `canCancel` dynamically (`status === 'CONFIRMED' && eventDatetime > now`).
- **Booking cancellation (`POST /api/bookings/:id/cancel`)**: Requires ownership (`403 Forbidden` for any non-owner, including `ADMIN` users), rejects already-cancelled bookings (`409`), rejects cancellations at or after event start (`409`), marks `status = 'CANCELLED'` via guarded `UPDATE bookings SET status = 'CANCELLED' WHERE id = ? AND user_id = ? AND status = 'CONFIRMED'`, atomically restores the exact ticket count to `events.available_seats`, updates `events.updated_at`, and preserves booking records without deleting them.
- **Transaction design (`BEGIN IMMEDIATE`)**: `bookEvent`, `cancelBooking`, `addSeats`, `updateEvent`, and `deleteEvent` execute inside `better-sqlite3` `.immediate()` transactions (`runImmediateTransaction`). This acquires the SQLite write lock before dependent reads, preventing `DEFERRED` lock-upgrade deadlocks (`SQLITE_BUSY`) and stale read-modify-write overwrites.
- **Atomic SQL updates & rollback**:
  - Seat deduction uses `UPDATE events SET available_seats = available_seats - ?, updated_at = ? WHERE id = ? AND available_seats >= ? AND event_datetime > ?` and verifies `changes === 1` before inserting the booking. Any booking insertion failure rolls back the entire transaction.
  - Seat restoration and seat addition use `UPDATE events SET available_seats = available_seats + ?, updated_at = ? WHERE id = ? AND available_seats <= ?` inside `IMMEDIATE` transactions. Any failure rolls back the booking status update and inventory change together.
  - `addSeats` accounts for `available_seats + outstanding CONFIRMED tickets + seats <= Number.MAX_SAFE_INTEGER` so future legitimate cancellations can never overflow safe integers.
  - Persistent SQLite connections configure `journal_mode = WAL` and `busy_timeout = 5000`.
- **Historical price preservation**: `bookings.total_price` captures `ticketPrice * tickets` at booking time and remains unaffected by later event price updates.
- **Error status codes**: `400` (validation/ID/safe-integer overflow), `401` (missing/invalid JWT), `403` (non-admin on admin endpoint, or non-owner cancelling a booking), `404` (event or booking not found), `409` (insufficient seats, sold-out, started event, already cancelled, booking conflict), `503` (`SQLITE_BUSY` contention timeout).

### My Bookings (`GET /api/bookings/me`)

```json
// 200 OK
{
  "success": true,
  "data": {
    "bookings": [
      {
        "id": 1,
        "userId": 2,
        "eventId": 1,
        "tickets": 2,
        "totalPrice": 99800,
        "bookedAt": "2026-12-15T12:00:00.000Z",
        "status": "CONFIRMED",
        "canCancel": true,
        "event": {
          "eventCode": "EVT-2026-01",
          "name": "Tech Summit 2026",
          "venue": "Bengaluru Convention Center",
          "category": "Technology",
          "eventDatetime": "2026-12-25T13:00:00.000Z"
        }
      }
    ]
  }
}
```

### Cancel Booking (`POST /api/bookings/:id/cancel`)

```json
// 200 OK
{
  "success": true,
  "data": {
    "booking": {
      "id": 1,
      "userId": 2,
      "eventId": 1,
      "tickets": 2,
      "totalPrice": 99800,
      "bookedAt": "2026-12-15T12:00:00.000Z",
      "status": "CANCELLED"
    }
  }
}
```

## Application Screenshots

All screenshots below were captured from the live Evently frontend running against the Express + SQLite backend with seeded demonstration data:

- [Login](docs/screenshots/01-login.png)
- [Registration](docs/screenshots/02-registration.png)
- [Event Discovery](docs/screenshots/03-event-discovery.png)
- [Event Search & Filters](docs/screenshots/04-event-filters.png)
- [Ticket Booking Dialog](docs/screenshots/05-booking-dialog.png)
- [Booking Confirmation](docs/screenshots/06-booking-confirmation.png)
- [My Bookings](docs/screenshots/07-my-bookings.png)
- [Cancelled Booking](docs/screenshots/08-cancelled-booking.png)
- [Admin Dashboard](docs/screenshots/09-admin-dashboard.png)
- [Create Event Modal](docs/screenshots/10-create-event.png)
- [Add Seats Modal](docs/screenshots/11-add-seats.png)
- [Mobile Responsive View](docs/screenshots/12-mobile-view.png)

## Quality, Security & Testing

- **Security Hardening:** API responses disable `x-powered-by`, include standard security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`), restrict CORS via `CORS_ORIGIN`, enforce `100kb` JSON body limits (`413`), return JSON `400`/`404` errors, validate JWT users against persisted DB rows, and rate-limit `/api/auth/*` with an in-memory per-IP fixed-window limiter (single-instance limitation; horizontal scaling would require a shared store).
- **Testing & Coverage:** See [reports/TEST_REPORT.md](reports/TEST_REPORT.md) for backend (`vitest`), frontend (`vitest` + React Testing Library), and reproducible Playwright E2E (`npm run test:e2e`) verification details, coverage statistics, and reproduction commands.
- **CI Pipeline:** `.github/workflows/ci.yml` automatically runs linting, TypeScript checks, coverage suites, production builds, and Playwright E2E tests on every push and pull request.
