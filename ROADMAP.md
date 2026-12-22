# GiftLoop engineering roadmap

The starting point is hejahuk/GiftLoop at ba275c3. See [architecture and audit](docs/ARCHITECTURE.md) for the boundaries to preserve and [the verification log](PROGRESS.md) for actual status. This file describes intended work, including work still outstanding.

## Release sequence

Every increment needs a working vertical path. Verify normal, failed and stale actions, narrow and wide screens, keyboard access, console output and appropriate automated tests. Record evidence, limitations and a local checkpoint before promoting an increment. Use isolated data. No automatic release from this branch.

| Phase | Work in order | Evidence for release |
|---|---|---|
| 1 · Foundation | Inventory the app, compile it and run existing tests. Harden configuration and transient failures. Consolidate tokens and common actions. Add DB lookup indexes, focus navigation and accessible regression checks. | Baseline comparison, migration rehearsal and multi-width tests |
| 2 · Accounts | Preserve Google, guest and demo identities. Add email sign-up, verification, recovery, logout, interests, meetup preferences, privacy, reporting, blocking and verified deletion. | Session restoration, invalid tokens, privacy and cross-account access tests. Verify email on staging. |
| 3 · Listings | Add photo controls, draft recovery, ranked wants, optional constraints, pause and expiry without invalidating historical listings or revealing sealed gifts. | Camera denial, bad uploads, stale edits, duplicate offers and reserved item tests |
| 4 · Recognition | Run opt-in detection locally. Make suggestions editable. Measure sharpness, colour and similarity. Evaluate brand evidence, object isolation, image search and semantic alternatives independently. | Labelled images, offline failure, correction, manual publishing and no inferred condition or price |
| 5 · Exchange graph | Index directed wants. Enumerate bounded cycles, rank routes by preferences, locality and age, suppress rejections. Validate consent, reserve atomically, release conflicts, require receipts. | Two through configurable N, distinct owners, reversal, competing offers, editing, expiry, decline, rematch, dispute, benchmark |
| 6 · Network | Explain each handoff in text, then draw directional routes, avatar nodes, item motion and accessible inspection. | Compare render output with graph, exercise controls and reduced motion |
| 7 · Rooms | Build authoritative membership, host controls, short codes, invite QR, live offers, guest reconnect, migration, moderation and results. | Independent sessions, capacity, departure, access denial and missed event recovery |
| 8 · Transfer | Synchronize reveal times, optional audio and haptics. Calibrate screen positions with markers and damp jitter. Never write physical receipts from visual events. | Clock offset, late joins, marker loss and device lab |
| 9 · Plaza | Develop one navigable scene first. Inspect stands, offer or save, animate loops. Scale detail and add seasonal, campus and party lighting. | Frame times, context loss, camera and touch controls, disposal |
| 10 · Gestures | Explicit permission, local landmarks, calibration, swipe, pinch, palm pause, rotation and stop. | Deterministic gesture traces, denial, tab hiding and phone trial |
| 11 · Chat | Keep group and pair permissions. Add presence, receipts, counters, reports and decisions. | Non-members denied, blocks, delayed events, history |
| 12 · Meetup | Suggest public places, estimate distance, schedule, export calendar, arrival and expiring codes. Confirm each handover and retain dispute evidence. | No single participant can finish a circle. Test replay, cancellation, reviews and history. |
| 13 · Recommendations | Combine saved items, location, preferences and history. Evaluate hypothetical edges with the actual graph. | Counterfactuals change counts without mutating data |
| 14 · Impact | Aggregate completed handoffs, categories, months, history and milestones within catalog boundaries. | Empty and mixed catalogs, distinct bundle items, no speculative savings |
| 15 · Presenter | Nine controllable scenes in two minutes. Isolate simulation, run the real engine, allow QR joining, removal, fallback and replay. | Rehearsal offline and with multiple clients |
| 16 · UX | Refine onboarding, inventory, discovery, scanner, exchanges, social, history and projector surfaces. Preserve routes, touch targets and focus. | Desktop, tablet, 440 × 956, small phones, projector and real Safari |
| 17 · Reliability | Profile builds, graph and GPU. Lazy-load expensive paths, test network recovery and concurrent actions. | Measured reports with test scope and hardware |
| 18 · Security | Review auth lifecycle, rate limits, RPC grants, storage, input, location, retention and deletion. | Hostile inputs and isolated negative authorization tests |
| 19 · Delivery | Record build, API, migrations, presentation steps, staging requirements, rollback and troubleshooting. | Repeatable clean install, test and build. External deployment requires separate approval. |

## Design research

- [Balls Out](https://github.com/zivezab/balls-out) separates the projector host from players and synchronizes room state. Keep the host out of the list of offers unless they contribute one.
- [AstraLight](https://github.com/0xjunwei/AstraLight) supports optional corner tracking and a rescan when screen edges fail. Use an independent timing path for a reveal during tracking loss.
- [Diveworld](https://github.com/perizen1/Diveworld-Shipmas) lets the viewer discover activity at different depths. Direct attention to one handoff at a time with light and movement.
- [Pathfolio](https://github.com/bbrendalau-cmd/Pathfolio) requires a return to centre before the next swipe. Keep gesture and ordinary button actions equivalent.

No artwork or implementation code from these references is required.
