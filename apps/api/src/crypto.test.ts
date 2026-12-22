import { test } from "node:test";
import assert from "node:assert/strict";
import { encryptSensitiveValue } from "./crypto.js";

test("AES-GCM encryption stores an opaque versioned envelope", async () => {
  const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
  const plaintext = "123456789012";
  const first = await encryptSensitiveValue(plaintext, key);
  const second = await encryptSensitiveValue(plaintext, key);
  assert.match(first, /^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
  assert.notEqual(first, second, "each encryption uses a fresh nonce");
  assert.equal(first.includes(plaintext), false);
});

test("AES-GCM encryption rejects invalid key size", async () => {
  await assert.rejects(() => encryptSensitiveValue("123456", btoa("too-short")));
});

test("AES-GCM encryption rejects empty and oversized values", async () => {
  const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(3)));
  await assert.rejects(() => encryptSensitiveValue("  ", key));
  await assert.rejects(() => encryptSensitiveValue("x".repeat(129), key));
});
