// Made-up Ziggi's item list for tests. No real items, prices, or pars.
export function sampleCatalog(store) {
  return {
    store: store || "WZ",
    dry: [
      { id: "d1", productId: "9001", name: "Sample Syrup", category: "Syrup", type: "B", caseQty: 12, par: 8, dailyUsage: 2, location: "1110", price: 5, uom: "Each" },
      { id: "d2", productId: "9002", name: "Cold Cup - 16oz. Sample", category: "Cups", type: "B", caseQty: 1, par: 2, dailyUsage: 1, location: "2110" },
      { id: "d3", productId: "9003", name: "Holiday Cold Cup - 16oz. Sample", category: "Cups", type: "B", caseQty: 1, location: "" },
      { id: "d4", productId: "9004", name: "Sample Lid", category: "Cups", type: "J", caseQty: 10, par: 10, dailyUsage: 5, location: "1120" },
      { id: "d5", productId: "9101", name: "Sample Burrito", category: "Food", type: "F", caseQty: 12, par: 1 },
    ],
    frozen: [
      { id: "f1", productId: "9101", name: "Sample Burrito", category: "Burritos", unitsPerCase: 12, cubicFeet: 0.5, revelNames: ["Burrito Sample"] },
      { id: "f2", productId: "9102", name: "Sample Sandwich", category: "Sandwiches", unitsPerCase: 24, cubicFeet: 1 },
      { id: "f3", productId: "9103", name: "Sample Danish", category: "Café ONLY Pastries", unitsPerCase: 20, cubicFeet: 0.25, cafeOnly: true },
      { id: "f4", productId: "9104", name: "Sample Foam", category: "Other", unitsPerCase: 12, cubicFeet: 0.3, coldFoam: true },
      { id: "f5", productId: "9105", name: "Sample Delivered Foam", category: "Other", unitsPerCase: 6, cubicFeet: 0.3, deliveredOnly: true },
    ],
    milk: [{ id: "m1", name: "Sample Milk", uom: "Gallon", par: 10, dailyUsage: 5 }],
    pepsi: [{ id: "p1", name: "Sample Soda", uom: "Box", par: 2 }],
    monthly: [
      { id: "i1", name: "Sample Syrup", type: "B", category: "Syrup", uom: "Each", price: 5, location: "1110" },
      { id: "i2", name: "Sample Burrito", type: "F", category: "Food", uom: "Each", price: 2, location: "3110" },
      { id: "i3", name: "Sample Mug", type: "R", category: "Retail", uom: "Each", price: 10 },
      { id: "i4", name: "Sample Lid", type: "J", category: "Supplies", uom: "Each", price: 1, location: "1120" },
    ],
    local: [
      { id: "l1", name: "Sample Milk", type: "B", uom: "Gallon", price: 4, prairieFarms: true },
      { id: "l2", name: "Sample Uncategorized", uom: "Quart", price: 3 },
    ],
  };
}
