import { NextFunction, Request, Response, Router } from "express";
import {
  AuthenticatedRequest,
  requireAuth,
} from "../../shared/middleware/authMiddleware";
import { createRateLimiter } from "../../shared/middleware/rateLimiter";
import { locationService } from "./location.service";

const locationIngestRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  label: "location-ingest",
});

export const locationRouter = Router();

/** Public device endpoint (Android app / GPS device). Protected by rate limiter & optional X-Device-Token. */
locationRouter.post(
  "/locations",
  locationIngestRateLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const deviceToken = req.headers["x-device-token"] as string | undefined;
      const result = locationService.ingestLocation(req.body || {}, deviceToken);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

/** Authenticated Parent Web UI endpoints. */
locationRouter.get(
  "/children/:childId/location/latest",
  requireAuth,
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = locationService.getLatestForChild(
        req.parent!.sub,
        req.params.childId
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  }
);

locationRouter.get(
  "/children/:childId/location/history",
  requireAuth,
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const limit = Number(req.query.limit || 100);
      const points = locationService.getHistoryForChild(
        req.parent!.sub,
        req.params.childId,
        Number.isFinite(limit) ? limit : 100
      );
      res.json({ points });
    } catch (err) {
      next(err);
    }
  }
);
