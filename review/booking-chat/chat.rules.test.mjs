import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { before, after, test } from "node:test";
import vm from "node:vm";
import { createHash } from "node:crypto";
import ts from "typescript";

// This test cannot connect to a live project. Without explicit local emulator
// setup it is skipped, so the ordinary unit suite stays usable.
const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
let env, api, rules;
const projectId = "demo-veresc-chat";
before(async () => {
  if (!enabled) return;
  const require = createRequire(pathToFileURL(process.env.VERESC_TEST_NODE_MODULES + "/package.json"));
  rules = require("@firebase/rules-unit-testing"); api = require("firebase/firestore");
  const metadata = JSON.parse(readFileSync(new URL('./baseline.json', import.meta.url), 'utf8'));
  const candidateRules = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
  assert.equal(createHash('sha256').update(candidateRules).digest('hex'), metadata.candidateSha256, 'Exact candidate fingerprint required');
  console.info('RULES_SHA256=' + metadata.candidateSha256);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(":");
  env = await rules.initializeTestEnvironment({ projectId, firestore: { host, port: Number(port), rules: candidateRules } });
  await env.clearFirestore();
});
after(async () => { await env?.cleanup(); });
const run = (name, fn) => test(name, { skip: !enabled }, fn);
const dbFor = uid => uid ? env.authenticatedContext(uid, uid === "admin" ? { admin: true } : {}).firestore() : env.unauthenticatedContext().firestore();
async function seed(id, bookingType, status, messages = 1) {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await api.setDoc(api.doc(db, "bookings", id), { bookingType, status, customerId: "customer", providerId: "provider" });
    const batch = api.writeBatch(db);
    for (let i = 0; i < messages; i++) batch.set(api.doc(db, "bookings", id, "messages", String(i).padStart(3, "0")), { senderId: "customer", text: "Saved " + i, createdAt: api.Timestamp.fromMillis(1000 + Math.floor(i / 2)) });
    await batch.commit();
  });
}
const message = (db, id, mid = "new") => api.doc(db, "bookings", id, "messages", mid);
const payload = (uid = "customer", text = "Hello") => ({ senderId: uid, text, createdAt: api.serverTimestamp() });
const active = {
  "onsite-mechanic": ["accepted", "en_route", "arrived", "in_progress"],
  "towing-company": ["accepted", "en_route", "arrived", "in_progress"],
  "shop-owner": ["accepted", "vehicle_arrived", "diagnosing", "repairing"],
  homegarage: ["accepted", "vehicle_arrived", "diagnosing", "repairing", "in_progress"],
};
for (const [role, statuses] of Object.entries(active)) {
  run(`${role}: participants can send only in actual active statuses and read closed history`, async () => {
    for (const status of [...statuses, "pending", "completed", "cancelled", "rejected", "unknown"]) {
      const id = role + "-" + status; await seed(id, role, status);
      for (const uid of ["customer", "provider"]) {
        const db = dbFor(uid);
        const reading = api.getDoc(message(db, id, "000"));
        if (status === "pending" || status === "unknown") await rules.assertFails(reading); else await rules.assertSucceeds(reading);
        const sending = api.setDoc(message(db, id, uid), payload(uid));
        if (statuses.includes(status)) await rules.assertSucceeds(sending); else await rules.assertFails(sending);
      }
    }
  });
}
run("outsiders, nonparticipant admins, unauthenticated users, missing bookings and unsupported types are denied", async () => {
  await seed("private", "homegarage", "accepted"); await seed("unsupported", "parking", "accepted");
  for (const uid of ["outsider", "admin", null]) {
    const db = dbFor(uid);
    await rules.assertFails(api.getDoc(message(db, "private", "000")));
    await rules.assertFails(api.getDocs(api.query(api.collection(db, "bookings/private/messages"), api.limit(50))));
    await rules.assertFails(api.setDoc(message(db, "private"), payload(uid)));
  }
  const db = dbFor("customer");
  for (const id of ["missing", "unsupported"]) {
    await rules.assertFails(api.getDoc(message(db, id, "000")));
    await rules.assertFails(api.setDoc(message(db, id), payload()));
  }
});
run("message schema rejects spoofing, blank/oversized text, extra fields, fake timestamps and suspended senders", async () => {
  await seed("schema", "shop-owner", "accepted"); const db = dbFor("customer");
  const bad = [payload("provider"), payload("customer", ""), payload("customer", " \n\t "), payload("customer", "x".repeat(1001)), { ...payload(), role: "admin" }, { ...payload(), createdAt: api.Timestamp.fromMillis(1) }, { senderId: "customer", text: "missing timestamp" }, { ...payload(), text: 123 }];
  for (let i = 0; i < bad.length; i++) await rules.assertFails(api.setDoc(message(db, "schema", "bad" + i), bad[i]));
  await rules.assertSucceeds(api.setDoc(message(db, "schema", "max"), payload("customer", "x".repeat(1000))));
  await rules.assertSucceeds(api.setDoc(message(db, "schema", "multiline"), payload("customer", "hello\nworld")));
  await env.withSecurityRulesDisabled(context => api.setDoc(api.doc(context.firestore(), "users/customer"), { accountStatus: "suspended" }));
  await rules.assertFails(api.setDoc(message(db, "schema", "suspended"), payload()));
  await env.withSecurityRulesDisabled(context => api.deleteDoc(api.doc(context.firestore(), "users/customer")));
});
run("sent messages are immutable and closure rejects outstanding creates without hiding history", async () => {
  await seed("closure", "towing-company", "accepted"); const db = dbFor("customer");
  await rules.assertSucceeds(api.setDoc(message(db, "closure", "stable"), payload()));
  await rules.assertFails(api.setDoc(message(db, "closure", "stable"), payload()));
  await rules.assertFails(api.updateDoc(message(db, "closure", "stable"), { text: "edit" }));
  await rules.assertFails(api.deleteDoc(message(db, "closure", "stable")));
  await env.withSecurityRulesDisabled(context => api.updateDoc(api.doc(context.firestore(), "bookings/closure"), { status: "completed" }));
  await rules.assertFails(api.setDoc(message(db, "closure", "late"), payload()));
  await rules.assertSucceeds(api.getDoc(message(db, "closure", "stable")));
});
run("participant pagination reads 115 tied-timestamp messages without skips; queries require limit <=50", async () => {
  await seed("pages", "onsite-mechanic", "completed", 115); const db = dbFor("customer");
  const collection = api.collection(db, "bookings/pages/messages");
  await rules.assertFails(api.getDocs(collection));
  await rules.assertFails(api.getDocs(api.query(collection, api.limit(51))));
  const ids = []; let cursor;
  for (let i = 0; i < 3; i++) {
    const constraints = [api.orderBy("createdAt", "desc"), api.orderBy(api.documentId(), "desc"), ...(cursor ? [api.startAfter(cursor)] : []), api.limit(50)];
    const page = await rules.assertSucceeds(api.getDocs(api.query(collection, ...constraints)));
    ids.push(...page.docs.map(doc => doc.id)); cursor = page.docs.at(-1);
  }
  assert.equal(ids.length, 115); assert.equal(new Set(ids).size, 115);
});

function loadServiceModule(file, imports) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(file, new URL("../../../VeResc/tests/", import.meta.url)), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  // Use the SDK's realm: Firestore rejects cross-realm plain objects as custom
  // classes even though they serialize identically.
  vm.runInThisContext(`(function(exports, require) { ${code}\n})`)(exports, name => { assert.ok(name in imports, name); return imports[name]; });
  return exports;
}
function sessionFor(uid, id) {
  const states = [];
  const types = loadServiceModule("../types/bookingChat.ts", {});
  const service = loadServiceModule("../services/bookingChatService.ts", {
    "./firebase": { auth: { currentUser: { uid } }, db: dbFor(uid) }, "../types/bookingChat": types,
    "firebase/auth": { onAuthStateChanged: () => () => {} }, "firebase/firestore": api,
  });
  return { session: service.openBookingChat(id, state => states.push(state)), states };
}
async function waitFor(check, label) {
  const deadline = Date.now() + 10000;
  while (!check()) {
    if (Date.now() > deadline) throw Error("Timed out: " + label);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
for (const role of Object.keys(active)) {
  run(`${role}: actual chat service delivers both directions live, deduplicates retries and reacts to closure`, async () => {
    const id = role + "-live"; await seed(id, role, "accepted", 0);
    const customer = sessionFor("customer", id), provider = sessionFor("provider", id);
    try {
      await waitFor(() => customer.states.at(-1)?.loading === false && provider.states.at(-1)?.loading === false, "chat listeners");
      const first = customer.session.draft("Customer message"); await customer.session.send(first); await customer.session.send(first);
      const second = provider.session.draft("Provider reply"); await provider.session.send(second);
      await waitFor(() => customer.states.at(-1)?.messages.length === 2 && provider.states.at(-1)?.messages.length === 2, "bidirectional messages");
      await env.withSecurityRulesDisabled(context => api.updateDoc(api.doc(context.firestore(), "bookings", id), { status: "completed" }));
      await waitFor(() => customer.states.at(-1)?.booking?.status === "completed" && provider.states.at(-1)?.booking?.status === "completed", "closed booking");
      await assert.rejects(customer.session.send(customer.session.draft("Too late")), /read-only/);
      await customer.session.send(first); assert.equal(customer.states.at(-1).messages.length, 2);
    } finally { customer.session.stop(); provider.session.stop(); }
  });
}
run("actual chat service paginates 115 records using the approved bounded queries", async () => {
  await seed("service-pages", "shop-owner", "completed", 115);
  const client = sessionFor("customer", "service-pages");
  try {
    await waitFor(() => client.states.at(-1)?.messages.length === 50, "first page");
    await client.session.loadOlder(); assert.equal(client.states.at(-1).messages.length, 100);
    await client.session.loadOlder(); assert.equal(client.states.at(-1).messages.length, 115);
    assert.equal(client.states.at(-1).hasOlder, false);
  } finally { client.session.stop(); }
});
