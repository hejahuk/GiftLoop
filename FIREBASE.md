# Firebase setup

The standalone demo needs no cloud project. Connecting Firebase adds optional Google sign-in under Profile and stores signed-in users' data separately from demo data.

## Connect a project

1. In the Firebase console, create a project and register a web app. Enable Google in Authentication → Sign-in method. Add your development and deployed hosts under Authorized domains, including `localhost` for local development.
2. Create a default Firestore database and a default Cloud Storage bucket. Cloud Storage requires the Blaze billing plan. Consider setting budget alerts before inviting users.
3. Run `cp .env.example .env.local`. Copy the web app configuration into its matching `VITE_FIREBASE_*` fields. Only the public client configuration belongs here. Keep service account keys out of Vite.
4. Run `npx firebase login`, then `npx firebase use --add` and select your project. Check the selected project with `npx firebase use`.
5. Run `npm run deploy` to build the app and deploy Hosting, Firestore rules and Storage rules. When the CLI requests access for Storage rules to read Firestore, grant that permission for chat membership checks. Review existing rules before deploying to a shared project, because deployment replaces them.
6. For local development run `npm run dev`. Restart Vite or rebuild after changing environment variables. Use Profile to switch from the sample data to Google sign-in. Test with two distinct Google accounts in separate browser profiles.

## Verify without a cloud project

With Node.js 22.12+ and JDK 21+ installed, run `npm ci` and `npm run test:firebase`. The CLI downloads emulator binaries on first use, then starts Auth, Firestore and Storage on local ports 9099, 8180 and 9199. The integration test uses isolated emulator accounts, exercises real-time updates, attempts unauthorized writes and races two swaps for one item.

For an interactive local emulator session, use these values in `.env.local` and run `npx firebase emulators:start --project demo-giftloop --only firestore,auth,storage` in a separate terminal before `npm run dev`.

```dotenv
VITE_FIREBASE_API_KEY=emulator-only
VITE_FIREBASE_AUTH_DOMAIN=demo-giftloop.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=demo-giftloop
VITE_FIREBASE_STORAGE_BUCKET=demo-giftloop.appspot.com
VITE_FIREBASE_APP_ID=demo-giftloop-web
VITE_FIREBASE_USE_EMULATORS=true
```

Open Vite at `http://127.0.0.1:5173` on the same computer as the emulators, adjusting the port if necessary. Select **Profile → Sign in with Google** and create a test account in the emulator popup. Allow the sign-in helper to load before submitting. The Google browser SDK may still need internet access to load its scripts. Repeat in a second browser profile to test a live swap. Remove these test values before building for deployment.

## Data and security

- Signed-in members can read listings and public profiles. Only the owner can edit active items, profile details or private notification preferences. Deleting a listing leaves a redacted record to prevent ID reuse.
- The client checks reciprocal categories on save. A new session also checks for matching work interrupted by tab closure. The sorted listing IDs identify one pair. Rules independently check ownership, eligibility, category membership and both listing revisions. An edit requires fresh consent. A decline leaves both items available for other pairs.
- The second acceptance reserves both listings and confirms the match in one Firestore transaction. The rules cross-check all three writes. Either party can mark a confirmed exchange complete. Other pending matches involving a reserved item become unavailable.
- After completion, each participant can give the other person a single whole-star rating from 1 to 5. A transaction adds a private, immutable rating and updates the recipient’s public rating count and total. Firestore checks both writes through a private index. Only the author can read the individual record. People may still infer scores from changes to a public average, especially with few reviews.
- Only participants can read the match and conversation. Messages can be sent while pending or confirmed. Storage accepts JPEG uploads up to 5 MiB in owner-specific paths. Treat Firebase download URLs as private bearer links. Anyone given a tokenized URL can use it. Removing a listing does not purge uploaded files.
- This version targets small groups. It subscribes to the catalog and the member's conversations, and delivers notifications in the app. For larger deployments, paginate queries, move discovery to a trusted Firestore trigger, add media retention and rate limiting, and review billing.
