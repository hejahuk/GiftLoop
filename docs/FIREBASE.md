# GiftLoop Firebase Backend (Spark Free Plan)

GiftLoop runs **100% on the free Firebase Spark plan** — no Cloud Functions, no Firebase Storage, and no Blaze billing upgrade required.

- **Firebase Hosting:** serves the React + Vite app at `https://giftloop-hejahuk.web.app`.
- **Firebase Authentication:** Anonymous guest sign-in, Google Sign-In popup, and Email/Password accounts.
- **Cloud Firestore:** client-side ACID transactions (`runTransaction`), real-time `onSnapshot` listeners, and hardened security rules (`firestore.rules`).
- **Compressed Photos in Firestore:** photos are compressed client-side to lightweight JPEGs (`<= 800px`) and stored in rules-protected `media/{id}` documents (`box_contents/{id}` for sealed mystery boxes, `room_images/{token}` for live room previews).

## Enable Sign-In Methods (One-Time Console Step)

Open **Firebase Console → `giftloop-hejahuk` → Authentication → Sign-in method** and enable:
1. **Anonymous** (required for instant guest access)
2. **Google** (optional, for Google sign-in)
3. **Email/Password** (optional, for email accounts & password reset links)

## Local Development with Emulators

```sh
npm ci
npm run emulators
```

Set `VITE_FIREBASE_USE_EMULATOR=true` in `.env` and run `npm run dev`.

To run the end-to-end Auth + Firestore emulator smoke check:
```sh
firebase emulators:exec --project giftloop-hejahuk --only auth,firestore "npx tsx scripts/verify-emulators.ts"
```

The default Playwright configuration always uses the emulators. Start them for the demo project before running the browser checks.

```sh
firebase emulators:start --project demo-giftloop-e2e --only auth,firestore
```

## Deploy

```sh
npm run deploy
```

This builds `dist/` and deploys `firestore` (rules + indexes) and `hosting`.
