import path from "path";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import { config } from "./config";
import { authRouter } from "./modules/auth/auth.controller";
import { childrenRouter } from "./modules/children/children.controller";
import { geofencesRouter } from "./modules/geofences/geofences.controller";
import { locationRouter } from "./modules/location/location.controller";
import { startDeviceStatusMonitor } from "./modules/location/location.service";
import { notificationsRouter } from "./modules/notifications/notifications.controller";
import { initNotificationSubscribers } from "./modules/notifications/notifications.service";
import { initDatabase } from "./shared/database";
import { AppError } from "./shared/errors";

export function createApp() {
  const app = express();

  // Required when running behind a reverse proxy (e.g. Nginx)
  app.set("trust proxy", 1);

  app.use(cors());
  app.use(express.json({ limit: "256kb" }));

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    next();
  });

  app.get("/api/v1/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "clms-backend",
      timestampUtc: new Date().toISOString(),
    });
  });

  // Layered Modular Monolith routes
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/children", childrenRouter);
  app.use("/api/v1/children/:childId/geofences", geofencesRouter);
  app.use("/api/v1", locationRouter);
  app.use("/api/v1", notificationsRouter);

  // Serve Parent Web UI static assets on the same origin & port
  const publicDir = path.resolve(__dirname, "..", "public");
  app.use(express.static(publicDir));

  // Fallback for root / SPA navigation
  app.get("/", (_req, res) => {
    res.sendFile(path.join(publicDir, "index.html"));
  });

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error("[CLMS SERVER ERROR]", err);
    res.status(500).json({ error: "Internal server error." });
  });

  return app;
}

async function main() {
  await initDatabase();
  initNotificationSubscribers();
  startDeviceStatusMonitor();

  const app = createApp();
  app.listen(config.PORT, config.HOST, () => {
    console.log(
      `[CLMS] Parent Web UI:        http://localhost:${config.PORT} (bound to ${config.HOST}:${config.PORT})`
    );
    console.log(
      `[CLMS] Android GPS Endpoint: POST http://localhost:${config.PORT}/api/v1/locations`
    );
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Failed to start CLMS server:", err);
    process.exit(1);
  });
}
