# Admit One · Event Ticket Booking System

A full-stack Incubyte TDD kata for finding events, reserving tickets, and managing event inventory. The React application calls an Express API backed by a MongoDB replica set. Availability, final prices, and permissions are enforced by the API.

[Live application on Vercel](https://event-ticket-booking-system-five-sand.vercel.app) · [Live API health on Render](https://event-ticket-booking-backend-as4l.onrender.com/api/health) · [GitHub repository](https://github.com/abhinandansharma11/event-ticket-booking-system) · [Test report](docs/test-report.md)

## Features

- Register, sign in, and sign out. Protected routes restore a valid session on reload and return users to sign-in when it expires.
- Browse upcoming events and combine name, venue, category, date, and price filters. Each event shows its code, venue, local start time, price, and availability.
- Choose a ticket quantity, review the estimated total, and confirm a booking. Sold-out and started events are disabled. Availability reloads after a booking or a seat conflict.
- View confirmed and cancelled bookings with the original amount. Eligible bookings can be cancelled after confirmation, returning the reserved seats.
- Administrators can create, edit, and delete upcoming events and add seats. The API rejects duplicate event codes and deletion of events with booking history.

## Application screenshots

The sign-in and registration pages were captured on Vercel. Authenticated screens were captured in Chrome against a local production build, the real Express API, and a disposable MongoDB replica set with demo events. See the [full screenshot gallery and capture notes](docs/screenshots/README.md).

![Upcoming events dashboard with combined filters and live availability](docs/screenshots/03-events-and-search.png)

| Account                                                                                           | Booking and history                                                                                                                                                                     | Administration                                                                                                      | Mobile                                                        |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| [Sign in](docs/screenshots/01-login.png) and [registration](docs/screenshots/02-registration.png) | [Quantity and total](docs/screenshots/04-book-tickets.png), [My Bookings](docs/screenshots/05-my-bookings.png), and [cancellation confirmation](docs/screenshots/06-cancel-booking.png) | [Dashboard](docs/screenshots/07-admin-dashboard.png) and [event editor](docs/screenshots/08-admin-event-editor.png) | [Events on a narrow viewport](docs/screenshots/09-mobile.png) |

## Technology and architecture

| Layer        | Technology                                                          | Why it fits                                                                                                                               |
| ------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| SPA          | React, React Router, TypeScript, Tailwind CSS, Vite                 | Feature modules and shared controls cover guests, signed-in users, and administrators. Vite produces a static SPA bundle.                 |
| API          | Node.js 22, Express 5, TypeScript, Zod                              | Express middleware centralizes authentication and errors. Zod validates incoming fields and environment settings at runtime.              |
| Persistence  | MongoDB, Mongoose, MongoDB Atlas for hosting                        | Unique indexes enforce identity constraints. Replica-set transactions keep booking records and inventory in sync.                         |
| Identity     | Signed JWTs and bcrypt                                              | The SPA sends bearer tokens. The API resolves the current user and role on protected requests and stores bcrypt password hashes.          |
| Verification | Jest, Supertest, Vitest, React Testing Library, MSW, GitHub Actions | API tests exercise Express and disposable MongoDB. SPA tests exercise workflows through mocked HTTP, complemented by real-browser checks. |

```mermaid
flowchart LR
  SPA[React SPA on Vercel] -->|HTTPS JSON and bearer token| API[Express API on Render]
  API -->|Mongoose queries and transactions| DB[(MongoDB Atlas replica set)]
```

```text
backend/src/          Express entry points, config, HTTP middleware, database helpers
backend/src/modules/  Auth, users, events, and bookings
backend/src/scripts/  Admin provisioning
backend/tests/        Unit and API integration tests
frontend/src/app/     Router, application shell, and service wiring
frontend/src/features/ Auth, event discovery, bookings, and admin management
frontend/src/lib/     Shared API and form utilities
frontend/tests/       App-level acceptance tests and test fixtures
.github/workflows/    GitHub Actions workflow
docs/                 Screenshots, test report, and submission checklist
prompts/              Location for original AI histories or public share links
```

## Run locally

Use Node.js 22 and npm. A running MongoDB replica set is required for the application. An Atlas cluster or a locally configured replica set works. The automated backend tests launch their own disposable replica set, so they require no Atlas credentials.

1. Clone the repository and enter its root.
2. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local`. Fill in the backend database URI and JWT secret. Use the example local origins and ports unless you change them on both sides.
3. Install dependencies and start the two development processes in separate terminals.

```sh
npm --prefix backend ci
npm --prefix frontend ci
```

```sh
# Terminal 1
npm --prefix backend run dev
```

```sh
# Terminal 2
npm --prefix frontend run dev
```

Open [the local frontend](http://localhost:5173) and check [the local API health endpoint](http://localhost:3000/api/health). When using Vite preview, allow its actual origin in `CORS_ORIGINS` as well. Vite exposes `VITE_` values in the browser bundle, so keep secrets in backend configuration.

### Environment variables

| File                  | Variable                 | Example or placeholder                                            | Purpose                                                                                                                             |
| --------------------- | ------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `backend/.env`        | `NODE_ENV`               | `development`                                                     | Use `production` on the hosted API. Defaults to `development`.                                                                      |
| `backend/.env`        | `PORT`                   | `3000`                                                            | Required locally. Render supplies the service port.                                                                                 |
| `backend/.env`        | `MONGODB_URI`            | `mongodb+srv://<db-user>:<db-password>@<cluster-host>/<database>` | Required replica-set connection string.                                                                                             |
| `backend/.env`        | `JWT_SECRET`             | `<generated-secret-at-least-32-characters>`                       | Required signing secret. Generate a distinct value for each environment.                                                            |
| `backend/.env`        | `JWT_EXPIRES_IN_SECONDS` | `3600`                                                            | Required positive, whole-second token lifetime.                                                                                     |
| `backend/.env`        | `CORS_ORIGINS`           | `http://localhost:5173,http://localhost:4173`                     | Comma-separated browser origins, including scheme and port where applicable. An empty value permits no cross-origin browser access. |
| `backend/.env`        | `ADMIN_NAME`             | `<admin-display-name>`                                            | Required by the admin seed command.                                                                                                 |
| `backend/.env`        | `ADMIN_EMAIL`            | `<admin-email-address>`                                           | Required by the admin seed command.                                                                                                 |
| `backend/.env`        | `ADMIN_PASSWORD`         | `<strong-admin-password>`                                         | Required by the seed command. At least eight characters and at most 72 UTF-8 bytes.                                                 |
| `frontend/.env.local` | `VITE_API_BASE_URL`      | `http://localhost:3000`                                           | Required API base URL without `/api`. Read at build time in production.                                                             |

Generate a local signing secret with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`. Keep `.env` files out of Git and store deployed values in the hosting provider’s environment settings.

### MongoDB and administrator provisioning

1. In Atlas, create a cluster and a database user scoped to the application database. Permit the network used by the local machine or API service, then copy the driver connection string with the intended database name. Use different databases for development and production. For a local replica set use a URI such as `mongodb://127.0.0.1:27017/<database>?replicaSet=<replica-set>`. [Atlas connection guide](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
2. The API connects to MongoDB and ensures indexes before listening. A newly initialized database can start empty. The app has no built-in event catalogue.
3. Supply the three `ADMIN_` values and run the seed command against the intended database.

```sh
npm --prefix backend run build
npm --prefix backend run seed:admin
```

Public registration creates regular users. The seed command keeps an existing admin unchanged and rejects an email already used by a regular account. Remove temporary `ADMIN_` values after provisioning. Log in through the normal sign-in page to open the Admin dashboard and create your first event.

## API reference

`GET /api/health`, registration, and login are public. All other endpoints require `Authorization: Bearer <access-token>`. Admin endpoints check the user’s current role in MongoDB. Send `Content-Type: application/json` for JSON bodies.

| Method and path                  | Access        | Request or result                                                                                         |
| -------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------- |
| `GET /api/health`                | Public        | `200` with `{ "status": "ok" }`                                                                           |
| `POST /api/auth/register`        | Public        | `name`, `email`, `password`. `201` with `{ user }`.                                                       |
| `POST /api/auth/login`           | Public        | `email`, `password`. `200` with `{ token, user }`.                                                        |
| `GET /api/events`                | Signed in     | `200` with `{ events }`, ordered by upcoming start time.                                                  |
| `GET /api/events/search`         | Signed in     | `200` with `{ events }`. Optional `name`, `venue`, `category`, `from`, `to`, `minPrice`, `maxPrice`.      |
| `POST /api/events`               | Admin         | `code`, `name`, `venue`, `category`, `dateTime`, `ticketPrice`, `seatsAvailable`. `201` with `{ event }`. |
| `PUT /api/events/:id`            | Admin         | One or more changed event fields. `200` with `{ event }`.                                                 |
| `DELETE /api/events/:id`         | Admin         | `204` when deleted. `409` when booking history exists.                                                    |
| `POST /api/events/:id/add-seats` | Admin         | `{ "seats": 5 }`. `200` with updated `{ event }`.                                                         |
| `POST /api/events/:id/book`      | Signed in     | `{ "tickets": 2 }`. `201` with `{ booking }` and the recorded `totalPrice`.                               |
| `GET /api/bookings/me`           | Signed in     | `200` with `{ bookings }`, including event summaries and original totals.                                 |
| `POST /api/bookings/:id/cancel`  | Booking owner | `200` with updated `{ booking }`.                                                                         |

Set `API` to the local API base URL. The following examples use Bash syntax. Supply tokens obtained from login and IDs returned by the API wherever the examples use angle brackets.

```sh
API=http://localhost:3000
curl -fsS "$API/api/auth/register" -H 'Content-Type: application/json' \
  -d '{"name":"<name>","email":"<email>","password":"<password>"}'
curl -fsS "$API/api/auth/login" -H 'Content-Type: application/json' \
  -d '{"email":"<email>","password":"<password>"}'

TOKEN='<access-token>'
EVENT_ID='<event-id>'
BOOKING_ID='<booking-id>'
curl -fsS -G "$API/api/events/search" -H "Authorization: Bearer $TOKEN" \
  --data-urlencode 'venue=Harbour' --data-urlencode 'category=Theatre' --data-urlencode 'maxPrice=30.00'
curl -fsS "$API/api/events/$EVENT_ID/book" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"tickets":2}'
curl -fsS "$API/api/bookings/me" -H "Authorization: Bearer $TOKEN"
curl -fsS -X POST "$API/api/bookings/$BOOKING_ID/cancel" -H "Authorization: Bearer $TOKEN"
```

Example admin event payload for `POST /api/events`. Send a token obtained by signing in as the seeded admin.

```json
{
  "code": "DEMO-01",
  "name": "Sample Theatre Event",
  "venue": "Sample Venue",
  "category": "Theatre",
  "dateTime": "2030-07-20T19:30:00+05:30",
  "ticketPrice": 24.5,
  "seatsAvailable": 40
}
```

Event times and API date filters use ISO 8601 with a UTC designator or an offset. Search combines filters, uses case-insensitive literal text matching, and includes the date and price boundaries. Category uses a whole-value match. The SPA translates selected calendar dates into the start and end of each day in the browser’s time zone. Errors use `{ "error": { "code": "…", "message": "…", "details": […] } }`, with `details` present for field validation. Common statuses are `400` for invalid input, `401` for invalid or missing authentication, `403` for insufficient role, `404` for unavailable records, and `409` for business conflicts.

## Booking consistency

- **Reserve and record.** A MongoDB transaction conditionally decrements inventory only while the event is in the future and enough seats remain. The same transaction writes the booking and its total. A failure rolls back both writes. The driver retries transient transaction conflicts, and the inventory condition is checked again on retry.
- **Price history.** Money is stored in whole minor units. The booking records the price extended over the ticket quantity at confirmation time. Later changes to the event’s ticket price do not change the recorded total.
- **Cancel once.** Cancellation matches a confirmed booking owned by the caller and returns seats only before the event starts. The status transition and seat increment commit together. Concurrent cancellation attempts can return the seats only once.
- **Preserve relationships.** Unique indexes enforce event codes and email addresses. Deletion checks for any booking history inside a transaction. Seat additions use an atomic increment so they can run alongside reservations and cancellations.

## Testing and development workflow

```sh
npm --prefix backend test
npm --prefix backend run test:coverage
npm --prefix frontend test
npm --prefix frontend run test:coverage
```

Run `typecheck`, `lint`, `format:check`, and `build` in each package before shipping. Set `VITE_API_BASE_URL` for the frontend build. Raw coverage output is generated in each package’s `coverage/` directory.

The verification run on 13 December 2026 passed **115 frontend tests** and **467 backend tests** locally, with one backend POSIX-only test skipped on Windows. Line coverage was **94.74%** for the frontend and **99.53%** for the backend. The local backend run included the working-tree CORS validation changes. [Detailed results and CI comparison](docs/test-report.md)

Development used failing tests to define behavior before implementing it, followed by passing tests and refactoring where needed. The history shows separate RED and GREEN commits for backend booking (`8023ede` → `b18bb25`), cancellation (`630f3b7` → `51428da`), and the final frontend workflows (`ef2e0ec` → `84a694c`). The frontend dashboard tests were also run against a placeholder during development, and their implementation and tests appear together in the final frontend commit.

## CI and deployment

[GitHub Actions](.github/workflows/ci.yml) runs separate Ubuntu jobs for backend and frontend on pushes to `main` and pull requests. Each installs locked dependencies, checks types, lint and formatting, runs coverage, uploads the report, and builds the package. The backend job caches the MongoDB test binary. The workflow verifies builds and has no deployment job. [Verified CI run for the application commit](https://github.com/abhinandansharma11/event-ticket-booking-system/actions/runs/49128963505)

| Host          | Deployment configuration                                                                                                                                                                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vercel        | Root `frontend`, Vite preset, `npm run build`, and output directory `dist`. `frontend/vercel.json` rewrites SPA routes to `index.html`. Set `VITE_API_BASE_URL` to the HTTPS Render service origin and rebuild when it changes.                                                                                                      |
| Render        | Node web service rooted at `backend`. Use `npm ci --include=dev && npm run build` to install the build tools and compile the server. The start command is `npm start`. Configure the database URI, JWT values, `NODE_ENV=production`, and the exact Vercel origins under `CORS_ORIGINS`. Use `/api/health` as the health check path. |
| MongoDB Atlas | Use a database user scoped to the application database and permit the backend service to connect. Provision the production admin through the seed command using the production connection configuration.                                                                                                                             |

See [Vercel’s Vite guidance](https://vercel.com/docs/frameworks/frontend/vite), [Render’s Express guidance](https://render.com/docs/deploy-node-express-app), and the [MongoDB Atlas connection guide](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/).

### Known limitations

- The API exposes upcoming events to both the customer catalogue and the current admin list. The admin UI has no historical event browser.
- Ticket prices are numeric amounts and the API has no currency field or payment processing. The system records reservations and original totals.
- The UI prevents duplicate in-flight booking submissions. The API has no idempotency key for replay after an ambiguous network failure, so the UI directs the user to My Bookings before another attempt.
- Use **Add seats** for concurrent inventory increments. Editing the seats field with `PUT` explicitly replaces the available count. The frontend omits unchanged fields to avoid overwriting live availability during unrelated edits.
- The SPA persists the JWT in local storage until expiry or logout. Keep deployed connections on HTTPS, configure exact CORS origins, and review the token storage trade-off before extending the application to a broader production use case.

## My AI Usage

| Tool             | How it contributed                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ChatGPT**      | Helped plan the assessment, turn the requirements into incremental prompts, and guide the development sequence. The prompts separated backend business rules, auth and CORS, event discovery, booking and cancellation, admin management, and verification.                                                                                                                                        |
| **Claude Code**  | Helped structure the Express and React projects and wrote much of the backend and its tests, including registration, JWT role checks, event management, transactional booking and cancellation, and CI setup. It also produced the frontend foundation and the first authentication tests and implementation. Git history attributes the earlier work to Claude.                                   |
| **OpenAI Codex** | Continued after Claude Code reached its usage limit. Codex tested and tightened CORS origin validation, connected the authentication provider to the browser entry point, and implemented the event search, booking, cancellation, and admin workflows. It wrote regression and acceptance tests, ran real-browser checks against Express and disposable MongoDB, and prepared this documentation. |

Review was organized around RED and GREEN checkpoints. The candidate requested review points and controlled staging, commits, and pushes. AI-generated changes were checked through failing tests before fixes, passing suites and static checks afterward, and real-browser journeys that exercised token expiry, protected routes, and a last-seat conflict. Git trailers identify the contributing tools. The final frontend feature commit credits both Claude Code and OpenAI Codex.

Several issues required verification beyond the first AI pass. The existing auth tests supplied a provider that the production entry point had omitted. URL parsing normalized some malformed CORS entries before validation could reject them. A Windows sandbox account lookup broke the admin CLI tests until they were rerun outside the sandbox. Headless Chrome also exposed clipped mobile date controls and a focus-verification issue that the mocked tests did not show.

**Personal reflection.**

I used AI extensively throughout this assessment, primarily to plan, implement, test and debug the application. Instead of generating the entire project in a single step, I followed an incremental development approach with separate RED and GREEN stages and meaningful Git commits.

AI helped accelerate development, but its suggestions were not always correct. Issues such as MongoDB driver compatibility with Jest, GitHub Actions configuration, CORS validation and frontend authentication required further investigation and corrections.

Through this process, I gained a better understanding of TDD, concurrent database operations, transaction management, CI/CD and production deployment.

My biggest takeaway was that AI is useful for accelerating development, but reviewing its output, verifying functionality and maintaining transparency are equally important.

The original session files or public share links belong in [`prompts/`](prompts/). See the [submission checklist](docs/submission-checklist.md) for the collection and review status.


**Note:** ChatGPT was used through a Business workspace, which restricts conversation sharing to workspace members. Therefore, instead of a publicly accessible share link, the complete conversation history has been included in the `prompts/` directory, as permitted by the assessment guidelines.