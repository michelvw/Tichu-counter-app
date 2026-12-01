# Tichu Counter

Tabletop scorekeeper for the Tichu card game built with React, TypeScript, Vite, Tailwind CSS, and Firebase. Supports Quick Game, 4/5/6-player Sessions, cumulative round score charts, player career statistics, JSON backup & PWA migration, and real-time multi-device sync.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 7, Tailwind CSS v4, Lucide icons
- **Backend / Sync:** Firebase Authentication (Google Sign-In) & Cloud Firestore (plus offline Guest Mode backed by `localStorage`)
- **Data Model & Rules:** Shared schema and security rules defined in [`DATA_MODEL.md`](DATA_MODEL.md), [`firebase-blueprint.json`](firebase-blueprint.json), and [`firestore.rules`](firestore.rules)

## Development

```bash
npm install
npm run dev
```

Runs on `http://0.0.0.0:3000`.

## Scripts

- `npm run dev` — Start the Vite development server on port 3000
- `npm run build` — Build production bundle to `dist/`
- `npm run lint` — Run TypeScript typechecking (`tsc --noEmit`) and ESLint (including `@firebase/eslint-plugin-security-rules`)
