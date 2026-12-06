export const MANUAL_INTERVAL_MIN_SEC = 2;
export const MANUAL_INTERVAL_MAX_SEC = 60;

export function normalizeDeviceId(deviceId: string): string {
  return deviceId.trim();
}

export function validateChildInput(name: string, deviceId: string): string | null {
  if (name.trim().length < 1) {
    return "Child name is required.";
  }
  if (!/^[a-zA-Z0-9._-]{3,64}$/.test(deviceId.trim())) {
    return "Device ID must be 3-64 characters (letters, numbers, '.', '_', '-').";
  }
  return null;
}

export function validateManualIntervalSec(value: unknown): {
  valid: boolean;
  value: number | null;
  error?: string;
} {
  if (value === null || value === undefined || value === "") {
    return { valid: true, value: null };
  }
  const num = typeof value === "number" ? value : Number(value);
  if (
    !Number.isInteger(num) ||
    num < MANUAL_INTERVAL_MIN_SEC ||
    num > MANUAL_INTERVAL_MAX_SEC
  ) {
    return {
      valid: false,
      value: null,
      error: `Sampling interval must be an integer between ${MANUAL_INTERVAL_MIN_SEC} and ${MANUAL_INTERVAL_MAX_SEC} seconds (or null for Auto).`,
    };
  }
  return { valid: true, value: num };
}
