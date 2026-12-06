import { dbGet, dbRun } from "../../shared/database";

export interface ParentRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  failed_attempts: number;
  locked_until_utc: string | null;
  created_at_utc: string;
}

export interface AuthChallengeRow {
  id: string;
  parent_id: string;
  purpose: "LOGIN_OTP" | "PASSWORD_RESET";
  otp_hash: string;
  expires_at_utc: string;
  consumed: number;
  created_at_utc: string;
}

export const authRepository = {
  findParentByEmail(email: string): ParentRow | null {
    return dbGet<ParentRow>("SELECT * FROM parents WHERE email = ?", [email]);
  },

  findParentById(id: string): ParentRow | null {
    return dbGet<ParentRow>("SELECT * FROM parents WHERE id = ?", [id]);
  },

  createParent(parent: {
    id: string;
    email: string;
    fullName: string;
    passwordHash: string;
    createdAtUtc: string;
  }): void {
    dbRun(
      `INSERT INTO parents (id, email, full_name, password_hash, failed_attempts, locked_until_utc, created_at_utc)
       VALUES (?, ?, ?, ?, 0, NULL, ?)`,
      [
        parent.id,
        parent.email,
        parent.fullName,
        parent.passwordHash,
        parent.createdAtUtc,
      ]
    );
  },

  updateLoginFailure(
    parentId: string,
    failedAttempts: number,
    lockedUntilUtc: string | null
  ): void {
    dbRun(
      "UPDATE parents SET failed_attempts = ?, locked_until_utc = ? WHERE id = ?",
      [failedAttempts, lockedUntilUtc, parentId]
    );
  },

  resetLoginFailures(parentId: string): void {
    dbRun(
      "UPDATE parents SET failed_attempts = 0, locked_until_utc = NULL WHERE id = ?",
      [parentId]
    );
  },

  updatePasswordHash(parentId: string, passwordHash: string): void {
    dbRun(
      "UPDATE parents SET password_hash = ?, failed_attempts = 0, locked_until_utc = NULL WHERE id = ?",
      [passwordHash, parentId]
    );
  },

  createChallenge(challenge: {
    id: string;
    parentId: string;
    purpose: "LOGIN_OTP" | "PASSWORD_RESET";
    otpHash: string;
    expiresAtUtc: string;
    createdAtUtc: string;
  }): void {
    dbRun(
      `INSERT INTO auth_challenges (id, parent_id, purpose, otp_hash, expires_at_utc, consumed, created_at_utc)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
      [
        challenge.id,
        challenge.parentId,
        challenge.purpose,
        challenge.otpHash,
        challenge.expiresAtUtc,
        challenge.createdAtUtc,
      ]
    );
  },

  findChallengeById(id: string): AuthChallengeRow | null {
    return dbGet<AuthChallengeRow>(
      "SELECT * FROM auth_challenges WHERE id = ?",
      [id]
    );
  },

  consumeChallenge(id: string): void {
    dbRun("UPDATE auth_challenges SET consumed = 1 WHERE id = ?", [id]);
  },
};
