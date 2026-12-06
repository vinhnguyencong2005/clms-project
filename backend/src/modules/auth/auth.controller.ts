import { NextFunction, Request, Response, Router } from "express";
import {
  AuthenticatedRequest,
  requireAuth,
} from "../../shared/middleware/authMiddleware";
import { createRateLimiter } from "../../shared/middleware/rateLimiter";
import { authService } from "./auth.service";

const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  label: "auth",
});

export const authRouter = Router();

authRouter.post(
  "/register",
  authRateLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = authService.register(req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  "/login",
  authRateLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = authService.login(req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  "/verify-otp",
  authRateLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = authService.verifyOtp(req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  "/reset-password/request",
  authRateLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = authService.requestPasswordReset(req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  "/reset-password/confirm",
  authRateLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = authService.confirmPasswordReset(req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

authRouter.get(
  "/me",
  requireAuth,
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const profile = authService.getProfile(req.parent!.sub);
      res.json({ parent: profile });
    } catch (err) {
      next(err);
    }
  }
);
