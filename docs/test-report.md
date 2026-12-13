# Test report

## Scope and results

Verified on **13 December 2026**. The application revision was [`84a694c`](https://github.com/abhinandansharma11/event-ticket-booking-system/commit/84a694ccb143d39fec973508f5cfe1e731701e44). The local Windows run used Node.js 22.16.0 and npm 10.9.2, and included working-tree changes in `backend/src/config/env.ts` and `backend/tests/unit/config/env.test.ts` that were outside the published commit. The GitHub Actions run tested the published revision on Ubuntu 24.04 using the Node 22 line.

| Run                      | Suites passed / total | Tests | Passed | Failed | Skipped | Statements | Branches | Functions |  Lines |
| ------------------------ | --------------------: | ----: | -----: | -----: | ------: | ---------: | -------: | --------: | -----: |
| Frontend, Windows        |               14 / 14 |   115 |    115 |      0 |       0 |     93.17% |   89.38% |    93.54% | 94.74% |
| Backend, Windows         |               18 / 19 |   468 |    467 |      0 |       1 |     98.77% |   93.93% |    99.12% | 99.53% |
| Frontend, GitHub Actions |               14 / 14 |   115 |    115 |      0 |       0 |     93.17% |   89.38% |    93.54% | 94.74% |
| Backend, GitHub Actions  |               19 / 19 |   459 |    459 |      0 |       0 |     98.76% |   94.20% |    99.12% | 99.53% |

The local backend test file has nine additional CORS configuration cases. One existing `SIGTERM` smoke test is skipped on Windows by the test itself and passed on Ubuntu. On Windows the existing admin CLI test required execution outside the restricted sandbox for OS account lookup. The local backend run above includes those admin CLI tests. Local typecheck, lint, formatting, and production builds passed for both packages. Vite emitted a notice about its future native config loader and completed the production build.

## Integration and concurrency evidence

| Behavior                         | Verification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database and API integration     | Supertest drives the Express handlers against disposable single-node MongoDB replica sets. Passing suites cover registration, login, JWT validation and current roles, admin seeding, server startup, CORS, and all event and booking endpoints.                                                                                                                                                                                                                                                                    |
| Last-seat races                  | Backend booking tests dispatch competing requests, check accepted quantities and remaining inventory, and verify a booking write failure rolls back the seat decrement.                                                                                                                                                                                                                                                                                                                                             |
| Cancellation and inventory races | Backend tests verify cancellation ownership and eligibility, double cancellation, rollback when a write fails, and correct seat counts when bookings, cancellations, and seat additions race.                                                                                                                                                                                                                                                                                                                       |
| Admin data integrity             | Backend tests cover simultaneous duplicate event codes, invalid updates, booked-event deletion restrictions, and seat additions competing with bookings.                                                                                                                                                                                                                                                                                                                                                            |
| Frontend acceptance              | The 15 cases introduced in RED commit `ef2e0ec` pass. They cover purchase confirmation, invalid quantities, submission locking, conflict refreshes, history and eligibility, protected routes, admin validation, and inventory operations.                                                                                                                                                                                                                                                                          |
| Real browser                     | Chrome with Vite’s production bundle, Express, and disposable MongoDB exercised registration and login, search, keyboard dismissal, booking and cancellation, original totals after price edits, seat restoration, admin creation and editing, add seats, and both allowed and blocked deletion. The workflow also verified a second buyer claiming the last seat before confirmation, and layout at 320, 768, and 1280 px. Screenshot capture reran representative real flows against a fresh disposable database. |

## GitHub Actions and hosting

Both jobs completed successfully in [GitHub Actions run 49128963505](https://github.com/abhinandansharma11/event-ticket-booking-system/actions/runs/49128963505). The [backend job](https://github.com/abhinandansharma11/event-ticket-booking-system/actions/runs/49128963505/job/151127279422) and [frontend job](https://github.com/abhinandansharma11/event-ticket-booking-system/actions/runs/49128963505/job/151127279747) each passed install, typecheck, lint, formatting, coverage, artifact upload, and build. This workflow verifies application changes. Hosting is configured separately.

The hosted [Vercel sign-in page](https://event-ticket-booking-system-five-sand.vercel.app/login) returned `200` and rendered in Chrome. [Render health](https://event-ticket-booking-backend-as4l.onrender.com/api/health) returned `200` with `{ "status": "ok" }`. A login preflight from the Vercel origin returned `204` and accepted `Authorization` and `Content-Type`. An unauthenticated events request returned `401 AUTHENTICATION_REQUIRED`. These probes used the public deployment with no writes. The full authenticated journey was verified against disposable local data. The revisions running on the hosting platforms were not independently matched to the GitHub commit.

## Reproduce

Run these commands from the repository root after installing dependencies in both packages.

```sh
npm --prefix frontend run test:coverage
npm --prefix backend run test:coverage
npm --prefix frontend run typecheck
npm --prefix backend run typecheck
npm --prefix frontend run lint
npm --prefix backend run lint
npm --prefix frontend run format:check
npm --prefix backend run format:check
npm --prefix backend run build
VITE_API_BASE_URL=https://api.ci.invalid npm --prefix frontend run build
```

For the last line in PowerShell, set `$env:VITE_API_BASE_URL = 'https://api.ci.invalid'` before running the frontend build. The reserved `.invalid` URL is for a compile-only check. Use the actual API URL to run the resulting browser bundle. Generated coverage and build files are ignored by Git.
