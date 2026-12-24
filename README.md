# GiftLoop

[Open GiftLoop on Firebase Hosting](https://giftloop-hejahuk.web.app/). See [Firebase setup](docs/FIREBASE.md) for the Spark plan, local emulators, and Firestore rules.

GiftLoop finds cashless swaps between two people and circular exchanges with up to eight participants. List an item, rank what you want and open **Matches → Loop Finder** to see who gives and receives each item. Everyone approves before reservation and separately confirms their own physical handover.

[Roadmap](ROADMAP.md) · [Progress and limitations](PROGRESS.md) · [Architecture](docs/ARCHITECTURE.md) · [Matching benchmarks](docs/PERFORMANCE.md)

## Upgrade checkpoint

GiftLoop supports personal accounts, item listings, image recognition, circular matches and physical handovers. [Live rooms](https://giftloop-hejahuk.web.app/#live) support private and public towns with 2 to 100 people, including the host. Each individual exchange involves 2 to 8 owners. Several groups can swap in one round. Avatars represent the people in your room. You choose whether to share your profile picture.

### Play in GiftLoop Town

Choose **Play** on [My Items](https://giftloop-hejahuk.web.app/#items), Explore or Live. GiftLoop resumes your newest available room or creates a private 100-seat town. Share the invitation from the people menu. A new private town starts with you, wildlife and empty market stalls. Only people who join that room can see your avatar.

The game opens full screen. Walk the outer boulevard through nine neighborhoods, cross the canal and find the ducks, rabbits and birds. Tap **Map** for the numbered stalls or use the people menu to find a person or gift and walk to their stall. **Room** closes the game and keeps your seat. **Leave room** removes your seat and offer.

### Run a live swap

1. Sign in before listing to keep your items across devices. Guests can join with a room-only gift. Open [Live](https://giftloop-hejahuk.web.app/#live) and enter a public room or create one. Choose a name, theme and size. The host counts toward capacity and can use **Projector** without contributing a gift.
2. Share the QR code, invitation link or eight-character code. Use a nickname. Anyone with the invitation can enter a private room. Public rooms also appear in the lobby.
3. Use the list to inspect gifts and make picks. To enter town, select **Play**. Walk with WASD or arrow keys, drag the joystick on a phone, or tap a path. Drag the scene to turn. Tap a stand to see the gift.
4. Select an available listing or add a room-only gift with a photo, condition, category, brand and description. Only people in the room can view a room-only preview. A shared marketplace listing remains visible in the marketplace. Choose up to three other gifts in preference order. A three-person loop works when A picks B's gift, B picks C's and C picks A's.
5. Confirm on each participating screen. For optional alignment, open **Align phone screens** and display the individual markers. The host uses **Scan screens** to frame at least two markers together and **Use positions** to save the layout. Keep the screens in place, or scan again after moving. Only relative positions and angles leave the host browser. Unscanned phones use the timed horizontal animation. Camera access is optional.
6. The host starts the exchange. Leave the tab visible. Sound and supported vibration are optional. Results describe an on-screen exchange. For an all-listing loop, each owner can separately agree to reserve their item. Unanimous agreement creates or confirms a marketplace exchange with a chat. Arrange the meetup and confirm actual receipts there.
7. Use **New round** to clear offers and keep the last ten results. **Close room** removes the room for everyone. Access expires after four hours. Closing the room leaves separately reserved swaps intact.

For an isolated three-guest check, set `GIFTLOOP_ROOM_URL` to a local build connected to the Firebase emulators and run `npm run test:rooms`. It checks movement, photos, reconnect and a timed exchange in a temporary room.

- **Add item** accepts camera or gallery photos. You can crop the cover, reorder extra photos and save a draft. A signed-in draft is local to this browser. A guest draft is held in memory. Use **Discard draft** on shared computers.
- **Suggest from photo** runs a local object detector. Review any suggestions and supply the brand, condition and value yourself. First use downloads the model and runtime from the app host. The build copies MediaPipe's WASM files from the locked npm dependency.
- **Wanted items** accepts ranked categories and exact items. Choose at least three distinct options on new regular listings. Expand **Details & exchange limits** for exclusions, location, time, condition and value rules.
- **Profile** includes email access on configured projects, private preference settings and unblock controls. Reports go to Firestore for operator review.
- **Confirm handover** records only the current participant's confirmation. Public meetup scheduling, calendar export and optional short-lived codes are available after reservation. Enter the supplier's code manually or use a phone QR reader. Codes expire after five minutes. Cancellation releases reservations before the first receipt. Disputes freeze completion pending operator review.

## Quick start

Use Node.js 22.12+ and npm. The current release is on `main`.

```sh
git clone https://github.com/hejahuk/GiftLoop.git
cd GiftLoop
npm ci
cp .env.example .env
```

Fill in the public `VITE_FIREBASE_*` settings in your ignored `.env`, then follow the [Firebase emulator setup](docs/FIREBASE.md#local-development-with-emulators) before running `npm run dev`. Keep credentials out of the repository.

## Android app with Tauri 2

The APK embeds the Vite build. It needs no development server. The web app still runs with `npm run dev` and builds to `dist/` with `npm run build` without Android or Rust tooling.

1. Configure the public Firebase settings in `.env`. Vite embeds the public configuration, so rebuild after changing it.
2. Install stable Rust via rustup, JDK 21, and Android Studio with Android SDK Platforms 36 and 37.0, Build Tools 36.0.0 and 37.0.0, Platform Tools and a side-by-side NDK (e.g. 27.2.12479018). Set `JAVA_HOME`, `ANDROID_HOME` and `NDK_HOME` to the JDK, SDK and versioned NDK directories. Accept the SDK licenses.
3. From the repository root run the following commands. The generated Android project is already included.

```sh
rustup target add aarch64-linux-android
npm run android:apk
find src-tauri/gen/android/app/build/outputs/apk -name '*debug.apk'
```

Install the resulting debug APK on an ARM64 Android phone by opening the file or running `adb install -r path/to/file.apk` with USB debugging enabled. A different debug signing key requires uninstalling the previous build first. This build is for sideloading. Play Store distribution requires a release signing key. For live development with a connected phone run `npm run android:dev`. Desktop development uses `npm run desktop:dev` with the [platform prerequisites](https://v2.tauri.app/start/prerequisites/).

For a cloud build, open **Actions → Android APK → Run workflow** and download **GiftLoop-Android**. Set the public `VITE_FIREBASE_*` repository variables for the build. GitHub Actions cannot read your ignored local `.env`.

## Sign-in setup

Use the [Firebase Authentication setup](docs/FIREBASE.md#enable-sign-in-methods-one-time-console-step) for anonymous guests, Google and email/password sign-in.

## Swap Room

Open a pending two-person match to see each person’s approval beside their offer. Select **Change offer** to choose another active listing or add one. A label highlights the categories your partner wants. Sending the replacement closes the original conversation and asks both people to approve the new trade. Messages stay with their original item pair. If the proposed items already have a pending match, you can view it without changing either offer.

## Loop Finder

Open **Matches → Loop Finder** to see circles of three to eight people based on active listings and public wanted categories. Tap a handoff to see the item’s description and owner. **Accept & invite both** records your approval and opens a separate group chat. For larger groups, choose **Accept & invite group**. Every other participant can accept or decline. The items stay available until everyone agrees. Reserving them closes competing offers, and editing an item cancels the pending invitation. Each person can review the person they received their item from.

In Ready to Swap, try Emma → Alex → Daniel → Emma. Emma passes the bottle to Alex, Alex passes the headphones to Daniel, and Daniel passes the power bank to Emma. The invitation is optional, so the existing two-person matches still work. Older clients continue to receive two-person conversations only.

## Eco Garden

Open **Profile** to see your garden. Completed swaps count once each. The illustration changes from a packet of seeds to a sprout, a leafy plant, flowers and finally a garden at 0, 1, 5, 10 and 50 swaps. Pending and arranged swaps start growing your garden only after completion. The brief growth animation follows the system’s reduced-motion setting.

## Interactive gift

Tap the gift or move the pointer over it on the welcome screen or the match banner. It also greets visitors once on the welcome screen. GiftLoop loads Three.js separately and stops rendering after each short animation. The same gift appears as a still image when reduced motion or data saving is enabled, or WebGL 2 is unavailable.

## Explore and exact requests

1. Open **Explore** to browse other people’s active listings. Search by item, category, name or location, or use **Same city**. Choose a listing, select one of your active items and tap **Send request**. **List a new item to offer** opens the editor with that listing already selected.
2. You can also add or edit your listing and use **Wanted items → Choose exact items**. Pick multiple listings, categories or both. Matching by category requires reciprocal interest. Each newly selected listing gets its own request even when the owner wants something else.
3. The recipient sees the offer in **Matches** and, when match notifications are enabled, in the in-app notification bell. Either person can message, accept or decline. Both must accept before either item is reserved.
4. A decline leaves both items active. To try again, either person can find the listing in **Explore**, choose the same offer and tap **Request again**. The pair keeps its chat and starts with no approvals. Editing a description alone won’t resend a declined exact request.

## Persistence and privacy

Firebase Auth identifies the current user. The web client uses Firestore transactions for listings, swaps, chat and live rooms. Firestore rules govern access. Photos are compressed into Firestore documents. Share room links only with intended participants.

## Verification and hosting

- `npm test` runs the unit tests, including marketplace, room and rendering checks.
- `npm run build` checks TypeScript and produces `dist/`.
- [Firebase setup](docs/FIREBASE.md) covers local emulators, the smoke check and deployment to Firebase Hosting.

The main listing images and gift illustration were generated for this app. See [photo credits](CREDITS.md).

### Swipe to Swap

In Explore, switch to **Swipe**. Left skips a card for this deck, up saves it to your private wishlist, and right opens the offer picker. Sending a request always needs confirmation. The same actions work with buttons. Saves follow your GiftLoop account and disappear when the listing is withdrawn or reserved.

Drag a card’s heart into the floating heart tray on a phone or desktop, or tap the heart to toggle it. Open the tray to see saved listings without search filters.

**Explore → Map** groups listings around city or district centers. The app never requests GPS or sends profile text to a geocoder. OpenStreetMap receives tile coordinates when you open the map. Areas without a recognized location remain in the list. The bundled city index uses [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered to capitals and larger cities and rounded to two decimals. Rebuild with `python3 scripts/map-cities.py cities15000.zip` using the [GeoNames export](https://download.geonames.org/export/dump/).

### 3D item viewer

In the listing editor, expand **3D item viewer** and upload up to 11 additional angles in rotation order. The cover is frame one. Drag horizontally in the detail view or use the arrow buttons to turn the item. This viewer steps through the actual photos and does not infer unseen surfaces.

### Build a bundle

Choose a listing in Explore or open a pending two-person swap and select **Build a bundle**. Drag items to your box or tap to toggle them. Include three to eight items total, up to four per side. A replacement opens a separate conversation for that set and requires both approvals. Every item is reserved in a single transaction. An edit or competing reservation cancels the entire pending bundle.

Inside **Build a bundle → Swap table**, switch between the two inventories. Drag a card to its owner’s side or tap it. A trade of one item each uses a normal exact request. A larger selection uses bundle approval.

### Mystery Box

Under **Add item → Mystery Box**, choose an estimated value band in Singapore dollars and wanted categories. GiftLoop matches only reciprocal boxes in the same band. No cash changes hands. The category, condition, wants and band are public. Restricted Firestore documents conceal names, descriptions and photos until after completion. Regular listings, bundles, exact requests and loops cannot use these sealed items.

Once a mystery exchange is marked complete, swipe the red ribbon to the right or press **Unwrap gift** in the swap details. Reveals are independent and saved per recipient. Reopen a completed gift from **My Items → Swapped**.

### Exchange moments

A live offer appears in a small trading box. On mutual approval, the two photos briefly join into the GiftLoop symbol. These animations respect reduced motion and do not replay when you open history. Open a completed swap in **My Items → Swapped → Before & after** and drag the divider or use arrow keys to compare what you gave and received. For bundles you can choose which items to compare.

## Email accounts

Enable Email/Password in Firebase Authentication. In GiftLoop, use **Profile → Continue with email** to register or sign in. Password resets use the email link from Firebase.
