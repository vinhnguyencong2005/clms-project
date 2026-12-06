import { NextFunction, Response, Router } from "express";
import {
  AuthenticatedRequest,
  requireAuth,
} from "../../shared/middleware/authMiddleware";
import { sseHub } from "../../shared/sseHub";
import { notificationsService } from "./notifications.service";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  "/notifications",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const limit = Number(req.query.limit || 50);
      const notifications = notificationsService.listForParent(
        req.parent!.sub,
        Number.isFinite(limit) ? limit : 50
      );
      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  }
);

notificationsRouter.post(
  "/notifications/:id/ack",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      notificationsService.acknowledge(req.parent!.sub, req.params.id);
      res.json({ acknowledged: true });
    } catch (err) {
      next(err);
    }
  }
);

notificationsRouter.post(
  "/notifications/ack-all",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      notificationsService.acknowledgeAll(req.parent!.sub);
      res.json({ acknowledgedAll: true });
    } catch (err) {
      next(err);
    }
  }
);

notificationsRouter.get(
  "/events/stream",
  (req: AuthenticatedRequest, res: Response) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        parentId: req.parent!.sub,
        connectedAtUtc: new Date().toISOString(),
      })}\n\n`
    );

    const cleanup = sseHub.addClient(req.parent!.sub, res);
    req.on("close", cleanup);
  }
);
