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
