// A small stand-in for the parts of the Firebase web SDK that Uzbek Boys uses, for browser tests
// where the Firebase emulators can't run. Every phone (browser context) talks to one shared
// in-memory database kept by the test (window.__fb, exposed with Playwright's exposeBinding).
// The test's database applies the same checks as the "trips" part of firestore.rules.
// Served as firebase-app.js, firebase-auth.js and firebase-firestore.js.

const call = (op, args) => window.__fb(op, args);
const uid = (() => { let u = localStorage.getItem("__fake_uid"); if (!u) { u = "u" + Math.random().toString(36).slice(2, 10); localStorage.setItem("__fake_uid", u); } return u; })();

// app
const apps = {};
export function initializeApp(options, name = "[DEFAULT]") { return (apps[name] = { name, options }); }
export function getApp(name = "[DEFAULT]") { return apps[name]; }

// auth
const auth = { currentUser: null, listeners: [] };
export function getAuth() { return auth; }
export function connectAuthEmulator() {}
export function onAuthStateChanged(a, cb) { a.listeners.push(cb); if (a.currentUser) setTimeout(() => cb(a.currentUser)); return () => { a.listeners = a.listeners.filter(x => x !== cb); }; }
export async function signInAnonymously(a) { a.currentUser = { uid }; a.listeners.forEach(cb => cb(a.currentUser)); return { user: a.currentUser }; }

// firestore
const db = { kind: "db" };
export function initializeFirestore() { return db; }
export function getFirestore() { return db; }
export function persistentLocalCache() { return {}; }
export function persistentMultipleTabManager() { return {}; }
export function connectFirestoreEmulator() {}
const join = parts => parts.flatMap(p => (typeof p === "string" ? p.split("/") : [])).filter(Boolean).join("/");
export function collection(base, ...path) { return { kind: "col", path: join([base.path || "", ...path]) }; }
export function doc(base, ...path) { const p = join([base.path || "", ...path]); return { kind: "doc", path: p, id: p.split("/").pop() }; }
export function serverTimestamp() { return { __ts: true }; }
const err = e => Object.assign(new Error(e), { code: e });
async function run(op, args) { const r = await call(op, { ...args, uid }); if (r && r.error) throw err(r.error); return r; }
const docSnap = (ref, data) => ({ id: ref.id, ref, exists: () => data != null, data: () => data, metadata: { hasPendingWrites: false } });
export async function getDoc(ref) { return docSnap(ref, (await run("get", { path: ref.path })).data); }
export const getDocFromServer = getDoc;
export async function getDocs(col) { const r = await run("list", { path: col.path }); const docs = r.docs.map(d => docSnap(doc({ path: col.path }, d.id), d.data)); return { docs, size: docs.length }; }
export const getDocsFromServer = getDocs;
export async function setDoc(ref, data) { await run("set", { path: ref.path, data: JSON.parse(JSON.stringify(data)) }); }
export async function updateDoc(ref, data) { await run("update", { path: ref.path, data: JSON.parse(JSON.stringify(data)) }); }
export async function deleteDoc(ref) { await run("delete", { path: ref.path }); }
export async function disableNetwork() {}
export async function enableNetwork() {}
export async function waitForPendingWrites() {}
// Listening: asks the shared database every 150 ms and calls back when something changed.
export function onSnapshot(ref, a, b, c) {
  const [next, fail] = typeof a === "function" ? [a, b] : [b, c];
  let last = null, stop = false;
  const tick = async () => {
    if (stop) return;
    try {
      if (ref.kind === "col") {
        const r = await run("list", { path: ref.path });
        const key = JSON.stringify(r.docs);
        if (key !== last) { last = key; const docs = r.docs.map(d => docSnap(doc({ path: ref.path }, d.id), d.data)); next({ docs, size: docs.length, metadata: { hasPendingWrites: false } }); }
      } else {
        const r = await run("get", { path: ref.path });
        const key = JSON.stringify(r.data ?? null);
        if (key !== last) { last = key; next(docSnap(ref, r.data)); }
      }
    } catch (e) { if (fail) fail(e); stop = true; return; }
    setTimeout(tick, 150);
  };
  tick();
  return () => { stop = true; };
}
