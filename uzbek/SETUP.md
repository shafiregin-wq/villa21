# Uzbek Boys: setting it up

Uzbek Boys is the trip version of Villa 21, for Regin, Muhavya, Fayaz and Mohsin. It lives in
this same repository (the `uzbek` folder) and uses the **same Firebase project** and the **same
Supabase project** as Villa 21. Its data is kept separately, and Villa 21 doesn't change.

App address: **https://shafiregin-wq.github.io/villa21/uzbek/**

Setup takes about 5 minutes and is done once, by Regin, on a computer. Steps 1 and 2 are in the
browser; step 3 is on each phone.

## 1. Publish the new Firebase rules

The rules now have a part for the trip, next to Villa 21's part. Villa 21's part is unchanged.

1. Open [console.firebase.google.com](https://console.firebase.google.com) and choose the
   **villa21** project.
2. **Build** › **Firestore Database** › the **Rules** tab.
3. Select everything in the editor and delete it. Open [`firestore.rules`](../firestore.rules),
   copy all of it, paste it in, and press **Publish**.

Until this is done, creating or joining the trip says "Firebase refused this".

## 2. Notifications (Supabase, the MITAK project)

1. Open [supabase.com](https://supabase.com), open the MITAK project, then **SQL Editor** ›
   **New query**. Paste all of [`supabase/trip-push.sql`](../supabase/trip-push.sql) and press
   **Run**. It should say "Success. No rows returned". It adds one table (`trip_push`) and doesn't
   touch MITAK's or Villa 21's data.
2. **Edge Functions** › **Deploy a new function** › **Via Editor**.
3. Name it exactly `trip-notify`. Delete the example code, paste the whole of
   [`supabase/functions/trip-notify/index.ts`](../supabase/functions/trip-notify/index.ts), and
   press **Deploy**.
4. Open the function's **Details** (or settings), turn **off** “Enforce JWT verification”
   (sometimes called “Verify JWT”), and save. This is the step that caused trouble with Villa 21:
   if it's on, notifications fail.

It uses the same notification keys as Villa 21, so nothing else is needed.

## 3. On each iPhone

**Regin first:**

1. Open the app address above in **Safari**. Tap **Share** › **Add to Home Screen** › **Add**.
2. Open **Uzbek Boys** from the Home Screen (not from Safari).
3. Tap **Create the trip**, then pick **Regin**.
4. **Settings** › **Send the trip code** › send it to the group on WhatsApp.

**Muhavya, Fayaz and Mohsin:**

1. Open the link from WhatsApp in **Safari**. **Share** › **Add to Home Screen** › **Add**.
2. Open **Uzbek Boys** from the Home Screen, paste the code, and pick your own name.

**Everyone:** tap **Turn on** on the notifications banner (or **Settings** › the Notifications
switch) and allow notifications. **Settings** › **Send a test** checks it works on that phone.
Settings also shows who has notifications on.

Notifications need iOS 16.4 or later and only work from the Home Screen app.

## Using it

- **Add Expense:** type the amount in **UZS** (or tap **AED** to type it in dirhams; it's
  converted at the trip's rate). Pick **Everyone**, **Just me**, or tick the people it's for.
  Custom split lets you set each person's amount.
- **Home:** your trip spend (what you bought for yourself plus your share of every split),
  what you should receive or owe, who owes who, and the latest expenses.
- **Paid:** when you settle up with someone, tap **Paid** on that line. The other person gets a
  notification.
- **Expenses › Summary:** what each person spent and paid, and the trip by category.
- **Settings › Exchange rate:** the AED amounts use 1 AED = 3,250 UZS to start. Anyone can change
  it, and it changes for everyone.

Notifications go to the people in an expense (with their share), or to the other person in a
payment. Something you buy just for yourself doesn't notify anyone. Edits and deletions don't
notify.

## If a phone was set to the wrong person

1. In Firebase, **Firestore Database** › **Data** › `trips` › the trip (`ub-…`) › `devices`.
   Delete the document whose `person` is wrong.
2. On that phone, remove Uzbek Boys from the Home Screen, add it again from Safari, paste the
   code, and pick the right name.
