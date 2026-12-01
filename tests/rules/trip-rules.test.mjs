// Uzbek Boys Firestore rules (the "trips" part of firestore.rules), checked on the Firebase emulator.
// Run: npm run test:rules   (starts the Firestore and Auth emulators)
import test, { before, after } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from "firebase/firestore";

const T = "trips/ub-TESTCODE";
let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-villa21", firestore: { rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8085 } });
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), `${T}/meta/trip`), { name: "Uzbek Boys" }); });
});
after(async () => { await env.cleanup(); });

const phone = uid => env.authenticatedContext(uid).firestore();
const all = ["regin", "muhavya", "fayaz", "mohsin"];
const expense = (person, extra = {}) => ({ type: "expense", amountS: 400000, description: "Plov", category: "food", date: "2026-12-10", paidBy: person, participants: all, split: { regin: 100000, muhavya: 100000, fayaz: 100000, mohsin: 100000 }, splitMode: "equal", orig: null, createdBy: person, updatedBy: person, ...extra });

test("the four boys each pick a phone once; Villa 21's people can't join the trip", async () => {
  for (const p of all) await assertSucceeds(setDoc(doc(phone("t-" + p), `${T}/devices/t-${p}`), { person: p, at: serverTimestamp() }));
  await assertFails(setDoc(doc(phone("t-regin"), `${T}/devices/t-regin`), { person: "fayaz" }), "can't switch");
  await assertFails(deleteDoc(doc(phone("t-regin"), `${T}/devices/t-regin`)));
  await assertFails(setDoc(doc(phone("t-tm"), `${T}/devices/t-tm`), { person: "tm" }), "TM isn't on this trip");
});

test("only your own expenses; personal ones too", async () => {
  const fayaz = phone("t-fayaz"), mohsin = phone("t-mohsin");
  await assertSucceeds(setDoc(doc(fayaz, `${T}/expenses/e1`), expense("fayaz")));
  await assertSucceeds(setDoc(doc(fayaz, `${T}/expenses/own`), expense("fayaz", { participants: ["fayaz"], split: { fayaz: 45000 }, amountS: 45000 })), "just for himself");
  await assertSucceeds(getDoc(doc(mohsin, `${T}/expenses/e1`)), "everyone sees it");
  await assertFails(updateDoc(doc(mohsin, `${T}/expenses/e1`), { amountS: 1 }), "Mohsin can't change Fayaz's");
  await assertFails(deleteDoc(doc(mohsin, `${T}/expenses/e1`)));
  await assertFails(setDoc(doc(mohsin, `${T}/expenses/e2`), expense("fayaz")), "can't add as Fayaz");
  await assertFails(setDoc(doc(mohsin, `${T}/expenses/e3`), expense("fayaz", { createdBy: "mohsin" })), "or say Fayaz paid");
  await assertSucceeds(updateDoc(doc(fayaz, `${T}/expenses/e1`), { amountS: 500000, updatedBy: "fayaz" }));
  await assertFails(updateDoc(doc(fayaz, `${T}/expenses/e1`), { paidBy: "regin" }), "can't change who paid");
  await assertSucceeds(deleteDoc(doc(fayaz, `${T}/expenses/e1`)));
});

test("payments only by the two people in them", async () => {
  const pay = (from, to, by) => ({ type: "payment", amountS: 100000, description: "Payment", category: "payment", date: "2026-12-10", paidBy: from, participants: [to], split: { [to]: 100000 }, splitMode: "custom", orig: null, createdBy: by, updatedBy: by });
  await assertSucceeds(setDoc(doc(phone("t-mohsin"), `${T}/expenses/p1`), pay("mohsin", "regin", "mohsin")));
  await assertSucceeds(setDoc(doc(phone("t-regin"), `${T}/expenses/p2`), pay("muhavya", "regin", "regin")));
  await assertFails(setDoc(doc(phone("t-regin"), `${T}/expenses/p3`), pay("fayaz", "mohsin", "regin")));
});

test("exchange rate and categories, by the boys only", async () => {
  await assertSucceeds(setDoc(doc(phone("t-muhavya"), `${T}/meta/settings`), { rate: 3300, by: "muhavya", at: serverTimestamp() }));
  await assertFails(setDoc(doc(phone("t-muhavya"), `${T}/meta/settings`), { rate: 5 }), "a silly rate is refused");
  await assertFails(setDoc(doc(phone("stranger"), `${T}/meta/settings`), { rate: 3300 }), "not by a phone that hasn't joined");
  await assertSucceeds(setDoc(doc(phone("t-regin"), `${T}/meta/categories`), { list: [{ id: "c-gifts", label: "Gifts", emoji: "🎁" }] }));
  await assertSucceeds(getDoc(doc(phone("stranger"), `${T}/meta/trip`)), "joining checks the trip exists");
  await assertSucceeds(setDoc(doc(phone("new"), "trips/ub-NEWTRIP/meta/trip"), { name: "Uzbek Boys" }));
});

test("the trip and Villa 21 stay apart", async () => {
  await assertFails(setDoc(doc(phone("t-fayaz"), "villas/v21-TESTCODE/expenses/x"), expense("fayaz")), "a trip phone can't write to the villa");
});
