# GiftLoop architecture and baseline audit

## Data and trust

React 19 and TypeScript run in a Vite browser build or the Tauri 2 WebView. The Rust wrapper registers deep linking and an opener. The Android project is generated. Do not copy secrets into either build. Tailwind utilities coexist with feature CSS. The map uses rounded GeoNames entries and Leaflet tiles on demand. A small Three.js scene renders the mascot. Other item rotation uses actual angle photos.

App owns the session and hash navigation. Workspace derives routes and modal panels from state.ts. The pages consume a Repository through AppContext. Each snapshot belongs to one viewer. pairsFor translates database arrays into giver and receiver perspectives. Signed URLs are temporary display values. Writes use the original Storage paths.

With both variables absent, demo.ts creates a tab-local fixture. Switching users changes its projection. Writes clone the fixture and commit only on success. This mode is distinct from the four hosted presenter identities, guarded by catalog membership. The latter share data. Never test a reset against a real installation.

Supabase Auth supplies the actor. Google PKCE uses a web popup or native callback. Secure web tabs cache non-guest sessions in sessionStorage. A guest loses access on refresh. The client subscribes to its private update signal and a catalog signal, with snapshot polling for recovery. All business data is in a private schema. Auth users own people, people own items, pairs reference ordered item and owner arrays, messages and ratings reference pairs and sealed contents reference items. Equal-length arrays encode a ring where i receives from i+1. Bundles have two owners and more than two items. The shared transaction lock 71820340 serializes changes across these paths.

## Baseline inventory and risks

- 001–005 implement profiles, per-user RPCs, exact offers, demo isolation, authentication guards and reset. 006–009 add 3-way exchanges, counters, versioned approvals and wishlist. 010–015 add angles, bundles, private boxes, unwrap state and presenter protections. Keep historical migrations immutable. Run new migrations on a copy first.
- Confirmed means reserved. In the baseline, **one actor can finish an entire group**. Both the UI and RPC must enforce independent receipts. Existing pending offers, completed records and private messages must survive.
- Loop length, labels, arrows, local filtering, type tuples, server validation, final vote and rating recipient assume three participants. Exact interests are private. Do not infer edges from another owner's private selections.
- The baseline loads the complete visible catalog. Chat and notification code repeatedly filters message arrays. A global lock favors consistency for small groups. Measure before proposing scale. Automatic main-branch migrations are enabled. Do not push during testing.
- Baseline partial configuration can ship a secret in a Vite bundle even if the client rejects it later. A failed refresh replaces the workspace, discarding edits. No render boundary covers the root. The local fixture is not clearly identified on the main screen.
- Offline and hosted sample paths, Maps, OAuth, Storage, Tauri and Three.js have callers. No obviously unused production package was found. npm audit --omit=dev reported zero known advisories during the baseline check.
- Baseline My Items used a single column on the phone, three columns at 1366 and bottom navigation below 800px. Checked 320, 440, 768 and 1366 CSS pixels in Chrome. No horizontal overflow observed there. Device simulation cannot validate iOS camera or native deep links.
- Tests use Node, tsx, Playwright and PGlite with substitute Auth and Storage schemas. PGlite executes real PostgreSQL functions but does not test cloud configuration, simultaneous database connections, email delivery or Realtime infrastructure.
