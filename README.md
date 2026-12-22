# GiftLoop

GiftLoop finds two people who want each other’s items, then gives them a private conversation to work out the exchange. It opens directly on **My Items**. There’s no login page.

## Run from source

Use Node.js 22.12 or newer and npm. Clone the repository and start the development server

```sh
git clone https://github.com/hejahuk/apptest.git
cd apptest
npm ci
npm run dev
```

Open the URL Vite prints, normally `http://localhost:5173`. With no environment file, the app loads four sample users and their items. The demo saves updates in IndexedDB and shares them between tabs in the same browser profile. Each tab can act as a different person. A browser that blocks IndexedDB uses a session in memory instead.

For a phone, use an HTTPS preview or Firebase Hosting. **Take photo** requests the rear camera on compatible mobile browsers. **Upload photo** opens the photo library or file picker. The browser resizes images to a maximum of 1,440 pixels on the long edge, strips embedded location metadata and exports JPEGs.

## Run the packaged demo

Run `npm run build` to create `dist/` or use the prebuilt copy in the separate GiftLoop demo archive. From the folder containing `dist/`, start a local web server with Python 3

```sh
python3 -m http.server 5173 --bind 127.0.0.1 --directory dist
```

Visit `http://127.0.0.1:5173` in your browser. The app expects a web server at the root path.

## Two-minute demo

1. Start as Min. Open **Matches** and turn on **Same city**. Alice’s headphones match Min’s water bottle. Sam lives in a different city and drops out of this view.
2. Open Alice’s match. Try **Message** before accepting. Send a photo or use the calendar button to suggest a public meeting place and time.
3. Choose **View swap → Accept swap**. Alice has already accepted this sample offer. Both items now appear under **In progress** and are unavailable to other matches.
4. Open the swap, select **Mark as completed**, and confirm. Open the item under **Swapped** to rate Alice. **Profile → Swap history** leads to the same completed exchanges.
5. Use **Profile → Reset demo** to restore the sample state. Reset replaces demo data across tabs in that browser.

### Show automatic matching from scratch

Open two tabs. In one, stay as Min. In the other, use **Profile → Switch demo user → Alice Chen**. Under **My Items → Add item**, give each listing a photo, name, category, condition and description. Choose each wanted item from the menu, one at a time.

| Person | Offers | Wants |
| --- | --- | --- |
| Min | Toy | Mug, Backpack, Phone |
| Alice | Phone | Toy |

Open **Matches**. Both users see the match even though Phone was Min’s third choice. Exchange a message between the tabs, then accept in each. You can also decline a pending match and verify that both listings stay active.

## Firebase and deployment

The app uses React, TypeScript, Vite and Tailwind CSS. Signed-in users use Firebase Authentication, Cloud Firestore and Cloud Storage. Demo data stays separate from Firebase.

1. Register a web app in a Firebase project. Enable the Google sign-in provider, authorize the app’s domains, and create the default Firestore database and Storage bucket. Firebase requires the Blaze plan for Cloud Storage.
2. Copy `.env.example` to `.env.local`, fill in the public web app configuration and restart Vite. Never put private keys in `VITE_*` variables.
3. Choose **Profile → Sign in with Google** to use live data. Signing out returns to the demo.
4. To publish, run `npx firebase login` and `npx firebase use --add`. Verify the target with `npx firebase use`. Run `npm run deploy` to build and deploy Hosting, Firestore rules and Storage rules. This replaces deployed rules. Review the target project first.

See [Firebase setup and security](FIREBASE.md) for emulator settings, rule coverage, Storage permissions and operational limits.

## How a swap works

- Active listings from different owners match when each item’s category occurs in the other listing’s wanted categories. One reciprocal pair is enough. Sorted listing IDs keep the pair unique.
- Saving a new or edited listing checks compatible offers. Editing an offer requires fresh approvals. A decline closes that conversation while keeping both listings available. Editing a listing can make the pair eligible again.
- The second approval reserves both items atomically. Competing swaps become unavailable. Either participant can complete a confirmed exchange. The chat then becomes read-only and each participant can submit one rating.
- The bell and navigation badges deliver in-app notifications. Preferences are per user. Unread indicators live on the device. Chat and notifications use live Firestore listeners or browser tab updates in demo mode.
- **Same city** compares the last comma-separated part of each general location, ignoring case and surrounding spaces. Enter a city or “Neighborhood, City”. No GPS data is collected.

## Test and build

| Command | What it checks |
| --- | --- |
| `npm test` | Matching, edits, declines, cross-tab updates, conflicting confirmations, completion, ratings and demo reset |
| `npm run test:e2e` | Mobile and desktop Chromium workflows with two independent tabs, gallery uploads, meetup proposals, preferences and history |
| `npm run test:firebase` | Real Firebase client operations against local Auth, Firestore and Storage emulators, including rejected writes and competing swaps |
| `npm run build` | Strict TypeScript checks and an optimized site in `dist/` |
| `npm run preview` | Serve the production build locally |

The browser tests use `CHROMIUM_PATH`, system Chromium at `/usr/bin/chromium` or Playwright’s browser. If needed, install it with `npx playwright install chromium`. Firebase emulators require JDK 21+ and download their binaries on first run. No live Firebase account is needed for tests.

## Code map

- `src/App.tsx` handles navigation, repository selection, alerts and shared overlays.
- `src/pages/` contains My Items, Matches, Chats and Profile. Shared UI and photo handling live under `src/components/`.
- `src/data/matching.ts` defines mutual matching, pair IDs and city comparison. Keep `categories.ts` and the category list in `firestore.rules` in sync.
- `src/data/demo.ts` and `src/data/firestore.ts` implement the same interface from `types.ts`. The Firebase SDK loads on demand.
- `firebase.json`, `firestore.rules` and `storage.rules` configure deployment and authorization. Automated tests are under `tests/`.

The gift illustration and six primary listing photos were generated for GiftLoop. Additional sample photos are from [Unsplash](https://unsplash.com/license). See [image credits](CREDITS.md). Demo names, locations and swaps are fictional.
