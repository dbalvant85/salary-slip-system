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
