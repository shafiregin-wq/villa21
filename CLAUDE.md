# Villa 21 — notes for Claude

Shared flat expenses for three people: Regin ("regin"), TM ("tm") and Rafi ("rafi"), in AED (stored
as fils, `amountF`). Single-file PWA (`index.html`) on GitHub Pages + Firebase (anonymous auth,
Firestore). No build step. The owner (Regin) is not a developer: explain steps in plain words, one at
a time, with exact Firebase/Supabase/GitHub clicks.

## How changes go live
- Work on a branch, open a PR to `main`, merge it (the owner has asked for this flow). GitHub Pages
  publishes `main` in 1–2 minutes. Bump `VERSION` in `sw.js` when app files or the worker change.
- **Firestore rules** live in `firestore.rules`; after merging, the owner pastes the whole file into
  Firebase console › Firestore Database › Rules › Publish.
- **Notifications** go through the MITAK Supabase project (`shafiregin-wq/road-claims-`): table
  `villa_push` (`supabase/villa-push.sql`, safe to re-run) and Edge Function `villa-notify`
  (`supabase/functions/villa-notify/index.ts`, single file, no imports, pasted into Supabase › Edge
  Functions, "Enforce JWT verification" off). It shares `push_config` (VAPID keys) with MITAK's
  `notify` function.
- `config.js` holds the Firebase web config and `pushConfig` (function URL + Supabase publishable
  key). All public by design. The repo is public: never commit the villa code or personal data.

## Data and rules
- Everything is under `villas/v21-<CODE>/`: `meta/villa`, `meta/categories`, `expenses/{id}`
  (`type` "expense" | "payment", `paidBy`, `participants`, `split` {person: fils}, `createdBy`, …) and
  `devices/{auth uid}` = `{ person, at }`.
- **One phone, one person ("lock the phone only", no PIN):** a phone picks its person once; the device
  doc can be created but never changed or deleted. The app remembers `v21.lock` = `CODE:person`.
- **Own entries only:** create needs `createdBy == me` and (expense) `paidBy == me` / (payment) me is
  payer or payee. Update/delete only by `createdBy`. Older entries added for someone else stay with
  whoever added them (`paidBy` may not change).
- The app mirrors this: no "Paid by" chooser, Edit/Delete only on your own entries, "Paid" button
  only for debts you're part of, no person switcher in Settings.
- If the old rules are still published, picking a person works locally and the device doc is saved
  once the new rules are live.
- **Who owes who is person to person** (`pairwise`): each participant owes the payer their share, a
  payment counts the other way, each pair is netted, and nothing is routed through a third person
  (the owner found "simplified" debts confusing). Paying one person clears only that line.
- **Home:** the top card is *your* share of this month's expenses (resets each month) with a per-category
  line; the balance card shows your net plus one line per person. The Expenses tab keeps the villa total.

## Sync on iPhone
- iPhone Home Screen apps can resume from the background with a dead Firestore connection (new entries
  stop arriving, saves sit in the queue, and the notify call — sent only after the save is confirmed —
  never goes out). The app calls `Store.reconnect()` (disable/enable network + re-listen) whenever it
  comes back on screen or online. Unsynced entries show "⏳ Not synced yet".
- Settings › Help › **Check sync** reconnects and shows the server's view (connection, device record,
  entry count, pending uploads, villa code ending) so two phones can be compared from screenshots.
- `sw.js` fetches the page with `cache: "no-cache"`: GitHub Pages lets browsers keep it for 10 minutes.

## Notifications
The phone calls `villa-notify` with the villa code (stored server-side only as SHA-256 of
`"villa21:" + code`) and its person. Actions: `key`, `subscribe`, `unsubscribe`, `test`, `notify`
(`kind` "expense" with `shares`, or "payment" with `from`/`to`), `status` (phones per person, and
whether the asking phone's endpoint is signed up). `test`/`notify` return `{ sent, phones, failures,
reached, missing }`. Texts are built in the function, never taken from the phone. Sent for new
expenses/payments only, to everyone except the sender.
- A phone can be subscribed (and allowed in iPhone settings) while the server never got it. Settings
  › Notifications is a switch confirmed with `status`, re-subscribes automatically when the server
  lacks this phone, and lists who gets notifications. After a save, a toast says who was notified and
  who hasn't turned notifications on.

## Tests (run before every PR)
```
npm install
npm test             # villa-notify: Web Push crypto, messages, fake Supabase + decrypting fake phones
npm run test:rules   # firestore.rules + the app in Chromium (3 phones) on the Firebase emulators; needs Java
```
The sandbox blocks gstatic.com; the browser test serves the Firebase SDK from `node_modules/firebase`.
Without Firebase settings, the app offers sample data ("Look around with sample data").

## Uzbek Boys (`uzbek/`)
A trip copy of Villa 21 for regin, muhavya, fayaz, mohsin, served at `/villa21/uzbek/` with its own
`sw.js` (scope `uzbek/`), manifest, icons and `config.js`. Villa 21's `sw.js` ignores `/uzbek/` paths.
- Same Firebase project, Firebase app named "uzbekboys" (own sign-in and cache). Data under
  `trips/ub-<CODE>/`: `meta/trip`, `meta/categories`, `meta/settings` (`rate`: UZS per AED),
  `expenses/{id}`, `devices/{uid}`. Rules: the `trips` block in `firestore.rules`.
- Money in whole som (`amountS`, `split` in som). AED entries are converted when saved and keep
  `orig` = `{cur:"AED", amountF, rate, splitF}`. AED is shown alongside at the shared rate.
- No months: everything is the whole trip. Home shows the person's spend (own purchases + shares of
  splits), balance, pairwise debts. No funny messages.
- Notifications: Supabase function `trip-notify`, table `trip_push`, fingerprint
  SHA-256 of `"uzbekboys:" + code`. Expenses notify only the other people in the split; payments
  notify only the other person; "just me" expenses notify nobody (the app doesn't even call it).
- `npm run test:uzbek`: four phones in Chromium against a stand-in Firebase (tests/e2e/fake-firebase.mjs);
  `tests/rules/trip-rules.test.mjs` checks the real rules on the emulator.
