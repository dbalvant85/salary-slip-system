import { test } from "node:test";
import assert from "node:assert/strict";
import { decryptSensitiveValue, encryptSensitiveValue } from "./crypto.js";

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


test("AES-GCM decryption round-trips sensitive values with the correct key", async () => {
  const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(11)));
  const plaintext = "BANK-ACCOUNT-123456";
  const envelope = await encryptSensitiveValue(plaintext, key);
  assert.equal(await decryptSensitiveValue(envelope, key), plaintext);
});

test("AES-GCM decryption rejects a wrong key and tampered ciphertext", async () => {
  const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(12)));
  const wrongKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(13)));
  const envelope = await encryptSensitiveValue("SYNTHETIC-ACCOUNT", key);
  await assert.rejects(() => decryptSensitiveValue(envelope, wrongKey), /authentication failed/);
  const parts = envelope.split(":");
  const bytes = Uint8Array.from(atob(parts[2].replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-parts[2].length%4)%4)),c=>c.charCodeAt(0));
  bytes[0] ^= 1;
  const binary = String.fromCharCode(...bytes);
  parts[2] = btoa(binary).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/g,"");
  await assert.rejects(() => decryptSensitiveValue(parts.join(":"), key), /authentication failed/);
});

test("AES-GCM decryption rejects malformed envelopes and invalid keys", async () => {
  const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(14)));
  await assert.rejects(() => decryptSensitiveValue("v2:abc:def", key), /Unsupported/);
  await assert.rejects(() => decryptSensitiveValue("v1:abc:def", key), /malformed/);
  await assert.rejects(() => decryptSensitiveValue("v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA", btoa("short")), /32-byte key/);
});


test("AES-GCM keyring encrypts with active key and decrypts retained older keys", async () => {
  const oldKey=btoa(String.fromCharCode(...new Uint8Array(32).fill(21)));
  const newKey=btoa(String.fromCharCode(...new Uint8Array(32).fill(22)));
  const oldEnvelope=await encryptSensitiveValue("OLD-ACCOUNT",oldKey);
  const ring=JSON.stringify({activeKeyId:"2026-12",keys:{"2026-11":oldKey,"2026-12":newKey}});
  const {encryptSensitiveValueWithKeyring,decryptSensitiveValueWithKeyring}=await import("./crypto.js");
  const newEnvelope=await encryptSensitiveValueWithKeyring("NEW-ACCOUNT",ring);
  assert.match(newEnvelope,/^v2:2026-12:/);
  assert.equal(await decryptSensitiveValueWithKeyring(newEnvelope,ring), "NEW-ACCOUNT");
  assert.equal(await decryptSensitiveValueWithKeyring(oldEnvelope,ring,oldKey), "OLD-ACCOUNT");
});

test("AES-GCM keyring rejects missing active key, malformed keys and unknown key ids", async () => {
  const key=btoa(String.fromCharCode(...new Uint8Array(32).fill(23)));
  const {encryptSensitiveValueWithKeyring,decryptSensitiveValueWithKeyring}=await import("./crypto.js");
  await assert.rejects(()=>encryptSensitiveValueWithKeyring("ACCOUNT",JSON.stringify({activeKeyId:"missing",keys:{old:key}})),/Active encryption key/);
  await assert.rejects(()=>encryptSensitiveValueWithKeyring("ACCOUNT",JSON.stringify({activeKeyId:"new",keys:{new:"bad"}})));
  await assert.rejects(()=>decryptSensitiveValueWithKeyring("v2:retired:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA",JSON.stringify({activeKeyId:"new",keys:{new:key}})),/not present/);
});


test("Bulk re-encryption prepares verified updates and skips records already on active key", async () => {
  const oldKey=btoa(String.fromCharCode(...new Uint8Array(32).fill(31)));
  const newKey=btoa(String.fromCharCode(...new Uint8Array(32).fill(32)));
  const {prepareReEncryptionBatch,decryptSensitiveValueWithKeyring,encryptSensitiveValueWithKeyring}=await import("./crypto.js");
  const legacy=await encryptSensitiveValue("LEGACY-ACCOUNT",oldKey);
  const ring=JSON.stringify({activeKeyId:"new",keys:{old:oldKey,new:newKey}});
  const current=await encryptSensitiveValueWithKeyring("CURRENT-ACCOUNT",ring);
  const result=await prepareReEncryptionBatch([
    {id:"legacy-1",encryptedValue:legacy},
    {id:"current-1",encryptedValue:current}
  ],ring,oldKey);
  assert.equal(result.scanned,2);
  assert.equal(result.alreadyCurrent,1);
  assert.equal(result.migrated,1);
  assert.match(result.updates[0].encryptedValue,/^v2:new:/);
  assert.equal(await decryptSensitiveValueWithKeyring(result.updates[0].encryptedValue,ring), "LEGACY-ACCOUNT");
});

test("Bulk re-encryption fails closed on corrupt rows, duplicate ids and oversized batches", async () => {
  const key=btoa(String.fromCharCode(...new Uint8Array(32).fill(33)));
  const ring=JSON.stringify({activeKeyId:"active",keys:{active:key}});
  const {prepareReEncryptionBatch}=await import("./crypto.js");
  await assert.rejects(()=>prepareReEncryptionBatch([{id:"bad",encryptedValue:"v1:broken:broken"}],ring,key));
  await assert.rejects(()=>prepareReEncryptionBatch([
    {id:"same",encryptedValue:"v1:broken:broken"},{id:"same",encryptedValue:"v1:broken:broken"}
  ],ring,key),/duplicate/);
  await assert.rejects(()=>prepareReEncryptionBatch(Array.from({length:101},(_,i)=>({id:String(i),encryptedValue:"x"})),ring,key),/at most 100/);
});
