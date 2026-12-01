# Villa 21

Shared flat expenses for Regin, TM and Rafi: who paid what, who owes who, and a monthly summary.
It's a web app made for the iPhone Home Screen. The data is kept in Firebase (Firestore).

- **One phone, one person.** Each phone picks its person once and can't switch. You can add,
  change and delete only your own expenses; everyone sees everything.
- **Notifications** when someone else adds an expense or records a payment, sent through a small
  Supabase function.

Setting up or updating: see [SETUP.md](SETUP.md).

**Uzbek Boys** (the `uzbek` folder) is a trip version for Regin, Muhavya, Fayaz and Mohsin, at
https://shafiregin-wq.github.io/villa21/uzbek/. It uses the same Firebase and Supabase projects,
with its own data. Setting it up: see [uzbek/SETUP.md](uzbek/SETUP.md).

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole app (screens, logic and styles) |
| `config.js` | Firebase settings and the notification function's address (public values only) |
| `sw.js` | Service worker: works offline, shows notifications |
| `firestore.rules` | Firebase security rules (paste into the Firebase console) |
| `supabase/villa-push.sql` | The Supabase table for notification subscriptions |
| `supabase/functions/villa-notify/index.ts` | The Supabase Edge Function that sends notifications |
| `uzbek/` | Uzbek Boys, the trip app (its own page, settings, worker and icons) |
| `supabase/trip-push.sql`, `supabase/functions/trip-notify/index.ts` | Uzbek Boys' notifications |
| `tests/` | Automated tests (not needed to run the app) |

## Tests

```sh
npm install
npm test             # the notification function (encryption, messages, who gets what)
npm run test:rules   # Firebase rules + the app in a browser, on the Firebase emulators (needs Java)
npm run test:uzbek   # Uzbek Boys in a browser with four phones (no emulators needed)
```
