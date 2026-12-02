# Harborlight Hotel Reservation Website

A hotel reservation website for guests and hotel staff. Guests can browse
active rooms and submit reservation requests. Approved employees can manage
rooms and review reservations, while administrators can approve staff and
manage their roles.

## Features

- Public room browsing with guest-capacity filtering.
- Reservation requests with guest contact details and stay dates.
- Firebase Authentication for staff sign-up and sign-in.
- Administrator approval for new staff accounts.
- Room management and reservation review for approved staff.
- Administrator controls for staff approval and roles.

## Technology

- HTML, CSS, and JavaScript ES modules
- Firebase Authentication
- Cloud Firestore
- IIS on Windows Server

## Project files

- `index.html`, `style.css`, `app.js` — guest-facing booking page.
- `employee.html`, `employee.css`, `employee.js` — staff sign-in and dashboard.
- `firebase-config.js` — Firebase web app configuration placeholders.

## Firebase setup

1. Create a Firebase project and register a web app.
2. Copy your Firebase web app configuration into `firebase-config.js`.
   The file in this repository contains empty placeholders, not credentials.
3. Enable Email/Password sign-in in Firebase Authentication.
4. Create a Cloud Firestore database and configure rules for your use case.
   The client interface is not a security boundary: Firestore Security Rules
   must enforce who can read or change rooms, reservations, and staff records.
5. Create the first administrator profile in Firestore at
   `users/{authentication-uid}` with `role: "admin"` and `isApproved: true`.

Do not put service-account private keys, passwords, or other server credentials
in browser code or commit them to source control.

## Running locally

The site uses JavaScript modules, so serve the folder over HTTP rather than
opening `index.html` directly. For example, with Python installed:

```powershell
py -m http.server 8080
```

Then open `http://localhost:8080`. Configure Firebase before testing data or
authentication features.

## Hosting on IIS

Copy the website files into the IIS site's physical directory and configure
the site binding and firewall as needed. Ensure the server serves `.js` files
with a JavaScript MIME type and that the Firebase project's authorized domains
include the site's hostname.

## Reservation availability limitation

Room search filters by guest capacity; it does not automatically check date
conflicts or live availability. Staff must verify availability before
confirming a request. For production use, perform availability checks and
booking updates using trusted server-side code, such as a backend application
or Firebase Cloud Functions. Do not rely only on client-side checks to prevent
double bookings.
