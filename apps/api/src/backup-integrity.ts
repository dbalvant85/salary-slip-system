export type BackupManifest = {
  formatVersion: 1;
  backupId: string;
  createdAt: string;
  databaseName: string;
  byteLength: number;
  sha256: string;
};

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

export async function createBackupManifest(
  backupBytes: Uint8Array,
  metadata: { backupId: string; createdAt: string; databaseName: string }
): Promise<BackupManifest> {
  if (!backupBytes.length || backupBytes.length > 500 * 1024 * 1024) {
    throw new Error("Backup size is outside the supported range.");
  }
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(metadata.backupId) ||
      !/^\\d{4}-\\d{2}-\\d{2}T/.test(metadata.createdAt) ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(metadata.databaseName)) {
    throw new Error("Backup metadata is invalid.");
  }
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(backupBytes).buffer as ArrayBuffer);
  return {
    formatVersion: 1,
    backupId: metadata.backupId,
    createdAt: metadata.createdAt,
    databaseName: metadata.databaseName,
    byteLength: backupBytes.length,
    sha256: toHex(new Uint8Array(digest))
  };
}

export async function verifyBackupManifest(
  backupBytes: Uint8Array,
  manifest: BackupManifest
): Promise<{ valid: boolean; reason: string }> {
  if (!manifest || manifest.formatVersion !== 1 || !/^[A-Za-z0-9_-]{8,80}$/.test(manifest.backupId) ||
      !Number.isSafeInteger(manifest.byteLength) || !/^[a-f0-9]{64}$/.test(manifest.sha256)) {
    return { valid: false, reason: "Backup manifest is malformed or unsupported." };
  }
  if (!backupBytes.length || backupBytes.length !== manifest.byteLength) {
    return { valid: false, reason: "Backup byte length does not match the manifest." };
  }
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(backupBytes).buffer as ArrayBuffer);
  if (toHex(new Uint8Array(digest)) !== manifest.sha256) {
    return { valid: false, reason: "Backup SHA-256 checksum mismatch." };
  }
  return { valid: true, reason: "Backup checksum and byte length verified." };
}
