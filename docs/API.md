# CampusRide REST & Socket.IO API Documentation

Base URL: `/api` (default local backend: `http://localhost:5000/api`)

Authentication: HttpOnly cookie (`campusride_token`) **or** `Authorization: Bearer <token>` header.

---

## 1. Authentication (`/api/auth`)

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/login` | Public | Role-aware login (`STUDENT`, `TEACHER`, `DRIVER`, `ADMIN`) |
| `POST` | `/auth/logout` | Public | Clears auth cookie |
| `GET` | `/auth/me` | Authenticated | Returns current user and role profile |
| `POST` | `/auth/change-password` | Authenticated | Updates password and clears `mustChangePassword` |
| `POST` | `/auth/request-reset` | Public | Creates password reset token (returns `devResetToken` in non-prod) |
| `POST` | `/auth/reset-password` | Public | Resets password using token |

### Login Payloads
- **Student**: `{ role: "STUDENT", registrationNumber, studentName, password }`
- **Teacher**: `{ role: "TEACHER", teacherId, teacherName, password }`
- **Driver**: `{ role: "DRIVER", busNumber, busName, password }`
- **Admin**: `{ role: "ADMIN", username, password }`

---

## 2. Transit & Live Arrivals (`/api/transit`)

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/transit/config` | Authenticated | Active routing provider & threshold configuration |
| `GET` | `/transit/stops?q=&lat=&lng=` | Authenticated | Search stops and optionally sort nearest to coordinates |
| `GET` | `/transit/routes` | Authenticated | Active routes with ordered stops and polylines |
| `GET` | `/transit/buses/live` | Authenticated | Active/paused trips with live coordinates and staleness status |
| `GET` | `/transit/stops/:stopId/arrivals` | Student / Teacher / Admin | Prioritized first-arriving & upcoming bus ETAs for the stop |
| `POST` | `/transit/stops/:stopId/missed` | Student / Teacher | Marks a trip as missed (`{ tripId }`) and promotes next bus |
| `DELETE` | `/transit/stops/:stopId/missed/:tripId` | Student / Teacher | Removes manual missed mark |

---

## 3. Wait Requests (`/api/wait-requests`)

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/wait-requests/eligibility` | Student | Evaluates walk ETA, first bus ETA, cooldown & duplicate rules |
| `POST` | `/wait-requests` | Student | Creates 60s wait request strictly for the first approaching bus |
| `GET` | `/wait-requests/mine` | Student | Lists student's active & recent wait requests |

---

## 4. Driver Console (`/api/driver`)

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/driver/dashboard` | Driver | Assigned bus, route, active trip, next stop, pending wait requests |
| `POST` | `/driver/trips/start` | Driver | Starts active trip (`{ isSimulated?: boolean }`) |
| `POST` | `/driver/trips/:id/pause` | Driver | Pauses trip & stops GPS simulation |
| `POST` | `/driver/trips/:id/resume` | Driver | Resumes paused trip |
| `POST` | `/driver/trips/:id/end` | Driver | Ends trip, stops GPS, expires pending wait requests |
| `POST` | `/driver/trips/:id/location` | Driver | REST fallback for GPS ingestion |
| `POST` | `/driver/trips/:id/simulate/start` | Driver | Starts clearly labelled dev-only simulation |
| `POST` | `/driver/trips/:id/simulate/stop` | Driver | Stops dev simulation |
| `POST` | `/driver/wait-requests/:id/respond` | Driver | `{ action: "ACCEPT" \| "DECLINE", note?: string }` |

---

## 5. Admin Management (`/api/admin`) — Strictly `ADMIN` only

- `GET /admin/overview` — KPI metrics, live fleet, recent trips & wait requests
- CRUD `/admin/students`, `POST /admin/students/:id/reset-password`
- CRUD `/admin/teachers`, `POST /admin/teachers/:id/reset-password`
- CRUD `/admin/drivers`, `POST /admin/drivers/:id/reset-password`
- CRUD `/admin/buses`
- CRUD `/admin/routes`, `PUT /admin/routes/:id/stops` (recomputes road polyline)
- CRUD `/admin/stops`, `GET /admin/geocode?q=...` (OpenStreetMap Nominatim proxy)
- `GET /admin/trips`, `POST /admin/trips/:id/end`
- `GET /admin/wait-requests`
- `POST /admin/maintenance/prune-gps` — Enforces GPS history retention policy

---

## 6. Socket.IO Real-Time Events

All connections require a valid JWT (cookie or `auth.token`).

### Client → Server
- `subscribe:stop` (`stopId`) — Join stop arrivals room
- `unsubscribe:stop` (`stopId`)
- `subscribe:route` (`routeId`)
- `driver:location` (`{ tripId, lat, lng, speedMps, heading, accuracyMeters, source }`, ack) — Driver-only live GPS stream

### Server → Client
- `bus:location` — Live bus position update
- `trip:status` — Trip started / paused / resumed / ended
- `arrivals:updated` — Recalculated stop arrival ranking
- `wait:request` — Sent **strictly** to the assigned driver's private room (`user:<driverUserId>`)
- `wait:update` — Sent **strictly** to the requesting student (`user:<studentUserId>`)
- `wait:admin` — Admin monitoring stream
