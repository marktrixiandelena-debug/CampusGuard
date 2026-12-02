# CampusGuard frontend

CampusGuard is a React and Vite prototype for campus security workflows. It uses fictional data and browser-only sign-in and permissions. Changes live in memory and reset when the page reloads. The app has no backend or database. Use fictional data in every mode.

## Install and run the demo

Use Node.js 22.22.0 or newer with npm. Node.js 26 is recommended.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173 and choose a demo role. The development server requires port 5173 to be free. No environment file is needed. Operational records start empty.

## Standard-mode sign-in

Stop the demo server. Copy `.env.example` to `.env.local` using `cp .env.example .env.local` in a POSIX shell or `Copy-Item .env.example .env.local` in PowerShell. The template supplies a fictional Security Head name, UNC ID, and password. Use fictional values if you customize them. The password must have at least eight characters.

```sh
npm run dev:standard
```

Sign in using the configured UNC ID and password. Missing or invalid values leave sign-in unprovisioned. Vite exposes all three `VITE_CAMPUSGUARD_HEAD_*` settings in the browser bundle, including the prototype password. Restart the dev server or rebuild after changing them.

## Build and preview

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open http://127.0.0.1:4173. The default build uses standard mode and reads the account settings at build time. For a credential-free demo build, run `npm run build -- --mode demo` before starting preview. Install the build dependencies with plain `npm ci` before building.

## Static deployment

Build from a clean checkout and publish the generated `dist/` directory at the root of a static HTTPS site. Configure the host to serve files normally and return `index.html` for frontend routes such as `/incidents` so direct links and reloads work. A subpath deployment requires matching asset and router base paths. The Vite preview command is for local verification. Camera capture requires HTTPS or localhost and browser permission.
