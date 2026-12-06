import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../../config";

export interface JwtParentPayload {
  sub: string;
  email: string;
  fullName: string;
}

export interface AuthenticatedRequest extends Request {
  parent?: JwtParentPayload;
}

/** Extracts and validates JWT from Authorization Bearer header or `?token=` (for SSE). */
export function verifyJwtToken(token: string): JwtParentPayload {
  const decoded = jwt.verify(token, config.JWT_SECRET);
  if (typeof decoded === "string" || !decoded.sub) {
    throw new Error("Invalid token payload");
  }
  return {
    sub: String(decoded.sub),
    email: String(decoded.email || ""),
    fullName: String(decoded.fullName || ""),
  };
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization || "";
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const queryToken =
    typeof req.query.token === "string" ? req.query.token.trim() : "";
  const token = bearerToken || queryToken;

  if (!token) {
    res.status(401).json({ error: "Authentication token required." });
    return;
  }

  try {
    req.parent = verifyJwtToken(token);
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication token." });
  }
}
