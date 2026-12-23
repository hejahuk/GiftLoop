# GiftLoop verification log

Entries describe the tested scope only. COMPLETED applies to the named increment. Provider and physical-device work are tracked separately. Release notes below describe the merges into `main`, the website, database migrations and Android packages.

## Baseline

Feature: Repository inspection and release plan<br>
Status: COMPLETED<br>
Files changed: ROADMAP.md, docs/ARCHITECTURE.md, PROGRESS.md<br>
Functionality implemented: Mapped client, native shell, permissions, database revisions, demo separation, automation and test coverage. Reviewed four references.<br>
Tests performed: Clean npm install, production build, production dependency audit, npm test, responsive inventory inspection and Playwright journeys.<br>
Test results: 69 Node checks passed. Build succeeded. Initial JS 358.25 kB, lazy mascot 574.87 kB. Screens at 320, 440, 768 and 1366 fit.<br>
Known limitations: Missing physical device trial and live backend verification. No hosted migrations or resets attempted.<br>
Next feature: Foundation safeguards and regression coverage.

## Phase 1 · Foundation

Feature: Phase 1 · Foundation<br>
Status: COMPLETED<br>
Files changed: src/App.tsx, main.tsx, styles.css, tokens.css, components/Common and Recovery, pages/Explore, data/config and supabase, migration 016, Vite and Playwright configs, tests, README<br>
Functionality implemented: Added a render fallback, reconnect notice, single-flight actions, keyboard skip link, secret checks, demo badge and lookup indexes. Portalled the wishlist tray outside the transformed page.<br>
Tests performed: Production build, config and PostgreSQL tests, repeat drag/drop and keyboard, offline, viewport and console checks in Chrome.<br>
Test results: Baseline journeys 50 passed and 2 failed at the moving drop target. All 8 repeated targeted checks passed after repair. Both new Node tests passed. Baseline simulated OAuth suite passed 7/7.<br>
Known limitations: Real iPhone, Tauri and hosted services remain untested. Build warns about the optional Three.js chunk.<br>
Next feature: Account access and preferences.

## Phase 2 · Email accounts

Feature: Phase 2 · Email accounts<br>
Status: TESTING<br>
Files changed: src/data/email, types and supabase, components/EmailAccess, Profile, App, styles, tests/oauth.spec.ts, README<br>
Functionality implemented: Supabase password login, sign-up, verification, password recovery and session transitions.<br>
Tests performed: Chrome SDK integration using simulated Auth responses for all three flows with expired codes, session checks and TypeScript.<br>
Test results: 3/3 passed. Type check passed.<br>
Known limitations: Live email and provider configuration have not been tested. Requires email code templates.<br>
Next feature: Profile preferences and moderation.

## Phase 2 · Preferences and moderation

Feature: Phase 2 · Preferences and moderation<br>
Status: TESTING<br>
Files changed: Migration 017, data adapters and types, Privacy, Explore, Chats, Profile, shared DB and privacy tests<br>
Functionality implemented: Private interests, meetup and schedule defaults. Blocking closes pending invitations and prevents chat. Reports check participant access and are private.<br>
Tests performed: PGlite permission and privacy scenarios, Chrome mobile and desktop preferences, blocking and unblocking.<br>
Test results: Three checks passed and TypeScript passed.<br>
Known limitations: No hosted moderation queue operator configured. Auth deletion must account for Storage ownership and shared history.<br>
Next feature: Rich listings and publishing rules.

## Phase 3 · Ranked listing rules

Feature: Phase 3 · Ranked listing rules<br>
Status: TESTING<br>
Files changed: Migration 018, terms.ts, ListingOptions, Items, Explore, Repository adapters, journey, upgrade and terms tests<br>
Functionality implemented: New regular listings ask for three different choices. Kept existing records and mystery boxes compatible. Added ordered categories, exclusion, value and condition bounds, general area, availability, expiry on refresh, pause and resume.<br>
Tests performed: Node demo and database tests, Playwright publish, rank, offer, spin, validation and pause journeys, type check.<br>
Test results: 12 Node checks and 8 browser checks passed after fixing an ambiguous field label.<br>
Known limitations: Legacy save RPC remains compatible with existing callers. Expiry cleanup is lazy. Device verification outstanding.<br>
Next feature: Drafts and photos.

## Phase 3 · Photo and draft tools

Feature: Phase 3 · Photo and draft tools<br>
Status: TESTING<br>
Files changed: Common, Crop, ItemSpin, Items, drafts.ts, upgrade.spec.ts<br>
Functionality implemented: User-initiated camera lens hint, square crop controls, extra angle ordering, explicit save, restore and discard in account-scoped IndexedDB or demo memory.<br>
Tests performed: Chrome mobile and desktop camera attributes, real JPEG processing, invalid file, draft restore, discard and missing draft state. TypeScript.<br>
Test results: 4/4 passed.<br>
Known limitations: Physical camera selection depends on browser support. Persistent storage in a live account still needs a staging trial.<br>
Next feature: Opt-in local image suggestions.

## Phase 4 · Local photo suggestions

Feature: Phase 4 · Local photo suggestions<br>
Status: TESTING<br>
Files changed: Scanner, data/vision, scripts/vision, object model, Items, Explore, package files, credits and upgrade tests<br>
Functionality implemented: Opt-in EfficientDet, multiple objects, colour and edge analysis, editable fields, wants from active inventory, near-duplicate warnings and a colour similarity sort.<br>
Tests performed: Actual MediaPipe inference on a laptop photo, simulated missing model and manual correction in desktop and mobile Chromium.<br>
Test results: 4/4 passed after prioritizing central confident objects over the table beneath them.<br>
Known limitations: Limited object vocabulary. Blur and colour are heuristics. Brand recognition, semantic embeddings and background removal remain open. Model and WASM load on demand.<br>
Next feature: Variable-length exchange graph.

## Phase 5 · Directed graph and reservations

Feature: Phase 5 · Directed graph and reservations<br>
Status: COMPLETED<br>
Files changed: src/data/loops, demo, types, state, App, LoopFinder, pages, migration 019, benchmark and rings tests, docs/PERFORMANCE.md<br>
Functionality implemented: Bounded indexed cycle discovery, preference scoring, disjoint allocation, generalized SQL consent, route explanations, automatic recalculation and in-app alert. Preserved exact requests and bundle paths.<br>
Tests performed: 23 graph, fixture and PostgreSQL checks, two browser journeys, generated benchmarks from 100 to 10,000 listings.<br>
Test results: All passed. Reverse index changed the largest case from zero to 120 routes. Median 4.61 ms, p95 5.43 ms.<br>
Known limitations: Bounded search does not guarantee a global optimum. Automated discovery uses explicit categories only. Multi-connection database stress and semantic alternatives remain open.<br>
Next feature: Physical handoff and exchange state.

## Phase 5 and 12 · Physical handovers

Feature: Phase 5 and 12 · Physical handovers<br>
Status: COMPLETED<br>
Files changed: Migration 020, Handover, AreaDistance, LoopFinder, Matches, data adapters, handover and journey tests, README<br>
Functionality implemented: Scheduled public meetup, approximate area distances, calendar export, arrival, optional temporary QR and manual supplier codes, cancellation before first receipt, dispute freeze and unanimous physical handover confirmation. Also enforced for bundles, mystery boxes and direct swaps.<br>
Tests performed: 26 Node checks, expired code, replay, outsider and rollback tests, mobile and desktop journeys including timing, dispute and QR generation.<br>
Test results: All 26 passed. Eight initial journeys passed. Fixed a missing confirmed bundle label and passed four more browser checks.<br>
Known limitations: Camera QR reading uses the phone scanner with manual entry. Dispute resolution requires an operator. No real handover or email tested.<br>
Next feature: Interactive network and live rooms.

## GitHub checkpoint

Feature: Wrap up and push the current handover milestone<br>
Status: COMPLETED<br>
Files changed: PROGRESS.md, README.md, docs/PERFORMANCE.md, tests/journey.spec.ts<br>
Functionality implemented: Preserved the upgrade commits on a separate GitHub branch. Updated setup and migration notes. Stopped feature development at the user's request.<br>
Tests performed: Production build, npm test, npm run test:oauth, npm run test:e2e -- --workers=4 --fully-parallel, npm audit --omit=dev, git diff --check.<br>
Test results: Build passed. All 85 Node and PostgreSQL tests, 10 simulated-provider checks and 66 browser journeys passed. The first full browser run found four ambiguous file-input selectors. Using the labeled controls fixed them. The complete rerun passed in 56.8 seconds. Production dependency audit reported zero known advisories.<br>
Known limitations: Three.js emits a size warning for the lazy mascot chunk. MediaPipe writes CPU initialization diagnostics to the console. No live Supabase migration, hosted email, real iPhone or Android release verification. Remaining roadmap features are not included in this checkpoint.<br>
Next feature: Paused after this checkpoint. See ROADMAP.md for the remaining work.

## Exchange plaza and visual redesign

Feature: Home, Loop Finder, interactive world and presentation<br>
Status: COMPLETED<br>
Files changed: src/plaza, src/design.css, app navigation, theme tokens, demo chooser, My Items, Loop Finder, public/plaza.webp, tests/plaza.spec.ts<br>
Functionality implemented: A custom Three.js exchange plaza with selectable stands, touring controls, item paths, four themes, lightweight view and an eight-scene sample using discover and allocate. The home illustration is a still render of this scene. Ordinary loop invitations keep their original review step.<br>
Tests performed: TypeScript, Playwright at desktop and phone widths, component screenshots and WebGL fallback.<br>
Test results: Six new checks passed. Corrected desktop nav alignment and preserved simulator labelling on mobile.<br>
Known limitations: No physical phone or projector test. The eight scenes use simulated exchanges.<br>
Next feature: Server-authoritative live sessions and cross-device timing.

## Live rooms

Feature: Room lifecycle, exact gift preferences and timed transfer<br>
Status: COMPLETED<br>
Files changed: src/plaza, src/data, supabase/migrations/021_plaza.sql, Playwright configuration, session and room tests, README and architecture<br>
Functionality implemented: Private and public rooms, invitations, projector, choices, host controls and migration, room history, server-side matching and confirmation, same-tab guest reload, synchronized reveal and optional audio and vibration.<br>
Tests performed: Production build, npm test, test:oauth and test:e2e, targeted session storage checks.<br>
Test results: Build passed, 88 unit and database tests passed, 10 simulated sign-in checks passed, 72 browser checks passed. An opt-in three-browser rehearsal is included for a configured server.<br>
Known limitations: Up to eight seats including the host. Offers are room-only names. No camera mapping of physical screens or hardware tests. A lazy Three.js chunk exceeds the build warning threshold.<br>
Next feature: Verify the configured deployment and stop at this checkpoint.

## Version 10 release verification

Feature: Deploy and verify the live rooms checkpoint<br>
Status: COMPLETED<br>
Files changed: PROGRESS.md and the existing Sites deployment bundle<br>
Functionality implemented: Released [PR #2](https://github.com/hejahuk/GiftLoop/pull/2) at de60b61 to [the existing GiftLoop site](https://giftloop-swap.tiledrook8.chatgpt.site/#items) and applied migration 021. Both the Supabase and Android workflows succeeded.<br>
Tests performed: Production build against hosted Supabase, followed by the same private three-guest test on the public URL. Checked the published script, My Items, the demo, the WebGL canvas and the live lobby.<br>
Test results: Local production rehearsal passed in 30.2 seconds. Initial public checks saw stale assets and two lobby timeouts during rollout. After verifying the new bundle, two public rehearsals passed in 33.7 and 29.8 seconds. Separate browser contexts at 1366, 440 and 390 pixels joined, recovered a guest after reload, selected a three-person cycle, confirmed, revealed the expected gifts, reset and closed the room. Only the private rehearsal rooms were used.<br>
Known limitations: The pre-join membership probes return a handled denial before the invite form. Rehearsals used Chrome with emulated phone sizes. Physical phones, QR camera scanning, audio synchrony, vibration and projection hardware remain unverified. The phone animation uses a shared time, without camera-based screen location.<br>
Next feature: Paused at the requested push checkpoint.

## Village listings and consent

Feature: Live room gift details and connections to real marketplace listings<br>
Status: COMPLETED<br>
Files changed: supabase/migrations/022_village.sql, src/plaza, tests/rooms.test.ts, tests/shared-db.ts<br>
Functionality implemented: Share a current listing or submit room-only details and a JPEG preview. Optional profile photo sharing. Separate unanimous post-result reservation creates a real swap with chat and separate receipts. Room movement uses seat-scoped updates.<br>
Tests performed: Six PostgreSQL integration tests, TypeScript compilation.<br>
Test results: Passed, including authorization, changed offers, stale listings, a three-owner reservation and persistence after the host closes the room.<br>
Known limitations: A room image expires with room access. The durable three-listing reservation was tested in isolated PostgreSQL. Public checks use private room gifts so they leave the marketplace unchanged.<br>
Next feature: Walkable village and live avatar movement.

## Walkable market and screen alignment

Feature: Walkable multiplayer village, real-user home and optional screen alignment<br>
Status: COMPLETED<br>
Files changed: src/plaza, src/pages, src/design.css, public/village.webp, migration 022, package metadata, browser and database tests, README and architecture notes<br>
Functionality implemented: Linked market stalls, cottages, a canal and three bridges, keyboard and touch movement, camera rotation, presence updates, overview, detailed stall inspection, screen markers, host-only calibration and directional reveals. The main landing page surfaces account access, public listings and real rooms. Sample profiles are collapsed.<br>
Tests performed: Browser layout checks at 320, 440 and 1330 pixels, all 64 directed navigation combinations, PostgreSQL and consent tests, QR detection with two valid and one unrelated marker, and build checks.<br>
Test results: 95 Node and database tests and ten simulated sign-in checks passed. Fixed an initial camera-state issue that prevented walking. The first QR test showed a single-pass detector could miss adjacent codes. Both marker checks passed after tiled scanning and correcting the SVG fixture.<br>
Known limitations: Alignment uses a saved snapshot. Moving a phone calls for another scan. Android and iPhone hardware, cameras, vibration and audio timing require device verification.<br>
Next feature: Deploy and verify with independent live room members.

## Configured village verification

Feature: Verify a three-person gift exchange using live anonymous sessions<br>
Status: COMPLETED<br>
Files changed: tests/live-room.spec.ts, PROGRESS.md<br>
Functionality implemented: Scoped the category and condition checks to the form controls and distinguished a visible gift from the same word in a hidden option.<br>
Tests performed: Authenticated production preview with migration 022, three isolated Chrome sessions, desktop and phone widths. Complete local browser suite rerun.<br>
Test results: All 74 local browser tests passed. The hosted database test passed in 33.4 seconds. The second participant observed movement, details, a JPEG preview, map toggling and a reconnect. All participants got the expected results. The test reset and closed its private room.<br>
Known limitations: The Android workflow's first run hit HTTP 429 while downloading Kotlin dependencies from Maven Central. A new build runs on this commit. Physical camera and vibration tests remain outstanding.<br>
Next feature: Verify the public website release.

## Version 11 website release

Feature: A shared village for people in a live exchange room<br>
Status: COMPLETED<br>
Files changed: PROGRESS.md, README.md and the existing website deployment bundle<br>
Functionality implemented: Merged [PR #3](https://github.com/hejahuk/GiftLoop/pull/3) into main. Applied [migration 022](https://github.com/hejahuk/GiftLoop/actions/runs/51111740423) and published version 11 to the [same website](https://giftloop-swap.tiledrook8.chatgpt.site/#items). My Items, Explore and Live lead to real rooms.<br>
Tests performed: Compared the live script, stylesheet and village art against the configured production build. Verified the home screen and ran private three-guest exchanges on the public site at 1366, 440 and 390 pixels.<br>
Test results: The first public invite timed out. Two subsequent full runs passed in 31.1 and 32.3 seconds. Each covered joining, a reload, seeing another guest move, inspecting a photo, description and condition, switching views, confirming a three-person loop, receiving the correct gift, resetting and closing the room. One run logged two rejected movement requests. The final run had no HTTP errors. No page exceptions occurred in either completed run.<br>
Known limitations: Browser automation used Chrome with phone-sized viewports. Real device camera alignment, haptics and audio timing still need hardware testing. Supabase reported Google, email and guest sign-in enabled. Hosted callback tests handled simulated success and cancellation, with a missing default favicon on the standalone return page. The tests did not sign in to personal accounts. Hosting the exchange on the website supports a timed transfer even when cameras are unavailable.<br>
Next feature: Verify that the Android package connects to the same backend.

## Android live configuration

Feature: Use the website's Supabase project in the Android build<br>
Status: COMPLETED<br>
Files changed: README.md, PROGRESS.md and the two public GitHub Actions repository variables<br>
Functionality implemented: The first successful Android retry had empty client configuration and embedded the offline catalog. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to the existing website's public client settings. Rebuilt main at 202e242 in [Android job 51113629473](https://github.com/hejahuk/GiftLoop/actions/runs/51113629473). Use this artifact or a newer configured build.<br>
Tests performed: Compared both inputs to the production client, checked the workflow's signing verification, downloaded the debug package, checked ZIP integrity and inspected the embedded bundle for native authentication and the village modules.<br>
Test results: The build, signature and package checks passed. The configured APK contains the native auth chunk that was absent from the offline package. The Chrome tests above used this project's live database.<br>
Known limitations: The ARM64 debug APK has not been run on a physical phone. Use a supported mobile browser to host camera alignment. The APK has no direct camera or vibration permission. Marketplace reservations and physical receipts were exercised against isolated PostgreSQL only.<br>
Next feature: Verify a browser-to-Android room and camera alignment with physical devices.

## A town for 100 participants

Feature: Seat capacity, movement and simultaneous exchange groups<br>
Status: COMPLETED<br>
Files changed: supabase/migrations/023_town.sql, src/plaza/client.ts, connection.ts, room.ts, tests/shared-db.ts and rooms.test.ts<br>
Functionality implemented: Rooms support 2 to 100 members with distinct plots. The original assignment algorithm handles up to eight offers, and a bounded cycle search handles larger groups. A membership check protects batched movement reads. Older clients can keep using smaller rooms.<br>
Tests performed: Isolated PostgreSQL migration, old and new client checks, seat limits and reuse, movement limits and access, ranked picks, confirmations, reservation consent and round start.<br>
Test results: Nine room tests passed. The 100-seat test rejected guest 101, replaced a removed guest, and matched all participants in 25 independent groups of four. Rings of seven and eight passed and a nine-person ring was excluded.<br>
Known limitations: The large-room matcher prioritizes longer cycles and ranked choices and can miss a better combination. The database tests use separate identities on a local PostgreSQL instance. They do not measure 100 concurrent devices.<br>
Next feature: Full-screen play and the larger map.

## Full-screen GiftLoop Town

Feature: Play on demand with connected streets and wildlife<br>
Status: COMPLETED<br>
Files changed: public/town.svg, public/oauth-callback.html, src/App.tsx, state.ts, design.css, Explore, GiftMascot, src/plaza, browser and walking tests, README and architecture notes<br>
Functionality implemented: Flat town illustration and Play controls in the marketplace, room roster and full-screen game. The town has a continuous perimeter road, nine districts, 100 market stalls, a canal and nine bridges. Birds, rabbits and ducks move around the streets and water. Shared meshes, distance-based detail and live roster updates reduce rendering work. The directory supports stall inspection and search. Room navigation preserves offers.<br>
Tests performed: TypeScript and configured Vite build, Node and PostgreSQL tests, Playwright on mobile and desktop, 320, 390 and 1366 pixel screenshots, and a synthetic 100-person renderer test.<br>
Test results: All 10,000 ordered stall routes passed along with the perimeter loop, wildlife motion and terrain checks. All 99 unit and database tests passed. The 11 SDK and application tests passed, including Play gating, 100 map markers, remote position updates, navigation, closing, reloading and resuming. All 74 original browser checks passed. At phone widths the initial map clipped the last number and the lobby wrapped Join. Both were corrected and checked again.<br>
Known limitations: Screenshots and the full roster test used Chrome with emulated phone sizes. The direct link opens the web interface. A visitor must press Play to enter the town. Physical device performance remains unverified.<br>
Next feature: Publish to the existing site and verify a private exchange against hosted Supabase.

## Configured town verification

Feature: Check the regular room and Play against live Supabase<br>
Status: COMPLETED<br>
Files changed: tests/live-room.spec.ts and PROGRESS.md<br>
Functionality implemented: The roster displays the recipient alongside the stall owner. Scope the private browser check to the owner so a matched name appears once.<br>
Tests performed: Applied migration 023 via [GitHub Actions](https://github.com/hejahuk/GiftLoop/actions/runs/51231494679) after [PR #4](https://github.com/hejahuk/GiftLoop/pull/4) merged. Exercised the configured production client with three isolated guest sessions at 1366, 440 and 390 pixels.<br>
Test results: The first run matched an owner's nickname on two rows after the last pick. The corrected check passed in 33.8 seconds, including join, reload, Play, visible remote movement, exit, a photo and description, map switching, three-way picks, confirmation, timed delivery, reset and closure.<br>
Known limitations: This private rehearsal used three guests and room-only gifts. It left the real listing catalog unchanged.<br>
Next feature: Verify the website deployment, movement in a larger group and the Android build.

## Version 12 release

Feature: Verify the full-screen town on the public website and package Android<br>
Status: COMPLETED<br>
Files changed: PROGRESS.md, existing Sites deployment and Android debug artifact<br>
Functionality implemented: Published version 12 to [GiftLoop](https://giftloop-swap.tiledrook8.chatgpt.site/#items) and checked the new home illustration, game code, room interface, styles and scene against the production bundle. The [Android workflow](https://github.com/hejahuk/GiftLoop/actions/runs/51231494735) built the ARM64 debug APK with the same public client configuration.<br>
Tests performed: On the public URL, Play opened a new private town. Eight additional isolated guest sessions joined that room. A second player entered from the regular roster, received batched movement and saw the host move. A separate three-guest test exercised photos, picks, reconnection, the map, matching, confirmation, synchronized gift results, a new round and closure. Both rooms were closed. Checked the APK signature in CI, ZIP integrity, ARM64 library, authentication and embedded town assets.<br>
Test results: All requested website assets returned HTTP 200 with the expected content. The nine-session check observed five successful movement batches and a change of position. Its HTTP diagnostic also recorded denied room reads. In a separate 40-second instrumented exchange the only HTTP denials were expected Room unavailable responses after the host closed the private room. The exchange passed. The [repeat Android build](https://github.com/hejahuk/GiftLoop/actions/runs/51231894645) passed after the test-only update. The production app build, 99 Node and PostgreSQL tests, 74 browser journeys and 11 SDK and Play checks passed.<br>
Known limitations: The 100-seat database exercise and the 100-player rendering test were isolated. Public testing reached nine simultaneous browser sessions. Physical Android and iPhone hardware and 100-device network performance remain unverified. The Android download is a debug package.<br>
Next feature: Validate larger events and device-specific performance with a physical test group.

## Open World Phase 1 · Lighting and textures

Completed locally on `feature/open-world-lighting-materials`. The town now uses cobblestone, meadow, oak, canvas and roof tile materials with a generated HDR sky, directional sunlight and ground shading. The 15 WebP maps total 553,882 bytes. All regenerated byte for byte and matched the production bundle.

The production build, 101 Node checks and 11 targeted Playwright tests passed. Additional Chrome checks covered all four themes, all three quality settings, map transitions, keyboard and touch movement, a missing texture, early exit and recovery after simulated WebGL loss. The shared ground map covered all 176 trees, cottages and mills, including perimeter scenery.

With 100 occupied stalls in a local fixture, short Chrome samples on Radeon 780M graphics averaged 48 FPS on High at 960×630, 36 FPS on Medium at 390×844 and 21 FPS on Low at 390×844. Low retains the existing 45 ms minimum frame interval. These runs used one laptop. Physical phones and live multiplayer load remain untested for this phase.
