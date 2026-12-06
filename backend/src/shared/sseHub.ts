import { Response } from "express";

/**
 * Manages active Server-Sent Events (SSE) connections per parent ID
 * so the Parent Web UI receives live GPS updates and alerts immediately.
 */
class SseHub {
  private clients = new Map<string, Set<Response>>();

  addClient(parentId: string, res: Response): () => void {
    let set = this.clients.get(parentId);
    if (!set) {
      set = new Set<Response>();
      this.clients.set(parentId, set);
    }
    set.add(res);

    // Periodic heartbeat keeps reverse proxies from closing idle SSE streams
    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(": heartbeat\n\n");
      }
    }, 20_000);

    return () => {
      clearInterval(heartbeat);
      const current = this.clients.get(parentId);
      if (current) {
        current.delete(res);
        if (current.size === 0) {
          this.clients.delete(parentId);
        }
      }
    };
  }

  hasConnectedClients(parentId: string): boolean {
    const set = this.clients.get(parentId);
    return !!set && set.size > 0;
  }

  sendToParent(parentId: string, eventName: string, data: unknown): boolean {
    const set = this.clients.get(parentId);
    if (!set || set.size === 0) return false;
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    let delivered = false;
    for (const res of set) {
      if (!res.writableEnded) {
        res.write(payload);
        delivered = true;
      }
    }
    return delivered;
  }
}

export const sseHub = new SseHub();
