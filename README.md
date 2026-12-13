# Event Ticket Booking System

Incubyte TDD hiring assessment project.

## Tech Stack

- **Backend:** Node.js, Express, TypeScript, SQLite (`better-sqlite3`), JWT, `bcrypt`, Zod
- **Frontend:** React, Vite, TypeScript, Tailwind CSS
- **Testing:** Vitest, Supertest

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

### Frontend
```bash
cd frontend
npm install
npm run build
```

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
