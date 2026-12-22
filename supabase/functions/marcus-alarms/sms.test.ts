import test from "node:test";
import assert from "node:assert/strict";
import { cleanPhone, maskPhone, smsText } from "./sms.ts";

test("accepts international numbers however they are typed", () => {
  assert.equal(cleanPhone("+49 (151) 234-5678"), "+491512345678");
  assert.equal(cleanPhone("0049 151 2345678"), "+491512345678");
});
test("rejects local, short and made-up numbers", () => {
  for (const v of ["0151 2345678", "+49", "abc", "", null, "+0123456789", "+1234567890123456"]) assert.equal(cleanPhone(v), null);
});
test("hides most of the number", () => assert.equal(maskPhone("+491512345678"), "+49•••678"));
test("text is plain characters only", () => {
  const t = smsText("⏰ Buy EUR/USD: trade is ready", "Entry 1.1, stop 1.095.");
  assert.equal(t, "Marcus: Buy EUR/USD: trade is ready. Entry 1.1, stop 1.095.");
});
