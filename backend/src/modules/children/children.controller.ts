import { NextFunction, Response, Router } from "express";
import {
  AuthenticatedRequest,
  requireAuth,
} from "../../shared/middleware/authMiddleware";
import { childrenService } from "./children.service";

export const childrenRouter = Router();
childrenRouter.use(requireAuth);

childrenRouter.get(
  "/",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const children = childrenService.listChildren(req.parent!.sub);
      res.json({ children });
    } catch (err) {
      next(err);
    }
  }
);

childrenRouter.post(
  "/",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const child = childrenService.addChild(req.parent!.sub, req.body || {});
      res.status(201).json({ child });
    } catch (err) {
      next(err);
    }
  }
);

childrenRouter.post(
  "/:childId/rotate-token",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = childrenService.rotateDeviceToken(
        req.parent!.sub,
        req.params.childId
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

childrenRouter.patch(
  "/:childId/interval",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = childrenService.updateSamplingInterval(
        req.parent!.sub,
        req.params.childId,
        req.body?.intervalSec
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

childrenRouter.put(
  "/:childId/interval",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = childrenService.updateSamplingInterval(
        req.parent!.sub,
        req.params.childId,
        req.body?.intervalSec
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

childrenRouter.delete(
  "/:childId",
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      childrenService.deleteChild(req.parent!.sub, req.params.childId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }
);
