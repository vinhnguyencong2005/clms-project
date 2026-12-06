export const AUTH_POLICY = {
  MAX_FAILED_ATTEMPTS: 5, // SEC2
  LOCKOUT_MINUTES: 15,
  OTP_TTL_MINUTES: 5,
} as const;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Enforces SEC2 strong password rules: >= 8 chars, upper, lower, and digit. */
export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Password must include at least one uppercase letter.";
  }
  if (!/[a-z]/.test(password)) {
    return "Password must include at least one lowercase letter.";
  }
  if (!/[0-9]/.test(password)) {
    return "Password must include at least one number.";
  }
  return null;
}

export function isAccountLocked(lockedUntilUtc: string | null, now = new Date()): boolean {
  if (!lockedUntilUtc) return false;
  return new Date(lockedUntilUtc).getTime() > now.getTime();
}
