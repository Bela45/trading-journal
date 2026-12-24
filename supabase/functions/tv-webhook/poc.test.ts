import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePoc } from "./poc.ts";

test("reads the POC message and drops bad rows", () => {
  const p = parsePoc('{"type":"poc","p":{"EURUSD":[1.0676,1.0685,1.07064],"US30":[49910.35,49827.1,50497.4],"GBPUSD":[1,2],"USDJPY":[1.5,150,151],"x":[1,1,1],"AUDUSD":["a",1,1]}}')!;
  assert.deepEqual(Object.keys(p), ["EURUSD", "US30"]);
  assert.deepEqual(p.EURUSD, { day: 1.0676, week: 1.0685, price: 1.07064 });
});
test("leaves every other alert alone", () => {
  for (const raw of ["EURUSD crossed 1.07", '{"symbol":"EURUSD","price":1.07}', '{"type":"poc"}', "null", "[]"]) assert.equal(parsePoc(raw), null);
});
