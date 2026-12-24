# GiftLoop architecture and baseline audit

The active app uses Firebase Auth and client-side Firestore transactions governed by Firestore rules. Photos are stored in restricted Firestore documents. See [Firebase setup](FIREBASE.md) for the hosting target and emulator checks.

The remaining sections document the historical backend and are reference material.

## Data and trust

React 19 and TypeScript run in a Vite browser build or the Tauri 2 WebView. The Rust wrapper registers deep linking and an opener. The Android project is generated. Do not copy secrets into either build. Tailwind utilities coexist with feature CSS. The map uses rounded GeoNames entries and Leaflet tiles on demand. A small Three.js scene renders the mascot. Other item rotation uses actual angle photos.

App owns the session and hash navigation. Workspace derives routes and modal panels from state.ts. The pages consume a Repository through AppContext. Each snapshot belongs to one viewer. pairsFor translates database arrays into giver and receiver perspectives. Signed URLs are temporary display values. Writes use the original Storage paths.

With both variables absent, demo.ts creates a tab-local fixture. Switching users changes its projection. Writes clone the fixture and commit only on success. This mode is distinct from the four hosted presenter identities, guarded by catalog membership. The latter share data. Never test a reset against a real installation.

Supabase Auth supplies the actor. Google PKCE uses a web popup or native callback. Secure web tabs cache non-guest sessions in sessionStorage. Guests only get secure tab recovery after joining a room. The client subscribes to its private update signal and a catalog signal, with snapshot polling for recovery. All business data is in a private schema. Auth users own people, people own items, pairs reference ordered item and owner arrays, messages and ratings reference pairs and sealed contents reference items. Equal-length arrays encode a ring where i receives from i+1. Bundles have two owners and more than two items. The shared transaction lock 71820340 serializes changes across these paths.

## Baseline inventory and risks

- 001–005 implement profiles, per-user RPCs, exact offers, demo isolation, authentication guards and reset. 006–009 add 3-way exchanges, counters, versioned approvals and wishlist. 010–015 add angles, bundles, private boxes, unwrap state and presenter protections. Keep historical migrations immutable. Run new migrations on a copy first.
- Confirmed means reserved. In the baseline, **one actor can finish an entire group**. Both the UI and RPC must enforce independent receipts. Existing pending offers, completed records and private messages must survive.
- Loop length, labels, arrows, local filtering, type tuples, server validation, final vote and rating recipient assume three participants. Exact interests are private. Do not infer edges from another owner's private selections.
- The baseline loads the complete visible catalog. Chat and notification code repeatedly filters message arrays. A global lock favors consistency for small groups. Measure before proposing scale. Automatic main-branch migrations are enabled. Do not push during testing.
- Baseline partial configuration can ship a secret in a Vite bundle even if the client rejects it later. A failed refresh replaces the workspace, discarding edits. No render boundary covers the root. The local fixture is not clearly identified on the main screen.
- Offline and hosted sample paths, Maps, OAuth, Storage, Tauri and Three.js have callers. No obviously unused production package was found. npm audit --omit=dev reported zero known advisories during the baseline check.
- Baseline My Items used a single column on the phone, three columns at 1366 and bottom navigation below 800px. Checked 320, 440, 768 and 1366 CSS pixels in Chrome. No horizontal overflow observed there. Device simulation cannot validate iOS camera or native deep links.
- Tests use Node, tsx, Playwright and PGlite with substitute Auth and Storage schemas. PGlite executes real PostgreSQL functions but does not test cloud configuration, simultaneous database connections, email delivery or Realtime infrastructure.

## Live events

Migration 021 adds private rooms and seats. The authenticated giftloop_room RPC accepts list, create, join, get, offer, pick, ready, start, reset, visibility, kick, leave and close. Use a room code and the latest plan number for offer, pick, ready, kick, start and reset. A row lock orders edits. Shared demo accounts are excluded. Clients see temporary seat IDs rather than account IDs. A session can create five active events and make 60 successful mutations per minute. Room access expires at four hours and the next creation prunes expired rows.

Players choose exact supplier seats. For up to eight active offers the database evaluates permutations of the offering seats. A fixed point means sitting out. Nontrivial cycles maximize participants first and ranked picks second. Changing an offer removes choices of that gift and invalidates confirmations. Starting requires online confirmation from everyone in the selected cycles. The public giftloop_plaza signal is RLS-filtered to the user. Clients fetch snapshots on signals and every four seconds while visible. After 45 seconds away, the host can be replaced. Explicit departure immediately passes control.

Each client estimates its server clock offset from the shortest round trip. The countdown has six seconds of lead time. The 3D trajectories, optional sound and phone reveal use the same timestamp and a three-second flight. Late refreshes recover the current phase. Hardware, high latency and background throttling can affect timing. The visual event never reserves inventory or writes receipts. Close the room to remove results. An invite grants admission, so share it privately.

## Live town

Migration 022 retains room_v21 behind the authenticated giftloop_room RPC. Each participant gets a stable plot. The client stores local walking state separately from the Three.js renderer. Movement uses walkable terrain cells, obstacle checks, camera-relative steering and pathfinding between stalls. The public giftloop_walk RPC derives the caller's seat, rejects out-of-range coordinates and throttles writes. It only stores virtual position and heading. Other participants receive changes via an RLS-filtered Realtime subscription to giftloop_steps, interpolate motion, and recover the last position on a snapshot. The map never needs a phone's GPS.

Migration 023 allows 100 seats and plots numbered 0 to 99. Existing room sizes are preserved. The new client identifies itself with village set to 2. Older clients only see rooms with capacity up to eight. For more than eight offers, the matcher joins directed paths of up to four edges into cycles of two to eight seats. It takes disjoint cycles in descending order of length, then preference score. This bounded search can miss the combination with maximum coverage. Each cycle still requires independent, unanimous agreement for a reservation.

Play is an in-memory navigation choice. A link or refresh opens the regular room. The dialog loads the game and Three.js on demand and releases the renderer and movement subscriptions on exit. The map fits 100 stalls, nine neighborhoods and nine bridges. The walker tests collision against nearby obstacles and searches a half-unit grid for tap destinations. Animal and scenery motion stays local. The renderer reuses geometry across stalls and characters and updates the roster without rebuilding the town.

Town surfaces share five sets of local WebP textures. Run `node scripts/bake-town.mjs` with Playwright Chromium or `CHROMIUM_PATH` to regenerate them after changing a recipe. Normal builds use the checked-in files. Roads and grass share a world-space grid and a separate ground occlusion map. Medium and High use normal and roughness maps, a generated HDR sky when supported and soft shadows that follow the player. Low uses colour maps, hemisphere lighting and contact shadows. A missing texture leaves the surface's base tint or roughness in place.

With more than eight participants, clients switch from individual step subscriptions to the authenticated giftloop_walkers RPC. The game batches movement reads about every 750 ms while visible, limits outgoing positions to twice per second and ignores stale positions. Snapshots recover missed updates. Bursts of changes to the roster and picks coalesce over 800 ms.

For room-only gifts the client compresses a JPEG preview to below 90,000 data-URL characters. The private seat stores it until withdrawal, reset, removal or room deletion. Only active members can call giftloop_room_image. The client fetches previews separately and caches them in memory. A profile photo is shared by opt-in. For listings the server validates ownership, status, expiry and revision, and selects display fields itself. Sealed offers cannot be brought into a room. Marketplace images come from authorized signed URLs. A gift edit clears affected picks and confirmations. A stale listing drops out on refresh.

After the visual transfer, arrange requires a matching plan, round timestamp and the caller's own consent. All members of that specific cycle must opt in. The inventory lock, existing terms and social guards, active listing checks and one transaction protect reservation and chat creation. Ordinary private receipt confirmation remains mandatory for completion.

The optional host camera decodes temporary screen markers locally using a lazy-loaded jsQR decoder. An overlapping scan handles several screens in one frame. Only the host can save normalised positions and angles via align. Video frames are never uploaded. The saved layout is a snapshot, so moving a device requires another scan. Unsupported, missing or overlapping markers fall back to timed transfer. The setting clears with a new round.
