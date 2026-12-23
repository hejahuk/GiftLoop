# GiftLoop

> **Backend migrated to Firebase.** See [docs/FIREBASE.md](docs/FIREBASE.md) for Firebase setup, local Emulator Suite instructions, Blaze deployment checklist, and security rules overview.

GiftLoop finds cashless swaps between two people and circular exchanges with up to eight participants. List an item, rank what you want and open **Matches → Loop Finder** to see who gives and receives each item. Everyone approves before reservation and separately confirms their own physical handover.

[Roadmap](ROADMAP.md) · [Progress and limitations](PROGRESS.md) · [Architecture](docs/ARCHITECTURE.md) · [Matching benchmarks](docs/PERFORMANCE.md)

## Upgrade checkpoint

GiftLoop supports personal accounts, item listings, image recognition, circular matches and physical handovers. [Live rooms](https://giftloop-swap.tiledrook8.chatgpt.site/#live) support private and public towns with 2 to 100 people, including the host. Each individual exchange involves 2 to 8 owners. Several groups can swap in one round. Avatars represent the people in your room. You choose whether to share your profile picture.

### Play in GiftLoop Town

Choose **Play** on [My Items](https://giftloop-swap.tiledrook8.chatgpt.site/#items), Explore or Live. GiftLoop resumes your newest available room or creates a private 100-seat town. Share the invitation from the people menu. A new private town starts with you, wildlife and empty market stalls. Only people who join that room can see your avatar.

The game opens full screen. Walk the outer boulevard through nine neighborhoods, cross the canal and find the ducks, rabbits and birds. Tap **Map** for the numbered stalls or use the people menu to find a person or gift and walk to their stall. **Room** closes the game and keeps your seat. **Leave room** removes your seat and offer.

### Run a live swap

1. Sign in before listing to keep your items across devices. Guests can join with a room-only gift. Open [Live](https://giftloop-swap.tiledrook8.chatgpt.site/#live) and enter a public room or create one. Choose a name, theme and size. The host counts toward capacity and can use **Projector** without contributing a gift.
2. Share the QR code, invitation link or eight-character code. Use a nickname. Anyone with the invitation can enter a private room. Public rooms also appear in the lobby.
3. Use the list to inspect gifts and make picks. To enter town, select **Play**. Walk with WASD or arrow keys, drag the joystick on a phone, or tap a path. Drag the scene to turn. Tap a stand to see the gift.
4. Select an available listing or add a room-only gift with a photo, condition, category, brand and description. Only people in the room can view a room-only preview. A shared marketplace listing remains visible in the marketplace. Choose up to three other gifts in preference order. A three-person loop works when A picks B's gift, B picks C's and C picks A's.
5. Confirm on each participating screen. For optional alignment, open **Align phone screens** and display the individual markers. The host uses **Scan screens** to frame at least two markers together and **Use positions** to save the layout. Keep the screens in place, or scan again after moving. Only relative positions and angles leave the host browser. Unscanned phones use the timed horizontal animation. Camera access is optional.
6. The host starts the exchange. Leave the tab visible. Sound and supported vibration are optional. Results describe an on-screen exchange. For an all-listing loop, each owner can separately agree to reserve their item. Unanimous agreement creates or confirms a marketplace exchange with a chat. Arrange the meetup and confirm actual receipts there.
7. Use **New round** to clear offers and keep the last ten results. **Close room** removes the room for everyone. Access expires after four hours. Closing the room leaves separately reserved swaps intact.

Use migrations through 023 with anonymous authentication and Realtime. Set GIFTLOOP_ROOM_URL to a configured app URL and run npm run test:rooms for an opt-in three-session check. It creates a temporary private room, tests movement, a photo, details, guest recovery and a timed exchange, then closes the room. The separate [walkthrough](https://giftloop-swap.tiledrook8.chatgpt.site/#live/show) uses samples only.

- **Add item** accepts camera or gallery photos. You can crop the cover, reorder extra photos and save a draft. A signed-in draft is local to this browser. A guest or temporary demo draft is held in memory. Use **Discard draft** on shared computers.
- **Suggest from photo** runs a local object detector. Review any suggestions and supply the brand, condition and value yourself. First use downloads the model and runtime from the app host. The build copies MediaPipe's WASM files from the locked npm dependency.
- **Wanted items** accepts ranked categories and exact items. Choose at least three distinct options on new regular listings. Expand **Details & exchange limits** for exclusions, location, time, condition and value rules.
- **Profile** includes email access on configured projects, private preference settings and unblock controls. Reports go to the private reports table for operator review.
- **Confirm handover** records only the current participant's confirmation. Public meetup scheduling, calendar export and optional short-lived codes are available after reservation. Enter the supplier's code manually or use a phone QR reader. Codes expire after five minutes. Cancellation releases reservations before the first receipt. Disputes freeze completion pending operator review.

**Before a hosted rollout** back up the database and test migrations 016 through 023 in order on a staging copy of version 015. Use the updated client alongside these migrations. Old clients cannot complete exchanges after the new handover guard is installed. Merging SQL changes into main can start the automatic migration workflow. No hosted database is required for local tests.

## Quick start

Use Node.js 22.12+ and npm. The current release is on `main`.

```sh
git clone https://github.com/hejahuk/GiftLoop.git
cd GiftLoop
npm ci
cp .env.example .env
npm run dev
```

For live rooms, configure both public Supabase values as described below, restart Vite, and open the URL it prints. Leaving both values blank starts a temporary demo. It has four sample users, works entirely in memory and resets on refresh. Tabs are independent. The demo never saves data to browser storage. If Supabase fails, choose **Open temporary demo** on the error screen to use sample data. Reload to retry Supabase. Demo edits never sync.

## Android app with Tauri 2

The APK embeds the Vite build. It needs no development server. The web app still runs with `npm run dev` and builds to `dist/` with `npm run build` without Android or Rust tooling.

1. Follow Quick start through the .env step. Leave the two values empty for a standalone demo, or configure Supabase below. Vite includes public values in each build. Rebuild after changing them.
2. Install stable Rust via rustup, JDK 21, and Android Studio with Android SDK Platforms 36 and 37.0, Build Tools 36.0.0 and 37.0.0, Platform Tools and a side-by-side NDK (e.g. 27.2.12479018). Set `JAVA_HOME`, `ANDROID_HOME` and `NDK_HOME` to the JDK, SDK and versioned NDK directories. Accept the SDK licenses.
3. From the repository root run the following commands. The generated Android project is already included.

```sh
rustup target add aarch64-linux-android
npm run android:apk
find src-tauri/gen/android/app/build/outputs/apk -name '*debug.apk'
```

Install the resulting debug APK on an ARM64 Android phone by opening the file or running `adb install -r path/to/file.apk` with USB debugging enabled. A different debug signing key requires uninstalling the previous build first. This build is for sideloading. Play Store distribution requires a release signing key. For live development with a connected phone run `npm run android:dev`. Desktop development uses `npm run desktop:dev` with the [platform prerequisites](https://v2.tauri.app/start/prerequisites/).

For a cloud build, open **Actions → Android APK → Run workflow** on GitHub and download the **GiftLoop-Android** artifact. The workflow also runs on app changes pushed to main. The main repository uses the website's public Supabase URL and publishable key. In a fork, set both GitHub Actions repository variables below before building. If both are missing, Vite bundles an offline catalog. GitHub has no access to your ignored local .env. To test a live build, open Live and join a private room hosted on the website. For optional camera-based phone alignment, use a supported mobile browser as host.

## Connect Supabase

1. Use the automatic migration workflow below. For a manual installation, apply the remaining [numbered SQL files](supabase/migrations) in order, once each, as a database administrator. If you have already applied 001 and 002, start with 003. The demo migrations use the Supabase http and Vault extensions and require trigger privileges on the Auth tables. The migrations expect Auth, Storage and the default `supabase_realtime` publication. They create a private schema, authenticated RPCs, row-protected change feeds and a private bucket named `giftloop`. Leave the `giftloop` schema out of the Data API’s exposed schemas.
2. Enable **Authentication → Providers → Anonymous sign-ins** for automatic guest access. For returning users, follow [Google sign-in](#google-sign-in) below.
3. In the project’s Connect dialog, copy the API URL and **publishable** key into the local `.env`. Use a key beginning with sb_publishable_.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
```

4. Restart Vite. For a hosted build, set the same variables at build time and rebuild. Vite embeds these values in public JavaScript. **Never put the database password, secret key or service-role key in Vite variables.** The application needs none of them.

## Google sign-in

GiftLoop opens on **My Items**. Choose **Sign in with Google** here or in **Profile**. No separate application server is required.

### Create a Google client

1. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), configure the consent screen and create a **Web application** OAuth client. Both the website and Android app use this client through hosted Supabase. Use the basic email and profile scopes. If your project is in testing, add the Google accounts you plan to use as test users.
2. Add `https://<project-ref>.supabase.co/auth/v1/callback` to Google's **Authorized redirect URIs**, replacing the placeholder with your project reference. Copy the exact callback URL from Supabase → Authentication → Providers → Google.
3. Enable the provider using either the command or the dashboard below. SQL migrations do not configure OAuth.

### Configure with the setup command

On a trusted machine, copy the optional fields from [.env.example](.env.example) into the ignored .env. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `SUPABASE_ACCESS_TOKEN` (a [Supabase personal access token](https://supabase.com/dashboard/account/tokens) with Auth configuration read/write access). List the exact web origins in `GIFTLOOP_WEB_ORIGINS`, separated by commas. Include the deployed HTTPS origin and any development ports you use. Run `npm run setup:google` once.

The command updates the Google provider credentials on the project specified by `VITE_SUPABASE_URL`. It adds the web and Android callbacks and preserves existing redirects. Remove the setup credentials when finished. Keep secrets out of all `VITE_` variables, Android builds, source control and chat. Only the public Supabase URL and publishable key are needed to run GiftLoop.

### Configure in the dashboard

Enter the client ID and secret in Supabase → Authentication → Providers → Google, enable the provider and save. This route requires no setup credentials in .env. In Authentication → URL Configuration → Redirect URLs, allow these entries, replacing the production origin with your own. The wildcard covers a per-request identifier.

```text
http://localhost:5173/oauth-callback.html?request=*
http://127.0.0.1:5173/oauth-callback.html?request=*
https://your-app.example/oauth-callback.html?request=*
com.hejahuk.giftloop://auth/callback
```

### Try it

Serve `/oauth-callback.html` as a static file at the app origin. Allow the sign-in popup and keep the original tab open. On Android, keep the app running until the system browser returns to GiftLoop. The original tab or WebView uses its in-memory PKCE verifier to exchange the returned code. Check that Profile displays the Google account, sign out, and sign back in to confirm your profile returns. Use separate browser profiles for two-person swap testing.

**Session behavior.** On the hosted HTTPS site and localhost, Google or email sign-in survives refreshes in the same browser tab. GiftLoop keeps the signed-in Supabase session in `sessionStorage`, scoped to the app origin and project. Sign out to clear it. Google provider tokens, PKCE verifiers, ordinary guest sessions and swap data stay out of browser storage. Native builds and insecure browser contexts keep authentication in memory.

Joining or creating a live room allows the guest session to resume in this secure tab until leaving the last room or its expiry. Otherwise refreshing as a guest creates a new guest identity. Guest listings remain in Supabase but the old guest loses access. Google sign-in switches accounts and does not transfer guest listings. Sign in before posting to retain access. This migration starts with empty live tables. It does not import or erase data left by older browser or Firebase versions.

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

## Shared hackathon demo

Open [GiftLoop](https://giftloop-swap.tiledrook8.chatgpt.site) in a guest tab. The sample profile grid is under **Try sample profiles** on **My Items** for guests with no listings, and always under **Profile** for guests. If you’re using Google, open a separate private window to try the shared demo. Normal guests and Google users keep their own catalog. The four demo profiles share a separate catalog, so everyone trying the demo can access its conversations by switching users. Keep all personal information out of it.

| Profile | Offers | First choice |
|---|---|---|
| Emma Tan | Insulated Water Bottle | Headphones |
| Alex Lim | Wireless Headphones | Water bottle |
| Priya Sharma | Everyday Backpack | Power bank |
| Daniel Lee | Portable Power Bank | Backpack |

1. Choose **Continue as Emma**, then **Profile → Reset Demo**. Select a mode, enter the private presenter code and confirm. Reset affects the four shared accounts together and discards their current exchanges. Tell other presenters before resetting.
2. For **Fresh Start**, tap **Add item**. Each account’s first listing has an editable example to speed up recording. Tap **List item** to publish. Use **Profile → Switch Demo User** to post Alex’s headphones. Show the resulting match, chat and approve from both sides. Repeat for Priya and Daniel. **Arranged** is the existing confirmed state after both people approve.
3. **Ready to Swap** restores all four listings and creates two pending pairs via the ordinary matching engine. Each starts with zero approvals. Both reset modes clear demo-only listing rows, chats, ratings, approvals and read markers. Existing private photo objects are retained, as with regular listing deletion.

### Provisioning and security

The deployed project is already provisioned. To reproduce on another project, apply the migrations, configure the database secret, set the workflow's **PROJECT_ORIGIN** to the correct Supabase origin and use a separate private code. Generate the code with a password manager or 20 random bytes encoded as base64url, then hash the exact code with SHA-256, omitting the final newline. Only the digest belongs in `scripts/demo/presenter.sha256`. Never store the code, passwords, service keys or database URL in frontend variables.

- [GiftLoop demo accounts](.github/workflows/demo.yml) runs a disposable Supabase stack on GitHub Actions. The Supabase Auth Admin API creates four confirmed email accounts with independent random passwords. The authenticated database migration imports only these new users and their email identities, with no sessions, and stores each password in Supabase Vault. An existing unregistered email or incomplete registry stops setup. Running it again with an intact registry preserves progress.
- After provisioning, run `python3 scripts/demo/activate.py` from the repository root with the two Vite settings and `GIFTLOOP_PRESENTER_CODE` loaded securely into the process environment. This signs in to the hosted project as each demo account, uploads the eight JPEGs through the private Storage policies and activates Ready to Swap once. Re-running activation preserves progress. The selector stays hidden until all eight objects exist.
- The authenticated `giftloop_demo_login` RPC only accepts a guest or designated demo session. It resolves a fixed username to a registered Auth UUID, calls the hosted password-grant endpoint using a Vault credential, checks the returned UUID and returns only that user's session tokens and ID. Rate limits are 16 attempts per caller and 48 overall per minute. Switching revokes the current local session, clears cached URLs and reloads the new identity. Do not expose the private `giftloop` or `vault` schemas through the Data API.
- Database triggers block credential changes, identity transfers and MFA enrollment on the shared accounts. Reset requires a demo session, an explicit confirmation and the high-entropy presenter code. The server limits reset attempts to eight per minute. To rotate the code on an existing installation, update `giftloop.demo_settings.presenter_digest` for row 1 through an administrative database connection with the new SHA-256 hex digest. The provisioning job deliberately preserves existing settings.
- **Live test** runs only with explicit opt-in. Set `GIFTLOOP_DEMO_URL` to the deployed HTTPS origin and pass `GIFTLOOP_PRESENTER_CODE` privately to `npm run test:presenter`. It resets the four accounts, posts the items, chats and arranges both swaps, then returns the demo to Ready to Swap. Run it outside any active presentation.

## Offline demo walkthrough

With both environment values blank, open **Matches → Same city** as Min. Alice offers headphones for Min’s water bottle. Try **Message** and the calendar button to suggest a public meetup. Alice already accepted this example. Choose **View swap → Accept swap** to reserve the items, then **Confirm handover** after the simulated physical meeting. Switch to Alice to confirm her side as well. Open the item under **Swapped** to rate your partner.

For a fresh match, list a Toy as Min and select Mug, Backpack and Phone as wanted items. In the same tab, use **Profile → Switch demo user → Alice Chen**. Offer a Phone and request Toy, Umbrella and Tripod. Switch users to chat and approve from each side. **Profile → Reset demo** restores the sample data.

To test a one-sided request, reset the demo and offer Min’s **Monstera Plant** for Alice’s **Wireless Headphones** in **Explore**. Switch to Alice and open the bell. Decline the plant offer, switch back to Min and use **Request again** to try a second time.

## Persistence and privacy

- The private Postgres tables hold profiles, preferences, read markers, listings, matches, chat and ratings. The RPCs derive identity from `auth.uid()`. Clients cannot directly modify the private tables. Each participant sees their own messages and rating submissions, plus profile score averages and counts.
- App users, including guests, can see active listings, wanted categories and the owner’s name, photo, general location and aggregate rating. The snapshot returns the full list of exact selections only to the listing owner. Requests and chats are visible to the participants.
- A save checks categories and exact selections, prevents self-matches and deduplicates sorted item pairs. Editing starts fresh approvals. Sending an offer from Explore leaves approvals on other pairs intact. The second approval reserves both items in a transaction and cancels competing matches. Each person must confirm their own physical handover before completion. Each can rate the other once.
- The database serializes catalog changes with an advisory lock. Realtime sends a shared catalog revision for listing changes and private updates for requests and chats. Clients refresh their filtered snapshot, with a 30-second refresh to cover missed events. Each snapshot includes the active catalog, so this design targets small hackathon groups.
- Images are resized to JPEG and uploaded to a private Supabase Storage bucket. Signed-in users can access listing and profile photos. Chat photos require match membership. Signed URLs grant anyone with the URL access for up to an hour. Deleting a listing does not erase uploaded files. Review existing Storage policies, guest cleanup, quotas and abuse protections before opening a public service.
- Same city compares the final comma-separated part of the general location. Enter a city or “Neighborhood, City”. No GPS is needed.

## Verification and hosting

- `npm test` runs demo tests and applies the SQL migration to in-memory PostgreSQL with simulated Supabase roles, Auth and Storage tables. It checks matching, access control, conflicting confirmations, chat, ratings and read markers.
- `npm run test:oauth` exercises the Supabase SDK with simulated provider responses. It checks PKCE, account switching, cancellation, disabled Google sign-in, web session restoration, token renewal and sign-out cleanup.
- `npm run test:e2e` runs the temporary demo in mobile and desktop Chromium. Install with `npx playwright install chromium` if system Chromium is unavailable.
- `npm run build` checks TypeScript and produces `dist/`. Use `npm run preview` for a local production check. Serve the app at the root of an HTTPS origin.
- Firebase Hosting remains an optional static host. With the Firebase CLI installed and a hosting project selected, `npm run deploy` deploys hosting only. It never deploys database or storage rules.

The main listing images and gift illustration were generated for this app. See [photo credits](CREDITS.md).

## Automatic Supabase migrations

For a new database, follow these steps once.

1. In Supabase **Connect**, copy the **Session pooler** PostgreSQL URI (port 5432). Replace the password placeholder with the URL-encoded database password. Use a trusted local tool to encode special characters. Use SSL.
2. Add the full URI as a [GitHub Actions repository secret](https://github.com/hejahuk/GiftLoop/settings/secrets/actions/new) named `SUPABASE_DB_URL`. Keep it out of the app, .env and source control. Only trusted maintainers should be able to push to main.
3. Open [Supabase migrations](https://github.com/hejahuk/GiftLoop/actions/workflows/supabase.yml), choose **Run workflow** on **main** and check that it succeeds. Retry GiftLoop. Future pushes that change SQL files in `supabase/migrations/` on main automatically apply pending migrations. Add a new timestamped migration for each change. The CLI tracks applied versions.

If you already installed 001 manually, verify that it matches the committed SQL before enabling this workflow. Record it once with `supabase migration repair 001 --status applied --db-url "$SUPABASE_DB_URL"` from a trusted shell with that secret set. Skip repair on a fresh database. Auth provider settings remain separate.

## Guest access troubleshooting

If Supabase reports “Anonymous sign-ins are disabled”, the project owner must enable anonymous sign-ins for the no-login startup flow. On Supabase Cloud, open Authentication → Sign In / Providers, enable Anonymous Sign-Ins and save. With the official self-hosted Docker Compose setup, set `ENABLE_ANONYMOUS_USERS=true` in the **server** .env and run `docker compose up -d auth` in the Supabase Docker directory. This sets `GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED` on the Auth container. Tap **Try again** in GiftLoop. This server change requires no APK rebuild.

### Swipe to Swap

In Explore, switch to **Swipe**. Left skips a card for this deck, up saves it to your private wishlist, and right opens the offer picker. Sending a request always needs confirmation. The same actions work with buttons. Saves follow your Supabase account and disappear when the listing is withdrawn or reserved.

Drag a card’s heart into the floating heart tray on a phone or desktop, or tap the heart to toggle it. Open the tray to see saved listings without search filters.

**Explore → Map** groups listings around city or district centers. The app never requests GPS or sends profile text to a geocoder. OpenStreetMap receives tile coordinates when you open the map. Areas without a recognized location remain in the list. The bundled city index uses [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered to capitals and larger cities and rounded to two decimals. Rebuild with `python3 scripts/map-cities.py cities15000.zip` using the [GeoNames export](https://download.geonames.org/export/dump/).

### 3D item viewer

In the listing editor, expand **3D item viewer** and upload up to 11 additional angles in rotation order. The cover is frame one. Drag horizontally in the detail view or use the arrow buttons to turn the item. This viewer steps through the actual photos and does not infer unseen surfaces.

### Build a bundle

Choose a listing in Explore or open a pending two-person swap and select **Build a bundle**. Drag items to your box or tap to toggle them. Include three to eight items total, up to four per side. A replacement opens a separate conversation for that set and requires both approvals. Every item is reserved in a single transaction. An edit or competing reservation cancels the entire pending bundle.

Inside **Build a bundle → Swap table**, switch between the two inventories. Drag a card to its owner’s side or tap it. A trade of one item each uses a normal exact request. A larger selection uses bundle approval.

### Mystery Box

Under **Add item → Mystery Box**, choose an estimated value band in Singapore dollars and wanted categories. GiftLoop matches only reciprocal boxes in the same band. No cash changes hands. The category, condition, wants and band are public. A private table and separate Storage path conceal names, descriptions and photos until after completion. Regular listings, bundles, exact requests and loops cannot use these sealed items. The demo profiles are shared, so anyone switching to the owner’s profile can see its contents.

Once a mystery exchange is marked complete, swipe the red ribbon to the right or press **Unwrap gift** in the swap details. Reveals are independent and saved per recipient. Reopen a completed gift from **My Items → Swapped**.

### Exchange moments

A live offer appears in a small trading box. On mutual approval, the two photos briefly join into the GiftLoop symbol. These animations respect reduced motion and do not replay when you open history. Open a completed swap in **My Items → Swapped → Before & after** and drag the divider or use arrow keys to compare what you gave and received. For bundles you can choose which items to compare.

## Email accounts

Enable the Email provider and Confirm email. In [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates) include `{{ .Token }}` in both Confirm signup and Reset password. Use a test inbox on staging. Under Profile, open Continue with email. Confirm new accounts with the emailed code. Recovery uses a fresh code plus a new password. Guest listings remain on the guest account. A project with email template restrictions needs a configured sender or compatible templates before using the code entry flow.
