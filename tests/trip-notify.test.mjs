// The "trip-notify" Edge Function (Uzbek Boys), run in Node against a fake Supabase database and fake phones
// that decrypt what they receive with the independent http_ece library (the one web-push uses).
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createECDH, randomBytes, webcrypto } from "node:crypto";
import ece from "http_ece";
import { handle, tripId, messages, uzs, b64uEncode } from "../supabase/functions/trip-notify/index.ts";

const CODE = "ABCD-EFGH-JKLM-NPQR-STUV", OTHER = "ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ";
const env = { url: "https://project.supabase.test", key: "service-key" };
let tables, inbox, realFetch, gone, refused;

// A tiny stand-in for Supabase's REST API: just enough of PostgREST for this function.
function fakeRest(url, init) {
  const u = new URL(url), table = u.pathname.split("/").pop(), rows = tables[table];
  if (!rows) return new Response(JSON.stringify({ code: "PGRST205", message: "table not found" }), { status: 404 });
  const filters = [...u.searchParams].filter(([k]) => !["select", "order", "offset", "on_conflict"].includes(k));
  const match = r => filters.every(([k, v]) => {
    const [op, ...rest] = v.split("."), val = rest.join(".");
    return op === "eq" ? String(r[k]) === val : op === "in" ? val.slice(1, -1).split(",").includes(String(r[k])) : false;
  });
  const method = init.method || "GET";
  if (method === "GET") {
    let out = rows.filter(match);
    if (u.searchParams.get("order") === "created_at.desc") out = out.slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
    out = out.slice(+(u.searchParams.get("offset") || 0));
    return new Response(JSON.stringify(out), { status: 200 });
  }
  if (method === "POST") {
    const row = JSON.parse(init.body), key = u.searchParams.get("on_conflict"), i = rows.findIndex(r => r[key] === row[key]);
    if (i >= 0) { if (/merge-duplicates/.test(init.headers.Prefer)) rows[i] = { ...rows[i], ...row }; }
    else rows.push(row);
    return new Response("", { status: 201 });
  }
  if (method === "DELETE") { tables[table] = rows.filter(r => !match(r)); return new Response(null, { status: 204 }); }
}

function phone(name) {
  const ecdh = createECDH("prime256v1"); ecdh.generateKeys();
  const auth = randomBytes(16);
  return { endpoint: `https://push.example/${name}`, p256dh: b64uEncode(ecdh.getPublicKey()), auth: b64uEncode(auth), ecdh, secret: auth, name };
}
const phones = {};

beforeEach(() => {
  tables = { trip_push: [], push_config: [] }; inbox = []; gone = new Set(); refused = {};
  for (const n of ["regin", "regin2", "muhavya", "fayaz", "mohsin", "elsewhere"]) phones[n] = phone(n);
  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).startsWith(env.url)) return fakeRest(url, init);
    const p = Object.values(phones).find(x => x.endpoint === url);
    assert.ok(p, "only known phones get messages");
    if (gone.has(p.name)) return new Response("", { status: 410 });
    if (refused[p.name]) return new Response(refused[p.name].body, { status: refused[p.name].status });
    assert.match(init.headers.Authorization, /^vapid t=.+, k=.+$/);
    const plain = ece.decrypt(Buffer.from(init.body), { version: "aes128gcm", privateKey: p.ecdh, authSecret: p.secret });
    inbox.push({ to: p.name, ...JSON.parse(plain.toString("utf8")) });
    return new Response("", { status: 201 });
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

const call = body => handle(new Request("https://fn.test/trip-notify", { method: "POST", headers: { "content-type": "application/json", origin: "https://shafiregin-wq.github.io" }, body: JSON.stringify(body) }), env);
const subscribe = (name, person, code = CODE) => call({ action: "subscribe", code, person, subscription: { ...phones[name], userAgent: "test" } });

test("phones subscribe; the code is stored only as a fingerprint", async () => {
  const k = await (await call({ action: "key" })).json();
  assert.ok(k.publicKey);
  assert.equal((await subscribe("regin", "regin")).status, 200);
  assert.equal(tables.trip_push.length, 1);
  assert.equal(tables.trip_push[0].trip, await tripId("ABCDEFGHJKLMNPQRSTUV"));
  assert.ok(!JSON.stringify(tables).includes("ABCDEFGH"), "the code itself is never stored");
  assert.equal((await call({ action: "subscribe", code: CODE, person: "tm", subscription: phones.fayaz })).status, 400, "only the four boys");
  assert.equal((await call({ action: "subscribe", code: "short", person: "fayaz", subscription: phones.fayaz })).status, 400);
});

test("a new expense notifies only the others in it, each with their share", async () => {
  for (const [n, p] of [["regin", "regin"], ["regin2", "regin"], ["muhavya", "muhavya"], ["fayaz", "fayaz"], ["mohsin", "mohsin"]]) await subscribe(n, p);
  await subscribe("elsewhere", "muhavya", OTHER);
  const r = await (await call({ action: "notify", code: CODE, person: "fayaz", kind: "expense", id: "abc123", amountS: 300000, description: "Taxi to Registan", emoji: "🚕", shares: { fayaz: 100000, regin: 100000, mohsin: 100000 } })).json();
  assert.deepEqual([r.sent, r.reached, r.missing], [3, ["Regin", "Mohsin"], []]);
  const got = inbox.map(m => m.to).sort();
  assert.deepEqual(got, ["mohsin", "regin", "regin2"], "not the sender, not Muhavya (not in it), not another trip");
  const m = inbox.find(x => x.to === "mohsin");
  assert.deepEqual(m, { to: "mohsin", title: "Fayaz added an expense", body: "🚕 Taxi to Registan · UZS 300,000 · your share UZS 100,000", tag: "ub-abc123" });
});

test("something just for yourself notifies nobody", async () => {
  for (const n of ["regin", "muhavya", "fayaz", "mohsin"]) await subscribe(n, n);
  const r = await (await call({ action: "notify", code: CODE, person: "fayaz", kind: "expense", amountS: 45000, description: "Magnet", shares: { fayaz: 45000 } })).json();
  assert.deepEqual(r, { sent: 0, phones: 0, failures: [], reached: [], missing: [] });
  assert.equal(inbox.length, 0);
});

test("a payment tells only the other person in it", async () => {
  for (const n of ["regin", "muhavya", "fayaz", "mohsin"]) await subscribe(n, n);
  await call({ action: "notify", code: CODE, person: "mohsin", kind: "payment", id: "p1", from: "mohsin", to: "regin", amountS: 150000 });
  assert.deepEqual(inbox.map(m => [m.to, m.body]), [["regin", "Mohsin paid you UZS 150,000"]]);
  inbox = [];
  await call({ action: "notify", code: CODE, person: "regin", kind: "payment", from: "fayaz", to: "regin", amountS: 20000 });
  assert.deepEqual(inbox.map(m => [m.to, m.body]), [["fayaz", "Regin marked your UZS 20,000 payment as received"]]);
  inbox = [];
  const r = await (await call({ action: "notify", code: CODE, person: "muhavya", kind: "payment", from: "fayaz", to: "regin", amountS: 20000 })).json();
  assert.equal(r.sent, 0, "someone outside the payment can't announce it");
});

test("test notifications, status, and who hasn't turned them on", async () => {
  await subscribe("regin", "regin"); await subscribe("regin2", "regin"); await subscribe("mohsin", "mohsin");
  gone.add("regin2");
  const t = await (await call({ action: "test", code: CODE, person: "regin" })).json();
  assert.deepEqual(t, { sent: 1, phones: 2, failures: ["Regin: 410"], reached: ["Regin"], missing: [] });
  assert.ok(!tables.trip_push.some(x => x.endpoint === phones.regin2.endpoint), "the expired phone was removed");
  assert.equal(inbox[0].title, "Uzbek Boys");
  const s = await (await call({ action: "status", code: CODE, person: "mohsin", endpoint: phones.mohsin.endpoint })).json();
  assert.deepEqual(s, { people: { regin: 1, muhavya: 0, fayaz: 0, mohsin: 1 }, thisPhone: true });
  const r = await (await call({ action: "notify", code: CODE, person: "regin", kind: "expense", amountS: 400000, shares: { regin: 100000, muhavya: 100000, fayaz: 100000, mohsin: 100000 } })).json();
  assert.deepEqual([r.sent, r.reached, r.missing], [1, ["Mohsin"], ["Muhavya", "Fayaz"]]);
});

test("a clear answer when the Supabase table hasn't been created", async () => {
  delete tables.trip_push;
  const res = await subscribe("regin", "regin");
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "not_set_up");
});

test("messages are built from the details, never as free text", () => {
  assert.deepEqual(messages("fayaz", { kind: "expense", amountS: 0 }), {}, "no amount, no message");
  const m = messages("fayaz", { kind: "expense", amountS: 999, description: "x".repeat(500) + "\u0007", shares: { regin: 500, mohsin: "abc" } });
  assert.deepEqual(Object.keys(m), ["regin"]);
  assert.ok(m.regin.body.length < 110 && !/\u0007/.test(m.regin.body));
  assert.equal(uzs(1500000), "UZS 1,500,000");
});
