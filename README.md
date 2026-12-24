# CampusRide — Smart College Bus Tracking and Arrival Management System

A full-stack, real-time College Bus Tracking web application built with **React + Vite + TypeScript + Tailwind CSS**, **Node.js + Express + Socket.IO + TypeScript**, **PostgreSQL + Prisma ORM**, and a configurable **Google Maps / OpenStreetMap (Leaflet)** mapping & routing layer.

---

## Key Features

- **4-Role Secure Authentication (`Admin`, `Driver`, `Student`, `Teacher`)**
  - Single unified login page with role-specific identity fields + bcrypt-hashed passwords.
  - HttpOnly JWT cookies + Bearer token support + strict backend RBAC on REST & Socket.IO.
  - Admin-generated temporary passwords, `mustChangePassword` banner, and token-based password reset flow.
- **Smart Nearest Arriving Bus Algorithm**
  - Ranks eligible active buses by **road-based ETA**, not straight-line distance.
  - Filters out buses on opposite-direction routes, wrong heading, paused trips, stale GPS (`>25s`), and passed stops.
  - Automatically promotes the next approaching bus when the first bus passes the stop or the student clicks **I missed this bus**.
- **Targeted 1-Minute Wait Request (`REQUEST BUS TO WAIT – 1 MIN`)**
  - Appears only when the student's walking time is `≤ ~2 min` AND the first approaching bus ETA is `≤ ~1 min`.
  - Sent **strictly** to that specific approaching bus's assigned driver (never broadcast to other buses).
  - Non-blocking driver notification (`Acknowledge` / `Cannot Wait`), automatic 60s expiry, duplicate prevention, and cooldown.
- **Map-Based Route & Stop Management (Admin)**
  - Search real locations (Nominatim geocoding proxy) or click directly on the map to add ordered stops with exact lat/lng.
  - Reorder, edit, delete, save to PostgreSQL, and automatically compute road-based polylines.
- **Configurable Map & Routing Providers**
  - Uses **Google Maps JavaScript API** + **Google Routes API (traffic-aware)** when keys are configured.
  - Gracefully falls back to **OpenStreetMap + Leaflet** + **OSRM** road-network routing (clearly labelled as development fallback).
- **Honest GPS & Clearly Labelled Simulation Mode**
  - Drivers stream real browser GPS via `navigator.geolocation.watchPosition()` during active trips only.
  - Optional dev-only **Simulate** mode lets you test all live tracking, arrival ranking, passing, and wait-request scenarios without physically driving a bus — always clearly badged as `SIM` / `SIMULATED GPS MODE`.

---

## Project Structure

```
BigBucks-intern-project/
├── backend/                  # Express + TypeScript + Socket.IO + Prisma
│   ├── prisma/
│   │   ├── schema.prisma     # 13 PostgreSQL tables + enums + indexes
│   │   └── seed.ts           # Realistic Chennai corridor routes & demo users
│   └── src/
│       ├── config/env.ts
│       ├── lib/              # prisma, auth, errors, geo math
│       ├── middleware/       # JWT + RBAC + Zod validation
│       ├── routes/           # auth, admin, driver, transit, waitRequests, profile
│       ├── services/         # routing providers, etaService, waitRequestService, tripService, simulatorService
│       ├── sockets/          # Authenticated Socket.IO channels
│       └── __tests__/        # Automated Vitest suite (Tests 1–7)
├── frontend/                 # React 19 + Vite + TypeScript + Tailwind v4
│   └── src/
│       ├── components/       # ui/, layout/, map/ (Google Maps & Leaflet fallback)
│       ├── context/          # AuthContext, SocketContext, ToastContext
│       ├── pages/            # Login, Student, Teacher, Driver, Admin (7 pages), Profile
│       └── lib/              # api client, socket manager, formatters
├── docs/API.md               # Complete REST & Socket.IO documentation
└── .env.example              # Environment variable template
```

---

## Setup & Running Locally

### 1. Prerequisites
- **Node.js** v20+ (tested on v24)
- **PostgreSQL** v15+ (running on `localhost:5432`)

### 2. Configure Environment Variables

Copy `.env.example` into `backend/.env` and `frontend/.env`, then set your PostgreSQL connection string:

```env
# backend/.env
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/college_bus_tracker?schema=public
JWT_SECRET=replace-with-a-strong-random-secret-at-least-32-chars
ROUTING_PROVIDER=osrm          # Set to "google" when GOOGLE_ROUTES_API_KEY is configured
GOOGLE_ROUTES_API_KEY=
```

```env
# frontend/.env
VITE_API_BASE_URL=/api
VITE_MAP_PROVIDER=leaflet      # Set to "google" when VITE_GOOGLE_MAPS_API_KEY is configured
VITE_GOOGLE_MAPS_API_KEY=      # Domain-restricted browser key
```

### 3. Install Dependencies

```bash
npm run install:all
```

### 4. Create Database, Push Schema & Seed Data

Create the database `college_bus_tracker` in PostgreSQL (e.g. via pgAdmin or `psql`):

```sql
CREATE DATABASE college_bus_tracker;
```

Then run:

```bash
npm run db:generate
npm run db:push
npm run db:seed
```

### 5. Run Backend & Frontend

In two terminals:

```bash
# Terminal 1 (API + Socket.IO on http://localhost:5000)
npm run dev:backend

# Terminal 2 (Frontend on http://localhost:5173)
npm run dev:frontend
```

### 6. Run Automated Tests & Production Builds

```bash
npm run test
npm run build
```

---

## Seeded Test Accounts (Local Development)

| Role | Login Credentials | Assigned Corridor |
| --- | --- | --- |
| **Admin** | Username: `admin` · Password: `Admin@1234` | Full fleet & system control |
| **Student** | Reg No: `REG2026001` · Name: `Ananya Krishnan` · Password: `Student@1234` | — |
| **Teacher** | ID: `TCH101` · Name: `Dr. Rajeshwari Venkat` · Password: `Teacher@1234` | — |
| **Driver (Bus 1)** | Bus No: `TN01` · Bus Name: `OMR Express A` · Password: `Driver@1234` | `RT-OMR-TO` |
| **Driver (Bus 2)** | Bus No: `TN02` · Bus Name: `OMR Express B` · Password: `Driver@1234` | `RT-OMR-TO` |
| **Driver (Return)** | Bus No: `TN03` · Bus Name: `OMR Return Shuttle` · Password: `Driver@1234` | `RT-OMR-FROM` |
| **Driver (GST)** | Bus No: `TN04` · Bus Name: `GST Corridor Liner` · Password: `Driver@1234` | `RT-GST-TO` |

> **Security Note:** Always change default seeded passwords and `JWT_SECRET` before deploying to production, enable `COOKIE_SECURE=true` behind HTTPS, and restrict `CORS_ORIGIN` and Google Maps browser keys to your production domain.

---

## API Documentation

See [docs/API.md](docs/API.md) for full REST and Socket.IO documentation.
