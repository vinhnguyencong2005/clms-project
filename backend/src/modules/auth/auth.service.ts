import jwt from "jsonwebtoken";
import { config } from "../../config";
import {
  generateId,
  generateOtp,
  hashSecret,
  verifySecret,
} from "../../shared/crypto";
import { AppError } from "../../shared/errors";
import {
  AUTH_POLICY,
  isAccountLocked,
  normalizeEmail,
  validateEmail,
  validatePasswordStrength,
} from "./auth.domain";
import { authRepository, ParentRow } from "./auth.repository";

export const authService = {
  register(input: { email?: string; password?: string; fullName?: string }) {
    const email = normalizeEmail(input.email || "");
    const fullName = (input.fullName || "").trim();
    const password = input.password || "";

    if (!validateEmail(email)) {
      throw new AppError(400, "Please enter a valid email address.");
    }
    if (fullName.length < 2) {
      throw new AppError(400, "Full name must be at least 2 characters.");
    }
    const pwErr = validatePasswordStrength(password);
    if (pwErr) {
      throw new AppError(400, pwErr);
    }

    const existing = authRepository.findParentByEmail(email);
    if (existing) {
      throw new AppError(409, "An account with this email already exists.");
    }

    const id = generateId();
    const createdAtUtc = new Date().toISOString();
    authRepository.createParent({
      id,
      email,
      fullName,
      passwordHash: hashSecret(password),
      createdAtUtc,
    });

    return {
      parent: { id, email, fullName, createdAtUtc },
    };
  },

  login(input: { email?: string; password?: string }) {
    const email = normalizeEmail(input.email || "");
    const password = input.password || "";

    const parent = authRepository.findParentByEmail(email);
    if (!parent) {
      throw new AppError(401, "Invalid email or password.");
    }

    if (isAccountLocked(parent.locked_until_utc)) {
      throw new AppError(
        423,
        `Account locked due to ${AUTH_POLICY.MAX_FAILED_ATTEMPTS} failed attempts. Try again after ${parent.locked_until_utc}.`
      );
    }

    const valid = verifySecret(password, parent.password_hash);
    if (!valid) {
      const nextAttempts = parent.failed_attempts + 1;
      let lockedUntil: string | null = null;
      if (nextAttempts >= AUTH_POLICY.MAX_FAILED_ATTEMPTS) {
        lockedUntil = new Date(
          Date.now() + AUTH_POLICY.LOCKOUT_MINUTES * 60_000
        ).toISOString();
      }
      authRepository.updateLoginFailure(parent.id, nextAttempts, lockedUntil);

      if (lockedUntil) {
        throw new AppError(
          423,
          `Account locked for ${AUTH_POLICY.LOCKOUT_MINUTES} minutes after ${AUTH_POLICY.MAX_FAILED_ATTEMPTS} failed login attempts.`
        );
      }
      const remaining = AUTH_POLICY.MAX_FAILED_ATTEMPTS - nextAttempts;
      throw new AppError(
        401,
        `Invalid email or password. ${remaining} attempt(s) remaining before lock.`
      );
    }

    authRepository.resetLoginFailures(parent.id);

    const otp = generateOtp();
    const challengeId = generateId();
    const now = new Date();
    const expiresAtUtc = new Date(
      now.getTime() + AUTH_POLICY.OTP_TTL_MINUTES * 60_000
    ).toISOString();

    authRepository.createChallenge({
      id: challengeId,
      parentId: parent.id,
      purpose: "LOGIN_OTP",
      otpHash: hashSecret(otp),
      expiresAtUtc,
      createdAtUtc: now.toISOString(),
    });

    console.log(`[CLMS AUTH] Login OTP for ${parent.email}: ${otp}`);

    return {
      otpRequired: true,
      challengeId,
      expiresAtUtc,
      ...(config.DEV_EXPOSE_OTP ? { devOtp: otp } : {}),
    };
  },

  verifyOtp(input: { challengeId?: string; otp?: string }) {
    const challengeId = (input.challengeId || "").trim();
    const otp = (input.otp || "").trim();
    if (!challengeId || !otp) {
      throw new AppError(400, "Challenge ID and OTP are required.");
    }

    const challenge = authRepository.findChallengeById(challengeId);
    if (!challenge || challenge.purpose !== "LOGIN_OTP") {
      throw new AppError(400, "Invalid OTP challenge.");
    }
    if (challenge.consumed) {
      throw new AppError(400, "OTP has already been used.");
    }
    if (new Date(challenge.expires_at_utc).getTime() < Date.now()) {
      throw new AppError(400, "OTP has expired. Please log in again.");
    }
    if (!verifySecret(otp, challenge.otp_hash)) {
      throw new AppError(401, "Incorrect OTP code.");
    }

    const parent = authRepository.findParentById(challenge.parent_id);
    if (!parent) {
      throw new AppError(404, "Parent account not found.");
    }

    authRepository.consumeChallenge(challenge.id);
    const token = signParentToken(parent);

    return {
      token,
      parent: {
        id: parent.id,
        email: parent.email,
        fullName: parent.full_name,
      },
    };
  },

  requestPasswordReset(input: { email?: string }) {
    const email = normalizeEmail(input.email || "");
    if (!validateEmail(email)) {
      throw new AppError(400, "Please enter a valid email address.");
    }
    const parent = authRepository.findParentByEmail(email);
    if (!parent) {
      // Avoid account enumeration while keeping local demo clear
      return {
        message: "If the account exists, a reset OTP was generated.",
      };
    }

    const otp = generateOtp();
    const resetId = generateId();
    const now = new Date();
    const expiresAtUtc = new Date(
      now.getTime() + AUTH_POLICY.OTP_TTL_MINUTES * 60_000
    ).toISOString();

    authRepository.createChallenge({
      id: resetId,
      parentId: parent.id,
      purpose: "PASSWORD_RESET",
      otpHash: hashSecret(otp),
      expiresAtUtc,
      createdAtUtc: now.toISOString(),
    });

    console.log(`[CLMS AUTH] Password Reset OTP for ${parent.email}: ${otp}`);

    return {
      message: "Password reset OTP generated.",
      resetId,
      expiresAtUtc,
      ...(config.DEV_EXPOSE_OTP ? { devOtp: otp } : {}),
    };
  },

  confirmPasswordReset(input: {
    resetId?: string;
    otp?: string;
    newPassword?: string;
  }) {
    const resetId = (input.resetId || "").trim();
    const otp = (input.otp || "").trim();
    const newPassword = input.newPassword || "";

    if (!resetId || !otp) {
      throw new AppError(400, "Reset ID and OTP are required.");
    }
    const pwErr = validatePasswordStrength(newPassword);
    if (pwErr) {
      throw new AppError(400, pwErr);
    }

    const challenge = authRepository.findChallengeById(resetId);
    if (!challenge || challenge.purpose !== "PASSWORD_RESET") {
      throw new AppError(400, "Invalid reset challenge.");
    }
    if (challenge.consumed) {
      throw new AppError(400, "Reset OTP has already been used.");
    }
    if (new Date(challenge.expires_at_utc).getTime() < Date.now()) {
      throw new AppError(400, "Reset OTP has expired.");
    }
    if (!verifySecret(otp, challenge.otp_hash)) {
      throw new AppError(401, "Incorrect reset OTP.");
    }

    authRepository.consumeChallenge(challenge.id);
    authRepository.updatePasswordHash(
      challenge.parent_id,
      hashSecret(newPassword)
    );

    return { message: "Password updated successfully. You can now log in." };
  },

  /** Re-authentication check required before modifying/deleting safe zones (SEC2). */
  verifyParentPassword(parentId: string, password: string): void {
    if (!password) {
      throw new AppError(
        403,
        "Re-authentication password is required to modify safe-zone settings (SEC2)."
      );
    }
    const parent = authRepository.findParentById(parentId);
    if (!parent || !verifySecret(password, parent.password_hash)) {
      throw new AppError(403, "Re-authentication failed: incorrect password.");
    }
  },

  getProfile(parentId: string) {
    const parent = authRepository.findParentById(parentId);
    if (!parent) {
      throw new AppError(404, "Parent account not found.");
    }
    return {
      id: parent.id,
      email: parent.email,
      fullName: parent.full_name,
      createdAtUtc: parent.created_at_utc,
    };
  },
};

function signParentToken(parent: ParentRow): string {
  return jwt.sign(
    {
      sub: parent.id,
      email: parent.email,
      fullName: parent.full_name,
    },
    config.JWT_SECRET,
    { expiresIn: config.JWT_EXPIRES_IN }
  );
}
