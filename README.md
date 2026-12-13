# Event Ticket Booking System

A full-stack application for browsing, searching and booking tickets for events such as concerts, conferences, sports matches and theatre shows. Users register, log in, book tickets and cancel their bookings. Admins manage events and seat availability.

The project is built incrementally with Test-Driven Development (Red → Green → Refactor). Each feature starts as a failing test, and the commit history records those steps.

> 🚧 **Work in progress.** This README is extended as development progresses.

## Planned Features

- User registration and login with JWT-based authentication
- Browsing upcoming events, and searching by name, venue, category, date range and price range
- Booking tickets with overbooking prevention under concurrent requests
- Viewing and cancelling your own bookings
- Admin management of events (create, update, delete) and seats

## Technology Stack

| Layer          | Technology                                   |
| -------------- | -------------------------------------------- |
| Backend        | Node.js, Express, TypeScript                 |
| Database       | MongoDB Atlas with Mongoose                  |
| Authentication | JWT, bcrypt                                  |
| Frontend       | React, TypeScript, Tailwind CSS (Vite)       |
| Testing        | Jest + Supertest (backend), Vitest + React Testing Library (frontend) |
| CI/CD          | GitHub Actions                               |

## Project Structure

```
.
├── backend/    # REST API (Express + TypeScript)
├── frontend/   # Single-page application (React + TypeScript)
└── prompts/    # Original, unedited AI conversation histories
```

## Getting Started

Full setup instructions will be added once the frontend is scaffolded.

### Creating the admin account

Admins cannot register through the API. Create one with the seed script, which reads
`MONGODB_URI`, `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend/.env`
(see `backend/.env.example`) or from the environment:

```bash
cd backend
npm run build
npm run seed:admin
```

The script can be run again safely: an existing admin is left unchanged, and an email that already
belongs to a regular user is refused rather than promoted. It prints only the outcome and the
admin's email.

## My AI Usage

This project is developed with the help of **Claude Code** (Anthropic). Every AI-assisted commit has a `Co-authored-by` trailer, and the full conversation histories are kept unedited in [`prompts/`](prompts/). A detailed account of how AI was used, and a reflection on its impact, will be added here as the project progresses.
