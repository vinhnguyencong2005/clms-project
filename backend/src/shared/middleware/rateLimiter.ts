import { NextFunction, Request, Response } from "express";

interface Bucket {
  timestamps: number[];
}

/**
 * Sliding-window IP rate limiter (SEC3).
 */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  label: string;
}) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";

    const now = Date.now();
    const cutoff = now - options.windowMs;
    const bucket = buckets.get(clientIp) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      res.status(429).json({
        error: `Too many ${options.label} requests. Please retry shortly.`,
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(clientIp, bucket);
    next();
  };
}
