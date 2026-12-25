// List / Focus counting layouts. Every item here is made up.
import test from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./gas-harness.js";
import {
  previousItemIndex, nextFocusStop, previousFocusStop, keypadPress, keypadValue, nextListStop, readCountLayout, writeCountLayout,
} from "../js/inventory-count-mode.js";
import { caseCount } from "../js/inventory-math.js";

function memory() {
  const map = new Map();
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) };
}

const splits = (item) => caseCount(item.packSize) > 1;
const ITEMS = [
  { area: "001", itemNo: "00100001", packSize: "24 / 250 CNT" },
  { area: "001", itemNo: "00100002", packSize: "1 / 50" },
  { area: "002", itemNo: "00100003", packSize: "6 / 10" },
];

test("List is the default, and each person's List or Focus choice is remembered", () => {
  const storage = memory();
  const ann = { email: "ann@example.com" };
  const bob = { email: "bob@example.com" };
  assert.equal(readCountLayout(ann, storage), "list");
  assert.equal(writeCountLayout(ann, "focus", storage), "focus");
  assert.equal(readCountLayout(ann, storage), "focus");
  assert.equal(readCountLayout(bob, storage), "list", "another person keeps their own choice");
  assert.equal(readCountLayout({ email: "ANN@example.com" }, storage), "focus", "same person, any letter case");
  writeCountLayout(ann, "list", storage);
  assert.equal(readCountLayout(ann, storage), "list");
  writeCountLayout(ann, "nonsense", storage);
  assert.equal(readCountLayout(ann, storage), "list");
});

test("List Next goes Cases, then Each, then the next item, and on to the next area", () => {
  const step = (key, field) => {
    const next = nextListStop(ITEMS, splits, key, field);
    return next ? next.key + " " + next.field : null;
  };
  assert.equal(step("001|00100001", "c"), "001|00100001 e");
  assert.equal(step("001|00100001", "e"), "001|00100002 c");
  assert.equal(step("001|00100002", "c"), "002|00100003 c", "single-unit pack skips Each, next area");
  assert.equal(nextListStop(ITEMS, splits, "002|00100003", "c").area, "002");
  assert.equal(step("002|00100003", "e"), null, "end of the list");
});

test("Focus keypad types digits and a decimal, replaces on the first press, and deletes", () => {
  let text = keypadPress("4", "2", true);
  assert.equal(text, "2", "first press replaces the old count");
  text = keypadPress(text, ".", false);
  assert.equal(text, "2.");
  text = keypadPress(text, ".", false);
  assert.equal(text, "2.", "only one decimal point");
  text = keypadPress(text, "5", false);
  assert.equal(text, "2.5");
  assert.equal(keypadValue(text), 2.5);
  assert.equal(keypadPress(text, "back", false), "2.");
  assert.equal(keypadPress("", ".", true), "0.");
  assert.equal(keypadPress("0", "7", false), "7");
  assert.equal(keypadValue(""), null);
  assert.equal(keypadValue("0"), 0);
  assert.equal(keypadValue("3."), 3);
});

test("Focus Previous goes back one item, across areas, and stops at the very first item", () => {
  // Shelf order: 001 has two items, then 002.
  assert.deepEqual(ITEMS.map((item) => item.area), ["001", "001", "002"]);
  assert.equal(previousItemIndex(2), 1, "first item of 002 goes back to the last item of 001");
  assert.equal(previousItemIndex(1), 0);
  assert.equal(previousItemIndex(0), null, "disabled on the first item of the first area");
});

test("Focus keypad entries and Next Item save through the same draft as List", async () => {
  const { createDraftSaver } = await import("../js/inventory-draft.js");
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
  const sent = [];
  const saver = createDraftSaver({
    storage, session: { id: "s1", revision: 1 }, user: { email: "ann@example.com" }, counts: {}, orders: {},
    send: async (body) => { sent.push(body); return { session: { revision: 2 } }; },
  });
  saver.setCount("001|00100001", { c: 0, e: 0 });
  // Typing in Focus saves each press.
  saver.setCount("001|00100002", { c: keypadValue("3"), e: null });
  await saver.flush();
  assert.deepEqual(sent[0].counts, { "001|00100001": { c: 0, e: 0 }, "001|00100002": { c: 3, e: null } });
  saver.stop();
});

test("the short people-list cache never holds password hashes or salts, and sign-in still works", () => {
  const h = createHarness();
  h.call({
    action: "bootstrapAdmin", name: "Test Admin", email: "admin@example.com", password: "correct-horse",
    passwordConfirm: "correct-horse", bootstrapSecret: "setup-phrase-for-tests-only",
  });
  const admin = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" });
  assert.equal(admin.ok, true, admin.message);
  h.call({ action: "addUser", token: admin.token, name: "Sample Manager", email: "manager@example.com", storeRoles: { WPR: "manager" }, password: "shared-secret", mustChangePassword: false });
  h.context.listUsers();
  const cached = [...h.cache.keys()].filter((k) => k.indexOf("tbl:v1:Users:") === 0);
  assert.equal(cached.length >= 1, true, "people cached");
  cached.forEach((k) => {
    const text = h.cache.get(k).v;
    ["passwordHash", '"salt"', "passwordIterations"].forEach((field) => assert.equal(text.indexOf(field), -1, field + " not cached"));
  });
  const sheet = h.sheets.Users._rows;
  assert.equal(sheet[0].includes("passwordHash"), true, "the sheet still has the password fields");
  assert.equal(h.call({ action: "login", email: "manager@example.com", password: "shared-secret" }).ok, true);
  assert.equal(h.call({ action: "login", email: "manager@example.com", password: "wrong-password" }).ok, false);
  const again = h.call({ action: "login", email: "admin@example.com", password: "correct-horse" });
  assert.equal(again.ok, true);
});

test("Focus keypad Next and Previous move one box at a time, across items and areas", () => {
  const show = (stop) => (stop ? stop.key + " " + stop.field : null);
  // 00100001 and 00100003 have an Each; 00100002 is cases-only.
  const next = (key, field) => show(nextFocusStop(ITEMS, splits, key, field));
  const prev = (key, field) => show(previousFocusStop(ITEMS, splits, key, field));
  assert.equal(next("001|00100001", "c"), "001|00100001 e", "Cases to Each on the same item");
  assert.equal(next("001|00100001", "e"), "001|00100002 c", "Each to the next item's Cases");
  assert.equal(next("001|00100002", "c"), "002|00100003 c", "cases-only item goes on to the next item, into the next area");
  assert.equal(next("002|00100003", "c"), "002|00100003 e");
  assert.equal(next("002|00100003", "e"), null, "after the last box, Next goes to review");

  assert.equal(prev("002|00100003", "e"), "002|00100003 c", "Each back to Cases on the same item");
  assert.equal(prev("002|00100003", "c"), "001|00100002 c", "Cases back to the previous item, across areas; it is cases-only");
  assert.equal(prev("001|00100002", "c"), "001|00100001 e", "previous item has an Each, so land on its Each");
  assert.equal(prev("001|00100001", "e"), "001|00100001 c");
  assert.equal(prev("001|00100001", "c"), null, "disabled on the very first box");
});

test("List view uses tappable boxes and a docked keypad instead of text boxes", async () => {
  const fs = await import("node:fs");
  const app = fs.readFileSync(new URL("../js/inventory-app.js", import.meta.url), "utf8");
  const card = app.slice(app.indexOf("function countCard(item)"), app.indexOf("function markActiveRow()"));
  assert.equal(card.includes('el("input"'), false, "List boxes are not inputs, so phones and iPads never open the software keyboard");
  assert.equal(card.includes('class: "inv-qty-box"'), true);
  assert.equal(app.includes('id: "invListPad"'), true, "List view has a docked keypad");
  assert.equal(app.includes('"Show keypad"'), true);
  assert.equal(app.includes('"Leave blank for 0. Next moves to the next box."'), true);
  const css = fs.readFileSync(new URL("../css/inventory.css", import.meta.url), "utf8");
  assert.match(css, /\.inv-list-dock-inner \{[^}]*max-width: 440px/);
});
