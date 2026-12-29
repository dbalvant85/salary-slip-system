const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function encryptSensitiveValue(plaintext: string, encodedKey: string): Promise<string> {
  const value = plaintext.trim();
  if (!value || value.length > 128) throw new Error("Sensitive value must contain 1–128 characters.");
  const keyBytes = fromBase64(encodedKey);
  if (keyBytes.length !== 32) throw new Error("DATA_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  const keyBuffer = new Uint8Array(keyBytes).buffer as ArrayBuffer;
  const key = await crypto.subtle.importKey("raw", keyBuffer, { name: "AES-GCM" }, false, ["encrypt"]);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const nonceBuffer = new Uint8Array(nonce).buffer as ArrayBuffer;
  const plaintextBuffer = new Uint8Array(encoder.encode(value)).buffer as ArrayBuffer;
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonceBuffer }, key, plaintextBuffer);
  return "v1:" + toBase64Url(nonce) + ":" + toBase64Url(new Uint8Array(ciphertext));
}

// Cloudflare Workers WebCrypto supports at most 100,000 PBKDF2 iterations.
// Use the maximum supported count for SHA-256 PIN derivation.
const AUTH_ITERATIONS = 100_000;

export function randomToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashSessionToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toBase64Url(new Uint8Array(digest));
}

export async function hashAdministratorPin(pin: string, salt?: Uint8Array): Promise<{salt:string;hash:string;iterations:number}> {
  if (!/^\d{6,12}$/.test(pin)) throw new Error("Administrator PIN must contain 6–12 digits.");
  const saltBytes = salt ?? crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);
  const saltBuffer = new Uint8Array(saltBytes).buffer as ArrayBuffer;
  const bits = await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:saltBuffer,iterations:AUTH_ITERATIONS},key,256);
  return {salt:toBase64Url(saltBytes),hash:toBase64Url(new Uint8Array(bits)),iterations:AUTH_ITERATIONS};
}

export async function verifyAdministratorPin(pin:string,salt:string,expectedHash:string,iterations:number):Promise<boolean> {
  if (!/^\d{6,12}$/.test(pin) || !Number.isSafeInteger(iterations) || iterations<100_000 || iterations>1_000_000) return false;
  const saltBytes=fromBase64(salt), key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);
  const saltBuffer=new Uint8Array(saltBytes).buffer as ArrayBuffer;
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:saltBuffer,iterations},key,256);
  const actual=new Uint8Array(bits), expected=fromBase64(expectedHash);
  if(actual.length!==expected.length)return false;
  let diff=0;for(let i=0;i<actual.length;i++)diff|=actual[i]^expected[i];
  return diff===0;
}

export function randomOtp(): string {
  const value = new DataView(crypto.getRandomValues(new Uint32Array(1)).buffer).getUint32(0);
  return String(value % 1_000_000).padStart(6, "0");
}

export async function hashRecoveryOtp(otp: string, secret: string, challengeId: string): Promise<string> {
  if (!/^[0-9]{6}$/.test(otp) || secret.length < 32 || !challengeId) {
    throw new Error("OTP hashing configuration is invalid.");
  }
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(challengeId + ":" + otp));
  return toBase64Url(new Uint8Array(signature));
}


export async function decryptSensitiveValue(envelope: string, encodedKey: string): Promise<string> {
  if (typeof envelope !== "string" || envelope.length > 2048) {
    throw new Error("Sensitive value envelope is invalid.");
  }
  const parts = envelope.split(":");
  if (parts.length !== 3 || parts[0] !== "v1" || !parts[1] || !parts[2]) {
    throw new Error("Unsupported sensitive value envelope.");
  }
  const keyBytes = fromBase64(encodedKey);
  if (keyBytes.length !== 32) {
    throw new Error("DATA_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }
  const nonce = fromBase64(parts[1]);
  const ciphertext = fromBase64(parts[2]);
  if (nonce.length !== 12 || ciphertext.length < 17) {
    throw new Error("Sensitive value envelope is malformed.");
  }
  const keyBuffer = new Uint8Array(keyBytes).buffer as ArrayBuffer;
  const nonceBuffer = new Uint8Array(nonce).buffer as ArrayBuffer;
  const ciphertextBuffer = new Uint8Array(ciphertext).buffer as ArrayBuffer;
  const key = await crypto.subtle.importKey("raw", keyBuffer, { name: "AES-GCM" }, false, ["decrypt"]);
  try {
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonceBuffer }, key, ciphertextBuffer);
    return new TextDecoder("utf-8", { fatal: true }).decode(plaintext);
  } catch {
    throw new Error("Sensitive value authentication failed; key or ciphertext is invalid.");
  }
}


export type EncryptionKeyring = { activeKeyId: string; keys: Record<string, string> };

function parseKeyring(encoded: string): EncryptionKeyring {
  let value: unknown;
  try { value = JSON.parse(encoded); } catch { throw new Error("DATA_ENCRYPTION_KEYS must be valid JSON."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Encryption keyring is invalid.");
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.activeKeyId !== "string" || !/^[A-Za-z0-9_-]{1,32}$/.test(candidate.activeKeyId) ||
      !candidate.keys || typeof candidate.keys !== "object" || Array.isArray(candidate.keys)) {
    throw new Error("Encryption keyring requires activeKeyId and keys.");
  }
  const keys = candidate.keys as Record<string, unknown>;
  const ids = Object.keys(keys);
  if (!ids.length || ids.length > 10) throw new Error("Encryption keyring must contain 1–10 keys.");
  for (const [id, encodedKey] of Object.entries(keys)) {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(id) || typeof encodedKey !== "string" || fromBase64(encodedKey).length !== 32) {
      throw new Error("Every encryption key must have a valid id and a Base64-encoded 32-byte value.");
    }
  }
  if (typeof keys[candidate.activeKeyId] !== "string") throw new Error("Active encryption key is missing from keyring.");
  return { activeKeyId: candidate.activeKeyId, keys: keys as Record<string, string> };
}

export async function encryptSensitiveValueWithKeyring(plaintext: string, encodedKeyring: string): Promise<string> {
  const ring = parseKeyring(encodedKeyring);
  const envelope = await encryptSensitiveValue(plaintext, ring.keys[ring.activeKeyId]);
  const parts = envelope.split(":");
  return "v2:" + ring.activeKeyId + ":" + parts[1] + ":" + parts[2];
}

export async function decryptSensitiveValueWithKeyring(envelope: string, encodedKeyring: string, legacyKey?: string): Promise<string> {
  if (typeof envelope !== "string" || envelope.length > 2048) throw new Error("Sensitive value envelope is invalid.");
  if (envelope.startsWith("v1:")) {
    if (!legacyKey) throw new Error("Legacy v1 encryption key is not configured.");
    return decryptSensitiveValue(envelope, legacyKey);
  }
  const parts = envelope.split(":");
  if (parts.length !== 4 || parts[0] !== "v2" || !/^[A-Za-z0-9_-]{1,32}$/.test(parts[1])) {
    throw new Error("Unsupported sensitive value envelope.");
  }
  const ring = parseKeyring(encodedKeyring);
  const key = ring.keys[parts[1]];
  if (!key) throw new Error("Encryption key id is not present in the keyring.");
  return decryptSensitiveValue("v1:" + parts[2] + ":" + parts[3], key);
}


export type ReEncryptionRecord = { id: string; encryptedValue: string };
export type ReEncryptionResult = { id: string; encryptedValue: string };
export type ReEncryptionBatchReport = {
  scanned: number;
  alreadyCurrent: number;
  migrated: number;
  updates: ReEncryptionResult[];
};

export async function prepareReEncryptionBatch(
  records: ReEncryptionRecord[],
  keyringJson: string,
  legacyKey?: string
): Promise<ReEncryptionBatchReport> {
  if (!Array.isArray(records) || records.length > 100 ||
      records.some((record) => !record || typeof record.id !== "string" || !record.id ||
        typeof record.encryptedValue !== "string")) {
    throw new Error("Re-encryption batch must contain at most 100 valid records.");
  }
  if (new Set(records.map((record) => record.id)).size !== records.length) {
    throw new Error("Re-encryption batch contains duplicate record ids.");
  }
  const ring = parseKeyring(keyringJson);
  const updates: ReEncryptionResult[] = [];
  let alreadyCurrent = 0;
  for (const record of records) {
    if (record.encryptedValue.startsWith("v2:" + ring.activeKeyId + ":")) {
      alreadyCurrent++;
      continue;
    }
    const plaintext = await decryptSensitiveValueWithKeyring(record.encryptedValue, keyringJson, legacyKey);
    const encryptedValue = await encryptSensitiveValueWithKeyring(plaintext, keyringJson);
    // Verify the new envelope before returning a proposed database update.
    const verified = await decryptSensitiveValueWithKeyring(encryptedValue, keyringJson, legacyKey);
    if (verified !== plaintext) throw new Error("Re-encryption verification failed; batch was not prepared.");
    updates.push({ id: record.id, encryptedValue });
  }
  return { scanned: records.length, alreadyCurrent, migrated: updates.length, updates };
}
