// Uzbek Boys in a real browser, four phones at once. Firebase is replaced by a small stand-in
// (fake-firebase.mjs) sharing one in-memory database that applies the trips rules; the real
// firestore.rules are checked on the emulator in tests/rules/trip-rules.test.mjs.
// The notification function is replaced by a recorder.
// Run: node --test tests/e2e/uzbek.test.mjs   (needs Playwright's Chromium; no emulators)
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

let chromium;
try { ({ chromium } = await import("playwright")); }
catch (e) { ({ chromium } = await import("/opt/node22/lib/node_modules/playwright/index.mjs")); }

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const PUSH_URL = "https://push.test/functions/v1/trip-notify";
const CONFIG = `export const firebaseConfig = { apiKey: "demo-key", authDomain: "demo-villa21.firebaseapp.com", projectId: "demo-villa21", appId: "1:1:web:1",
  emulator: { auth: "http://127.0.0.1:9099", host: "127.0.0.1", port: 8085 } };
export const pushConfig = { url: "${PUSH_URL}", key: "sb_publishable_test" };`;
const SHOTS = process.env.SHOTS || "";

let server, base, browser;

// The shared database for every phone, with the same checks as the "trips" part of firestore.rules.
const DB = new Map();
const PEOPLE = ["regin", "muhavya", "fayaz", "mohsin"];
function fakeDb(op, { path, data, uid }) {
  const parts = path.split("/"), [root, trip, coll, id] = parts;
  if (root !== "trips" || !uid) return { error: "permission-denied" };
  const me = (DB.get(`trips/${trip}/devices/${uid}`) || {}).person;
  if (op === "list") return { docs: [...DB].filter(([k]) => k.startsWith(path + "/") && k.split("/").length === parts.length + 1).map(([k, v]) => ({ id: k.split("/").pop(), data: v })) };
  if (op === "get") { if (coll === "devices" && id !== uid) return { error: "permission-denied" }; return { data: DB.get(path) ?? null }; }
  const old = DB.get(path), next = op === "update" ? { ...old, ...data } : data;
  const owns = d => d.type === "payment" ? d.paidBy === me || (d.participants || []).includes(me) : d.paidBy === me;
  let allowed = false;
  if (coll === "meta") allowed = id === "trip" ? !old : !!me && (id === "categories" || (id === "settings" && typeof next.rate === "number" && next.rate >= 100 && next.rate <= 100000));
  if (coll === "devices") allowed = op === "set" && id === uid && !old && PEOPLE.includes(next.person);
  if (coll === "expenses") allowed = !!me && (op === "delete" ? old && old.createdBy === me : old ? old.createdBy === me && next.createdBy === me && owns(next) : next.createdBy === me && owns(next));
  if (!allowed) return { error: "permission-denied" };
  if (op === "delete") DB.delete(path); else DB.set(path, next);
  return { ok: true };
}
const calls = [];

// Stand-in for the trip-notify function: remembers which phone is signed up as whom, and answers
// like the real one (the real one is tested in tests/trip-notify.test.mjs).
const fakeSubs = new Map();   // endpoint → person
const SHORT = { regin: "Regin", muhavya: "Muhavya", fayaz: "Fayaz", mohsin: "Mohsin" };
function fakeNotify(body) {
  const report = people => {
    const phones = [...fakeSubs].filter(([, p]) => people.includes(p));
    return { sent: phones.length, phones: phones.length, failures: [], reached: people.filter(p => phones.some(([, q]) => q === p)).map(p => SHORT[p]), missing: people.filter(p => !phones.some(([, q]) => q === p)).map(p => SHORT[p]) };
  };
  switch (body.action) {
    case "key": return { publicKey: "BOrP2QvjQbqXqUtDAj-aoYiNb2a4_Jk0dDl4iY_rBAgV8L0VoSz4JnArDF0wMNHcIJgq5I1MyMaP_RTEBaq0TQM" };
    case "subscribe": fakeSubs.set(body.subscription.endpoint, body.person); return { ok: true };
    case "unsubscribe": fakeSubs.delete(body.endpoint); return { ok: true };
    case "status": return { people: Object.fromEntries(Object.keys(SHORT).map(p => [p, [...fakeSubs.values()].filter(q => q === p).length])), thisPhone: fakeSubs.get(body.endpoint) === body.person };
    case "test": return report([body.person]);
    case "notify": return report(body.kind === "payment" ? [body.from === body.person ? body.to : body.from] : Object.keys(body.shares || {}).filter(p => p !== body.person));
    default: return { error: "Unknown action" };
  }
}

before(async () => {
  server = createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html";
    if (path.endsWith("/")) path += "index.html";
    try { const body = await readFile(join(ROOT, path)); res.writeHead(200, { "Content-Type": TYPES[extname(path)] || "application/octet-stream" }); res.end(body); }
    catch (e) { res.writeHead(404); res.end("not found"); }
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = `http://localhost:${server.address().port}/uzbek/`;
  // The full Chromium build: the lighter headless shell refuses notification permission.
  browser = await chromium.launch({ channel: "chromium" });
});
after(async () => { await browser?.close(); server?.close(); });

// sw: let the service worker run. Off for the phones that reload, because requests made by the
// service worker skip the test's redirects of config.js and the Firebase library.
async function phone(name, { storage, sw = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: sw ? "allow" : "block" });
  await ctx.grantPermissions(["notifications"], { origin: new URL(base).origin });
  // Firebase is replaced by a stand-in (fake-firebase.mjs) backed by one shared database here.
  await ctx.route("https://www.gstatic.com/firebasejs/10.12.2/*", async route => {
    route.fulfill({ status: 200, contentType: "text/javascript", body: await readFile(join(ROOT, "tests/e2e/fake-firebase.mjs")) });
  });
  await ctx.exposeBinding("__fb", (src, op, args) => fakeDb(op, args));
  await ctx.route("**/config.js", route => route.fulfill({ status: 200, contentType: "text/javascript", body: CONFIG }));
  await ctx.route(PUSH_URL, route => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, content-type" } });
    const body = JSON.parse(req.postData() || "{}");
    calls.push({ phone: name, apikey: req.headers().apikey, ...body });
    route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(fakeNotify(body)) });
  });
  // Stand-in for the phone's push service, which isn't reachable from the test browser.
  await ctx.addInitScript(() => {
    if (!self.PushManager) return;
    let sub = null;
    const fake = { endpoint: "https://web.push.apple.com/fake-" + Math.random().toString(36).slice(2), toJSON() { return { endpoint: this.endpoint, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } }; }, unsubscribe: async () => { sub = null; return true; } };
    PushManager.prototype.getSubscription = async function () { return sub; };
    PushManager.prototype.subscribe = async function (opts) { if (!opts || !opts.applicationServerKey) throw new Error("no key"); sub = fake; return sub; };
  });
  if (storage) await ctx.addInitScript(s => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem("seeded", "1"); } }, storage);
  const page = await ctx.newPage();
  page.on("pageerror", e => console.error(`[${name}] page error:`, e.message));
  await page.goto(base);
  return page;
}
const ok = page => page.locator(".sheet.open [data-x=ok]").click();
async function choose(page, id) {
  await page.locator(`[data-act=pick-user][data-id=${id}]`).click();
  await page.locator(".sheet.open").getByText("can't be switched later").waitFor();
  await ok(page);
  await page.locator("#fab").waitFor();
}
async function joinWith(page, code) {
  await page.locator("#codeInp").fill(code);
  await page.getByRole("button", { name: "Join the trip" }).click();
}
const sheetGone = page => page.waitForFunction(() => !document.querySelector(".sheet"));
const owes = page => page.locator(".owe-row").evaluateAll(rows => rows.map(r => ({ who: r.querySelector(".owe-names").textContent, amt: r.querySelector(".owe-amt").firstChild.textContent, paid: !!r.querySelector(".paid-btn") })));
const text = (page, sel) => page.locator(sel).first().textContent();
async function waitFor(fn, ms = 10000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out waiting");
    await new Promise(r => setTimeout(r, 100));
  }
}
async function shot(page, name) { if (!SHOTS) return; await mkdir(SHOTS, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: join(SHOTS, name + ".png"), fullPage: true }); }
async function addExpense(page, { amount, desc, cur, who, cat }) {
  await page.locator("#fab").click();
  if (cur === "AED") await page.locator(".sheet.open [data-x=cur][data-v=AED]").click();
  await page.locator("#f-amount").fill(amount);
  await page.locator("#f-desc").fill(desc);
  if (cat) await page.locator(`.sheet.open [data-cat=${cat}]`).click();
  if (who === "me") await page.locator(".sheet.open [data-x=just-me]").click();
  else if (Array.isArray(who)) for (const id of ["regin", "muhavya", "fayaz", "mohsin"].filter(id => !who.includes(id))) await page.locator(`.sheet.open .tick[data-part=${id}]`).click();
  await page.locator(".sheet.open [data-x=save]").click();
  await sheetGone(page);
}

let regin, muhavya, fayaz, mohsin, code;

test("Regin creates the trip; the other three join, each phone locked to one person", async () => {
  regin = await phone("regin", { sw: true });
  await regin.getByText("Paste the trip code").waitFor();
  await shot(regin, "0-join");
  await regin.locator("[data-act=create]").click();
  await ok(regin);
  await regin.getByText("Who are you?").waitFor();
  assert.deepEqual(await regin.locator("[data-act=pick-user] .cell-title").allTextContents(), ["Regin", "Muhavya", "Fayaz", "Mohsin"]);
  await choose(regin, "regin");
  code = await regin.evaluate(() => localStorage.getItem("ub.code"));
  assert.match(code, /^[A-Z0-9]{20}$/);
  muhavya = await phone("muhavya"); await joinWith(muhavya, code); await choose(muhavya, "muhavya");
  fayaz = await phone("fayaz"); await joinWith(fayaz, code); await choose(fayaz, "fayaz");
  mohsin = await phone("mohsin"); await joinWith(mohsin, code); await choose(mohsin, "mohsin");
});

test("Regin turns on notifications", async () => {
  await regin.locator("[data-act=push-on]").click();
  await regin.getByText("Notifications are on for this phone.").waitFor();
  assert.ok(calls.find(c => c.phone === "regin" && c.action === "subscribe" && c.person === "regin"));
});

test("Fayaz pays a taxi for everyone: the others in it are notified with their share", async () => {
  await addExpense(fayaz, { amount: "300000", desc: "Taxi to Registan", cat: "taxi" });
  await waitFor(() => calls.find(c => c.action === "notify" && c.kind === "expense"));
  const n = calls.find(c => c.action === "notify" && c.kind === "expense");
  assert.deepEqual([n.person, n.amountS, n.shares], ["fayaz", 300000, { regin: 75000, muhavya: 75000, fayaz: 75000, mohsin: 75000 }]);
  await fayaz.getByText("🔔 Notified Regin · Muhavya and Mohsin haven't turned on notifications yet").waitFor();
  await mohsin.getByText("Taxi to Registan").first().waitFor();
});

test("something Fayaz buys just for himself counts in his own spend and notifies nobody", async () => {
  const before = calls.filter(c => c.action === "notify").length;
  await addExpense(fayaz, { amount: "45000", desc: "Fridge magnet", who: "me", cat: "shopping" });
  await fayaz.getByText("Fridge magnet").first().waitFor();
  await fayaz.waitForTimeout(800);
  assert.equal(calls.filter(c => c.action === "notify").length, before, "no notification for a personal purchase");
  await waitFor(async () => (await text(fayaz, "#my-total")) === "UZS 120,000");
  assert.equal(await text(fayaz, "#my-own"), "UZS 45,000", "just for him");
  assert.equal(await text(fayaz, "#my-shared"), "UZS 75,000", "his share of the taxi");
  await mohsin.getByText("Fridge magnet").first().waitFor();
  assert.equal(await text(mohsin, "#my-total"), "UZS 75,000", "Mohsin's spend has only his taxi share");
});

test("Regin enters dinner in AED for him and Fayaz: converted at the trip rate", async () => {
  await addExpense(regin, { amount: "100", desc: "Dinner", cur: "AED", who: ["regin", "fayaz"], cat: "food" });
  const n = await waitFor(() => calls.find(c => c.action === "notify" && c.kind === "expense" && c.person === "regin"));
  assert.deepEqual([n.amountS, n.shares], [325000, { regin: 162500, fayaz: 162500 }], "AED 100 at 3,250");
  await fayaz.getByText("Dinner").first().click();
  await fayaz.locator(".sheet.open").getByText("Entered as AED 100 at 1 AED = 3,250 UZS").waitFor();
  await fayaz.locator(".sheet.open").getByText("Only Regin can change or delete this expense.").waitFor();
  await fayaz.locator(".sheet.open [data-sx=left]").click();
  await sheetGone(fayaz);
});

test("each person's spend, what they should receive, and who owes who", async () => {
  await waitFor(async () => (await text(regin, "#my-total")) === "UZS 237,500");
  assert.match(await text(regin, "#my-balance"), /You should receive UZS 87,500/);
  assert.match(await text(regin, "#my-balance"), /Fayaz owes you UZS 87,500/);
  await waitFor(async () => (await text(fayaz, "#my-total")) === "UZS 282,500");
  assert.match(await text(fayaz, "#my-balance"), /You should receive UZS 62,500/);
  assert.deepEqual(await owes(mohsin), [
    { who: "Fayaz→Regin", amt: "UZS 87,500", paid: false },
    { who: "Muhavya→Fayaz", amt: "UZS 75,000", paid: false },
    { who: "Mohsin→Fayaz", amt: "UZS 75,000", paid: true }
  ]);
  assert.match(await text(mohsin, "#my-balance"), /You owe UZS 75,000/);
  await shot(fayaz, "1-home-fayaz");
  await fayaz.locator("[data-act=go-summary]").click();
  await fayaz.locator("#people-summary").waitFor();
  const rows = await fayaz.locator("#people-summary .person").evaluateAll(rs => rs.map(r => r.innerText.replace(/\s+/g, " ").trim()));
  assert.deepEqual(rows, [
    "R Regin Spent UZS 237,500 · Paid UZS 325,000 +UZS 87,500 gets back",
    "M Muhavya Spent UZS 75,000 · Paid UZS 0 −UZS 75,000 owes",
    "F Fayaz (you) Spent UZS 282,500 · Paid UZS 345,000 +UZS 62,500 gets back",
    "M Mohsin Spent UZS 75,000 · Paid UZS 0 −UZS 75,000 owes"
  ]);
  await shot(fayaz, "2-summary");
  await fayaz.locator("[data-act=exp-tab][data-v=list]").click();
  await shot(fayaz, "3-list");
  await fayaz.locator(".tab[data-to=home]").click();
});

test("Mohsin pays Fayaz back: Fayaz is notified and the line clears", async () => {
  await mohsin.locator(".paid-btn").click();
  await mohsin.locator(".sheet.open").getByText("You paid Fayaz").waitFor();
  await ok(mohsin);
  const p = await waitFor(() => calls.find(c => c.kind === "payment"));
  assert.deepEqual([p.person, p.from, p.to, p.amountS], ["mohsin", "mohsin", "fayaz", 75000]);
  await waitFor(async () => (await owes(fayaz)).length === 2);
  assert.match(await text(mohsin, "#my-balance"), /all square/);
});

test("the exchange rate is shared: Muhavya changes it and everyone's AED amounts follow", async () => {
  await muhavya.locator(".tab[data-to=settings]").click();
  await muhavya.locator("[data-act=rate]").click();
  await muhavya.locator("#r-rate").fill("3300");
  await muhavya.locator(".sheet.open [data-x=save]").click();
  await waitFor(async () => /1 AED = 3,300 UZS/.test(await regin.locator("body").innerText().catch(() => "")) || (await regin.evaluate(() => document.body.innerText)).includes("≈ AED 72"));
  assert.match(await text(regin, ".hero .aed-line"), /≈ AED 72/, "237,500 / 3,300");
  await shot(muhavya, "4-settings");
});

test("Fayaz edits his own expense; edits don't notify", async () => {
  const before = calls.filter(c => c.action === "notify").length;
  await fayaz.getByText("Taxi to Registan").first().click();
  await fayaz.locator(".sheet.open [data-x=edit]").click();
  await fayaz.locator(".sheet.open #f-amount").fill("280000");
  await fayaz.locator(".sheet.open [data-x=save]").click();
  await sheetGone(fayaz);
  await regin.getByText("UZS 280,000").first().waitFor();
  assert.equal(calls.filter(c => c.action === "notify").length, before);
  await fayaz.locator("#fab").click();
  await fayaz.locator("#f-amount").fill("1234567");
  assert.equal(await fayaz.locator("#f-amount").inputValue(), "1,234,567", "UZS amounts get thousands separators as you type");
  await shot(fayaz, "5-add");
});
