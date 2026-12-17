import test from "node:test";
import assert from "node:assert/strict";
import { createHarness, objectsFrom } from "./gas-harness.js";

const JOINED = "All guests should be greeted with a what? - What is the 10/4 rule?";
const SMILE = "A smile";
const RULE = "If within 10ft of a guest, make eye contact & smile; at 4ft, give a friendly hello.";

function questionsFor(h, certId) {
  return objectsFrom(h.sheets.CertQuestions)
    .filter((row) => row.cert_id === certId)
    .sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
}

test("joined buffet greeting splits once, and pizza wording typos are corrected", () => {
  const h = createHarness();
  h.seed("CertTemplates", ["cert_id", "name", "active", "created_at", "updated_at"], [
    ["cs", "Chicken/Salad Buffet", "true", "", ""],
    ["pb", "Pizza Buffet", "true", "", ""],
  ]);
  h.seed("CertQuestions", ["question_id", "cert_id", "sort_order", "question", "answer", "needs_text"], [
    ["q7", "cs", 7, "When should you use gloves?", "Only when touching RTE food.", "false"],
    ["q8", "cs", 8, JOINED, SMILE + " - " + RULE, "false"],
    ["q9", "cs", 9, "How do you fill items on the Salad Buffet properly and what are the steps?", "Remove old item from well.", "false"],
    ["q10", "cs", 10, "How often do you need to wipe down the Salad/Chicken Buffet?", "Whenever it is dirty. / Often.", "false"],
    ["q12", "cs", 12, "Who cleans the slicer?", "You! / Whoever uses it.", "false"],
    ["p1", "pb", 1, "What do you do before you start working and the pizza buffet?", "Wash your hands", "false"],
    ["p5", "pb", 5, "What are the 7 requirements that should always be on the buffet?", "Pepperoni, Cheese, Single Top, Specialty, LTO, Cheese sticks, Breadsticks, Deserts.", "false"],
    ["p6", "pb", 6, "How do you call back or put an order in for a speciality, cheesy ranch stix, and fruit dessert pizza in the oven? When should this be done?", "Show Trainer.", "false"],
    ["p18", "pb", 18, "When should you wipe and clean the buffet?", "Whenever it is dirty. / Often.", "false"],
  ]);

  h.context.ensureCertSheets_();
  h.context.ensureCertSheets_();

  const buffet = questionsFor(h, "cs");
  assert.equal(buffet.length, 6);
  assert.equal(buffet[1].question, "All guests should be greeted with a what?");
  assert.equal(buffet[1].answer, SMILE);
  assert.equal(Number(buffet[1].sort_order), 8);
  assert.equal(buffet[2].question, "What is the 10/4 rule?");
  assert.equal(buffet[2].answer, RULE);
  assert.equal(Number(buffet[2].sort_order), 9);
  assert.equal(buffet[3].question, "How do you fill items on the Salad Buffet properly and what are the steps?");
  assert.equal(Number(buffet[3].sort_order), 10);
  assert.equal(buffet.find((row) => row.question_id === "q10").answer, "Whenever it is dirty. / Often.");
  assert.equal(buffet.find((row) => row.question_id === "q12").answer, "You! / Whoever uses it.");

  const pizza = questionsFor(h, "pb");
  assert.equal(pizza.find((row) => row.question_id === "p1").question, "What do you do before you start working and the pizza buffet?");
  assert.equal(
    pizza.find((row) => row.question_id === "p5").answer,
    "Pepperoni, Cheese, Single Top, Specialty, LTO, Cheese sticks, Breadsticks, Desserts.",
  );
  assert.match(pizza.find((row) => row.question_id === "p5").question, /7 requirements/);
  assert.match(pizza.find((row) => row.question_id === "p6").question, /specialty/);
  assert.equal(pizza.find((row) => row.question_id === "p6").question.includes("speciality"), false);
  assert.equal(pizza.find((row) => row.question_id === "p18").answer, "Whenever it is dirty. / Often.");
});
