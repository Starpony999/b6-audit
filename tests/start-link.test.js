import test from "node:test";
import assert from "node:assert/strict";
import { hashForRoute, routeFromHash } from "../js/routes.js";
import { qrMatrix } from "../js/qr.js";
import {
  START_REUSE_MS,
  checklistUrl,
  logOpenUrl,
  defaultPosterStore,
  posterLogo,
  readRecentStart,
  rememberStart,
  resolveStart,
  templateAppliesToStore,
} from "../js/start-link.js";

const stores = [
  { code: "WPR", label: "Pizza Ranch Wentzville" },
  { code: "CPR", label: "Pizza Ranch Cottleville" },
  { code: "WZ", label: "Ziggi's Coffee Wentzville" },
];

const opening = {
  templateId: "tpl-open",
  name: "Opening",
  appliesTo: "RANCH",
  appliesStores: ["WPR", "CPR"],
};

test("a checklist link keeps the template and store through login", () => {
  const locked = "#/start?template=tpl-open&store=wpr";
  const route = routeFromHash(locked);
  assert.equal(route.name, "start");
  assert.equal(route.templateId, "tpl-open");
  assert.equal(route.store, "WPR");
  assert.equal(hashForRoute(route), "#/start?template=tpl-open&store=WPR");
  const open = routeFromHash("#/start?template=tpl-open");
  assert.equal(open.store, "");
  assert.equal(hashForRoute(open), "#/start?template=tpl-open");
  assert.equal(
    checklistUrl("tpl-open", "CPR", "https://audit.b6management.com"),
    "https://audit.b6management.com/#/start?template=tpl-open&store=CPR",
  );
  assert.equal(
    checklistUrl("tpl-open", "", "https://preview.example/app/"),
    "https://preview.example/app/#/start?template=tpl-open",
  );
  assert.equal(
    logOpenUrl("log-1", "WPR", "https://audit.b6management.com/"),
    "https://audit.b6management.com/#/logs/open?template=log-1&store=WPR",
  );
});

test("the poster QR changes with the store and uses the store logo", () => {
  const any = checklistUrl("tpl-open", "", "https://audit.b6management.com/");
  const wpr = checklistUrl("tpl-open", "WPR", "https://audit.b6management.com/");
  assert.notDeepEqual(qrMatrix(any), qrMatrix(wpr));
  assert.equal(posterLogo("").brand, "b6");
  assert.equal(posterLogo("CPR").src, "assets/logo-pizza-ranch.png");
  assert.equal(posterLogo("SPZ").brand, "ziggis");
  assert.equal(posterLogo("SPZ").src, "assets/logo-ziggis.png");
  assert.equal(defaultPosterStore([{ code: "WPR" }], [{ code: "WPR" }]), "WPR");
  assert.equal(defaultPosterStore(stores, stores), "");
});

test("start resolution picks a store, asks, or explains", () => {
  assert.equal(templateAppliesToStore(opening, "WPR"), true);
  assert.equal(templateAppliesToStore(opening, "WZ"), false);
  const locked = resolveStart({ templateId: "tpl-open", store: "CPR" }, stores, [opening]);
  assert.equal(locked.action, "start");
  assert.equal(locked.store, "CPR");
  const one = resolveStart({ templateId: "tpl-open", store: "" }, [{ code: "WPR" }], [opening]);
  assert.equal(one.action, "start");
  assert.equal(one.store, "WPR");
  const pick = resolveStart({ templateId: "tpl-open" }, stores, [opening]);
  assert.equal(pick.action, "pick");
  assert.deepEqual(pick.stores.map((store) => store.code), ["WPR", "CPR"]);
  assert.equal(resolveStart({ templateId: "missing" }, stores, [opening]).reason, "missing-template");
  assert.equal(resolveStart({ templateId: "tpl-open", store: "SPZ" }, stores, [opening]).reason, "store-denied");
  assert.equal(resolveStart({ templateId: "tpl-open", store: "WZ" }, stores, [opening]).reason, "store-mismatch");
});

test("a refresh during start reopens the same audit, and a later scan does not", () => {
  const mem = new Map();
  const storage = {
    getItem: (key) => mem.get(key) || null,
    setItem: (key, value) => mem.set(key, value),
  };
  const hash = "#/start?template=tpl-open&store=WPR";
  const now = 1_000_000;
  rememberStart(storage, hash, "audit-1", now);
  assert.equal(readRecentStart(storage, hash, now + 1000), "audit-1");
  assert.equal(readRecentStart(storage, hash, now + START_REUSE_MS + 1), "");
  assert.equal(readRecentStart(storage, "#/start?template=other", now + 1000), "");
});
