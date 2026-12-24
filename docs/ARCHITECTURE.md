# GiftLoop architecture

The live app uses Firebase Auth and client-side Firestore transactions governed by Firestore rules. Photos are stored in restricted Firestore documents. See [Firebase setup](FIREBASE.md) for the hosting target and emulator checks.

## App and persistence

React and TypeScript run in a Vite browser build or the Tauri WebView. The app owns hash navigation and exposes viewer-specific snapshots through its repository. Catalog and account signal documents notify clients of changes. Keep private credentials out of Vite variables and compiled builds.

The marketplace checks current item terms and records each participant's approval and handover separately. It uses transactions for reservations and competing matches. Compressed photo documents follow the associated listing, chat or gift permissions.

## Live rooms and town

The room client watches Firestore room and movement documents. Offer changes invalidate affected confirmations, and the host can start an exchange once the matched players confirm. Rooms admit up to 100 seats. Gift exchange cycles are capped at eight participants, and the bounded matcher can miss the best combination in larger rooms. The 100-seat limit does not establish performance across 100 real devices.

Play is an in-memory navigation choice. A link or refresh opens the regular room. The dialog loads the game and Three.js on demand and releases the renderer and movement subscriptions on exit. The map fits 100 stalls, nine neighborhoods and nine bridges. The walker tests collision against nearby obstacles and searches a half-unit grid for tap destinations. Animal and scenery motion stays local. The renderer reuses geometry across stalls and characters and updates the roster without rebuilding the town.

Town surfaces share five sets of local WebP textures. Run `node scripts/bake-town.mjs` with Playwright Chromium or `CHROMIUM_PATH` to regenerate them after changing a recipe. Normal builds use the checked-in files. Roads and grass share a world-space grid and a separate ground occlusion map. Medium and High use normal and roughness maps, a generated HDR sky when supported and soft shadows that follow the player. Low uses colour maps, hemisphere lighting and contact shadows. A missing texture leaves the surface's base tint or roughness in place.

The optional host camera decodes temporary screen markers locally using a lazy-loaded jsQR decoder. An overlapping scan handles several screens in one frame. Only the host can save normalised positions and angles via align. Video frames are never uploaded. The saved layout is a snapshot, so moving a device requires another scan. Unsupported, missing or overlapping markers fall back to timed transfer. The setting clears with a new round.

Use the local emulators to verify guest access and room behavior before a release. An invite-only room still needs tested Firestore access rules independently of lobby visibility.
