import crypto from "crypto";
import path from "path";
import dotenv from "dotenv";

dotenv.config();

const rawEncKey =
  process.env.DATA_ENCRYPTION_KEY || "clms-dev-aes256-encryption-key-change-me";

export const config = {
  PORT: Number(process.env.PORT || 8080),
  HOST: process.env.HOST || "0.0.0.0",
  JWT_SECRET: process.env.JWT_SECRET || "clms-dev-jwt-secret-change-me",
  JWT_EXPIRES_IN: "24h" as const,
  ENCRYPTION_KEY_32: crypto.createHash("sha256").update(rawEncKey).digest(),
  DB_PATH: path.resolve(process.cwd(), process.env.DB_PATH || "data/clms.sqlite"),
  REQUIRE_DEVICE_TOKEN: process.env.REQUIRE_DEVICE_TOKEN === "true",
  DEV_EXPOSE_OTP: process.env.DEV_EXPOSE_OTP !== "false",
};
