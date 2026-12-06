import { NextFunction, Response, Router } from "express";
import {
  AuthenticatedRequest,
  requireAuth,
} from "../../shared/middleware/authMiddleware";
import { geofencesService } from "./geofences.service";

export const geofencesRouter = Router({ mergeParams: true });
geofencesRouter.use(requireAuth);

geofencesRouter.get(
  "/",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const geofences = geofencesService.listForChild(
        req.parent!.sub,
        req.params.childId
      );
      res.json({ geofences });
    } catch (err) {
      next(err);
    }
  }
);

geofencesRouter.get(
  "/audit",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const auditLogs = geofencesService.listAuditLogs(
        req.parent!.sub,
        req.params.childId
      );
      res.json({ auditLogs });
    } catch (err) {
      next(err);
    }
  }
);

geofencesRouter.post(
  "/",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const geofence = geofencesService.createForChild(
        req.parent!.sub,
        req.params.childId,
        req.body || {}
      );
      res.status(201).json({ geofence });
    } catch (err) {
      next(err);
    }
  }
);

geofencesRouter.put(
  "/:geofenceId",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const geofence = geofencesService.updateForChild(
        req.parent!.sub,
        req.params.childId,
        req.params.geofenceId,
        req.body || {}
      );
      res.json({ geofence });
    } catch (err) {
      next(err);
    }
  }
);

geofencesRouter.delete(
  "/:geofenceId",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const reauthPassword =
        (req.body && req.body.reauthPassword) ||
        (req.headers["x-reauth-password"] as string | undefined);
      geofencesService.deleteForChild(
        req.parent!.sub,
        req.params.childId,
        req.params.geofenceId,
        reauthPassword
      );
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }
);
