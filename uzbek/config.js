// Uzbek Boys: connection settings. It uses the same Firebase project as Villa 21 (its data is kept
// apart under "trips/") and the same Supabase project for notifications (function "trip-notify").
// These values are not secret: the private trip code (entered once on each phone) is what keeps
// the trip's expenses private, and it is never stored in this file.

export const firebaseConfig = {
  apiKey: "AIzaSyAss3AFpzHQ-wFkkAdPyxzezVAOKTRkP4k",
  authDomain: "villa21-ff3eb.firebaseapp.com",
  projectId: "villa21-ff3eb",
  storageBucket: "villa21-ff3eb.firebasestorage.app",
  messagingSenderId: "285823440087",
  appId: "1:285823440087:web:0af824fd754106cbec4c92"
};

// Notifications: sent by the Supabase function "trip-notify" (see SETUP.md). The key is Supabase's
// publishable key, which is meant to be public. Never put a secret or service_role key here.
export const pushConfig = {
  url: "https://lgyoqcblgtgvxitiunod.supabase.co/functions/v1/trip-notify",
  key: "sb_publishable_JywSs9ZrbTKaX9Daf7Ah6w_vXtLXl4H"
};
