import crypto from "crypto";
import { config } from "../config";

const SCRYPT_KEYLEN = 64;

/** Hashes a password or OTP using scrypt with a random 16-byte salt. */
export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, SCRYPT_KEYLEN).toString("hex");
  return `${salt}:${derived}`;
}

/** Verifies a plaintext password or OTP against a stored `salt:hash` string. */
export function verifySecret(plain: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derivedBuf = crypto.scryptSync(plain, salt, SCRYPT_KEYLEN);
  const originalBuf = Buffer.from(originalHex, "hex");
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

/**
 * Encrypts a coordinate number with AES-256-GCM (SEC1 at-rest encryption).
 * Output format: `ivHex:tagHex:ciphertextHex`.
 */
export function encryptCoord(value: number): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", config.ENCRYPTION_KEY_32, iv);
  const encrypted = Buffer.concat([
    cipher.update(value.toString(), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

/** Decrypts an AES-256-GCM encrypted coordinate string back to a number. */
export function decryptCoord(payload: string): number {
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted coordinate format");
  }
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    config.ENCRYPTION_KEY_32,
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return Number(decrypted.toString("utf8"));
}

/** Generates a 6-digit numeric OTP. */
export function generateOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

/** Generates a random hex token for device authentication (SEC3). */
export function generateToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString("hex");
}

/** Generates a UUID v4 identifier. */
export function generateId(): string {
  return crypto.randomUUID();
}
