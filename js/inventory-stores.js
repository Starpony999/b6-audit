// Which Inventory / Order experience each store uses.
// A new store only needs a row in INVENTORY_STORES. apps-script/Code.gs keeps
// the same list in INVENTORY_STORE_TYPES_.

export const ZIGGIS_WORKFLOWS = [
  { id: "dry", label: "Dry Order", detail: "Weekly count and dry order.", vendor: "goldseal" },
  { id: "frozen", label: "Frozen Order", detail: "Order by weeks of product from sales.", vendor: "goldseal" },
  { id: "milk", label: "Milk Order", detail: "Count milk and dairy and build the milk order.", vendor: "prairie" },
  { id: "pepsi", label: "Pepsi Order", detail: "Count soda and build the Pepsi order.", vendor: "pepsi" },
  { id: "monthly", label: "Monthly Inventory", detail: "Month-end count and inventory value.", vendor: "" },
];

const ALL_ZIGGIS = ZIGGIS_WORKFLOWS.map((w) => w.id);

export const INVENTORY_STORE_TYPES = {
  "pizza-ranch": { family: "ranch", label: "Pizza Ranch", workflows: ["both", "inventory", "order"] },
  "ziggis-cafe": { family: "ziggis", label: "Ziggi's Café", workflows: ALL_ZIGGIS, cafeItems: true, deliveredItems: false },
  "ziggis-drivethru": { family: "ziggis", label: "Ziggi's Drive-Thru", workflows: ALL_ZIGGIS, cafeItems: false, deliveredItems: false },
  // Reserved for a later food truck. No store uses it yet.
  "ziggis-foodtruck": { family: "ziggis", label: "Ziggi's Food Truck", workflows: ALL_ZIGGIS, cafeItems: false, deliveredItems: false },
};

export const INVENTORY_STORES = {
  WPR: { type: "pizza-ranch" },
  CPR: { type: "pizza-ranch" },
  WZ: { type: "ziggis-cafe", defaults: { frozenMin: 170, frozenMax: 190, daysToSecondDelivery: 11 } },
  SPZ: { type: "ziggis-drivethru", defaults: { frozenMin: 120, frozenMax: 140, daysToSecondDelivery: 17 } },
};

export function inventoryStoreConfig(code, stores, types) {
  const store = (stores || INVENTORY_STORES)[String(code || "").toUpperCase()];
  if (!store) return null;
  const type = (types || INVENTORY_STORE_TYPES)[store.type];
  if (!type) return null;
  return Object.assign({ code: String(code).toUpperCase(), type: store.type, defaults: {} }, type, store);
}

export function inventoryWorkflows(code) {
  const config = inventoryStoreConfig(code);
  if (!config || config.family !== "ziggis") return [];
  return ZIGGIS_WORKFLOWS.filter((w) => config.workflows.indexOf(w.id) !== -1);
}
