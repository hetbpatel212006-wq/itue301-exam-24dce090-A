# MediSlot

## Run locally

Use Node.js 20.19+ and npm:

```powershell
npm install
npm run dev
```

`npm run dev` starts the Vite frontend at http://localhost:5173 and the Express API at http://localhost:5000. Without `MONGO_URI` (or the legacy `MONGODB_URI`), the API uses a seeded in-memory demo store so registration and booking work without installing MongoDB. Demo data is cleared when the API stops.

The frontend reads its API origin from `VITE_API_URL`. Leave it empty to use Vite's `/api` proxy in development, or set it to the deployed API origin.

For persistent data, install MongoDB Community Server or use MongoDB Atlas and set `MONGO_URI` in a local `.env` file. The legacy `MONGODB_URI` name remains supported. In Atlas, create a database user, allow your client IP in Network Access, and use the application's `medislot` database in the Atlas connection string. URL-encode special characters in the database user's password. With `MONGO_URI` set, the API uses the Mongoose models and MongoDB collections. Production mode requires a MongoDB URI and a long random `JWT_SECRET`. Do not commit or share the connection string.

## Demo access

Development seeds a doctor directory, an admin, and a doctor account:

- Admin: `admin@medislot.local` / `Admin123!`
- Doctor: `doctor@medislot.local` / `Doctor123!`

Create patient accounts from the registration page. Demo credentials are for local development only.

## Verify the API

With the development server running, use:

```powershell
npm test
npm run smoke
```

`npm test` verifies client-side filtering, Mongoose schema constraints, and structured database error mapping. The smoke test exercises registration/login, one-hour JWTs, input validation, doctor availability authorization, booking, duplicate-slot prevention, owner-only cancellation, doctor status transitions, structured errors, cache hits/misses, and asynchronous appointment processing.

## Lazy-loading performance evidence

Measured with `npm run build` on the same source, comparing the doctor panel imported in the main route bundle versus loaded through `React.lazy`:

| Build | Main JS bundle | Main JS gzip | Doctor Panel chunk |
| --- | ---: | ---: | ---: |
| Before lazy loading | 278.74 kB | 87.08 kB | Included in main bundle |
| After lazy loading | 278.64 kB | 87.49 kB | 2.17 kB (0.98 kB gzip) |

The lazy build emits a separate `DoctorPanel-*.js` file. It is requested only when the doctor route is opened.

## Doctor cache evidence

`GET /api/v1/doctors` uses a 60-second `node-cache` entry and returns `X-Cache: MISS` after loading the directory or `X-Cache: HIT` for a cached response. Doctor availability changes delete that entry.

| Cache state | Sample 1 (ms) | Sample 2 (ms) | Sample 3 (ms) | Average (ms) |
| --- | ---: | ---: | ---: | ---: |
| MISS | 76.86 | 5.24 | 3.70 | 28.60 |
| HIT | 5.38 | 3.77 | 3.17 | 4.11 |

These initial local loopback measurements were captured with PowerShell against three isolated in-memory demo API instances; repeat them in Postman against Atlas for database-backed performance evidence. In this sample, cache hits were faster because they skipped the doctor-list query, although the first cold request included process warm-up.

To collect the required Postman readings, log in as admin and set the Bearer token. Send `DELETE http://localhost:5000/api/v1/admin/cache`, then `GET http://localhost:5000/api/v1/doctors` and record Postman’s **Time** and the `X-Cache: MISS` header. Send GET again for a HIT, and repeat the DELETE/GET/GET sequence twice more.

## Reminder event evidence

Booking emits `appointment-booked` and returns before the simulated two-second reminder finishes. The server log showed the request finish before the reminder completion:

```text
[REMINDER] start 2026-12-08T09:57:20.563Z appointment=MS-1796723840562-807781 doctor=Aisha Shah date=2029-06-25 timeSlot=12:00
[POST] [/api/v1/appointments] [201] [2.3 ms]
[REMINDER] done 2026-12-08T09:57:22.569Z appointment=MS-1796723840562-807781 doctor=Aisha Shah date=2029-06-25 timeSlot=12:00
```

## Scaling analysis

- Each `node-cache` is local to one process, so instances can serve stale or different doctor lists; use shared Redis caching and publish invalidations.
- An in-process `EventEmitter` reaches only its own instance and loses work if that process exits; use a durable queue/broker with idempotent workers.
- The read-then-create slot check can race across instances; keep the MongoDB unique slot key as the final guard and return 409 on duplicate-key conflicts.
- Keep API instances stateless by storing shared cache, bookings, and queued work in external services rather than process memory.

## API overview

All routes are under `/api/v1`:

- `GET /health`
- `POST /auth/register` (always creates a patient), `POST /auth/login` (JWT expires after one hour)
- `GET /doctors`, `GET /doctors/:doctorId`
- `POST /doctors` (admin), `PATCH /doctors/:id` (doctor; body: `{"isAvailable": false}`)
- `POST /appointments`, `GET /appointments/my`, `PATCH /appointments/:id/cancel` (appointment owner)
- `GET /appointments/doctor`, `PATCH /appointments/:id/status` (doctor)
- `GET /admin/metrics`, `DELETE /admin/cache` (admin)

Protected Postman/Thunder Client requests use `Authorization: Bearer <token>` from `/auth/login`. Error responses use `{ "success": false, "message": "..." }`; appointment validation runs before database access, and registration ignores any submitted role.

For a new MongoDB doctor account, create or update the user in a trusted setup process with `role: "doctor"` and a linked `doctorId`; `/auth/register` intentionally creates patients only.

## MongoDB schema and appointment rules

The `User`, `Doctor`, and `Appointment` Mongoose models all use timestamps. Users require a unique lowercase email and a 10-digit phone; passwords are hidden by default. Doctor fees are limited to ₹100–₹5,000. Appointment indexes support doctor/date/slot conflict checks and patient/date-descending history. MongoDB development seeding creates three doctors, including one unavailable doctor.

Mongo-backed booking validates a UTC-midnight appointment date, rejects missing or unavailable doctors with 400, and returns 409 when an active appointment already occupies the slot. The server calculates the fee; cancelled slots can be booked again. Cancellation and invalid status transitions return 400. Mongoose validation errors return a message list under `errors`; duplicate keys return 409 and invalid ObjectIds return 400.

Example validation-error response (HTTP 400):

```json
{
  "success": false,
  "message": "Validation failed.",
  "errors": ["Email is invalid.", "Phone must contain 10 digits."]
}
```

## Richardson Maturity Model

Level 2: resources use HTTP methods and meaningful status codes with JSON representations.
It is not Level 3 because responses do not include hypermedia links or actions (HATEOAS).
