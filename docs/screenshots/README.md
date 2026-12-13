# Application screenshots

These screenshots were captured in Chrome on 13 December 2026. The public auth screens came from Vercel. The signed-in views came from a local production build with the actual Express API and a disposable MongoDB replica set. The event and account labels on the local views are demo data. No test accounts or bookings were added to production for these captures.

| Screen                                                 | Environment                         | What it shows                                                |
| ------------------------------------------------------ | ----------------------------------- | ------------------------------------------------------------ |
| [Sign in](01-login.png)                                | Vercel                              | Email and password form                                      |
| [Registration](02-registration.png)                    | Vercel                              | Account creation and password confirmation                   |
| [Event dashboard and search](03-events-and-search.png) | Local production build              | Venue, category, and price filters with results from the API |
| [Ticket booking](04-book-tickets.png)                  | Local production build              | Quantity, available seats, and the total before confirmation |
| [My Bookings](05-my-bookings.png)                      | Local production build              | Confirmed and cancelled bookings with original totals        |
| [Cancellation](06-cancel-booking.png)                  | Local production build              | Explicit confirmation before releasing tickets               |
| [Admin dashboard](07-admin-dashboard.png)              | Local production build              | Event inventory and management actions                       |
| [Admin event editor](08-admin-event-editor.png)        | Local production build              | Editable event fields in the management dialog               |
| [Mobile events](09-mobile.png)                         | Local production build, 390 px wide | Account navigation, compact filters, and event cards         |

## Capture signed-in views on the live deployment

1. Open the [Vercel application](https://event-ticket-booking-system-five-sand.vercel.app) in a separate browser profile. Use an existing demo user and existing demo events, or a staging environment where creating and cancelling demo reservations is authorized.
2. Set the desktop viewport to roughly 1366 × 940. Capture the events page with filters applied, a booking dialog with a changed quantity, My Bookings, and the cancellation confirmation. Dismiss confirmation dialogs when a production mutation is unnecessary.
3. As an authorized admin, capture the management list and the create or edit dialog. Use Chrome’s device toolbar at 390 px for the mobile view.
4. Save PNGs in this directory and update the environment labels if replacing any images. Review the screenshots for visible credentials, personal account details, private tabs, and developer tools before staging them.
