import { test } from "node:test";
import assert from "node:assert/strict";
import { hookIndexFor } from "./scene-pick.ts";

test("hookIndexFor: every post in a day gets a different hook when hooks >= posts", () => {
  const accounts = 5, sessions = 5, hookCount = 25;
  for (let day = 0; day < 10; day++) {
    const seen = new Set<number>();
    for (let session = 0; session < sessions; session++)
      for (let account = 0; account < accounts; account++)
        seen.add(hookIndexFor(day, session, account, accounts, hookCount));
    assert.equal(seen.size, 25);
  }
});

test("hookIndexFor shifts the mapping by one each day", () => {
  const a = hookIndexFor(0, 2, 3, 5, 25);
  const b = hookIndexFor(1, 2, 3, 5, 25);
  assert.equal((a + 1) % 25, b);
});

test("hookIndexFor wraps around with fewer hooks than posts", () => {
  for (let session = 0; session < 5; session++)
    for (let account = 0; account < 5; account++)
      assert.ok(hookIndexFor(0, session, account, 5, 10) < 10);
});
