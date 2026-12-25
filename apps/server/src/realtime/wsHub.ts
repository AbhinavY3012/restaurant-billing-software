import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import type { WsBroadcastEvent } from '@billing/shared-types';
import { env } from '../config/env';

interface AuthedSocket extends WebSocket {
  businessId?: string;
  userId?: string;
}

class WsHub {
  private wss: WebSocketServer | null = null;

  attach(server: HttpServer) {
    this.wss = new WebSocketServer({ server, path: '/ws/billing' });

    this.wss.on('connection', (ws: AuthedSocket, req) => {
      try {
        const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
        const token = url.searchParams.get('token');
        if (!token) {
          ws.close(4001, 'Missing auth token');
          return;
        }
        const payload = jwt.verify(token, env.jwtSecret) as { userId: string; businessId: string };
        ws.businessId = payload.businessId;
        ws.userId = payload.userId;

        ws.send(JSON.stringify({ event: 'connected', businessId: payload.businessId, timestamp: new Date().toISOString() }));
      } catch {
        ws.close(4003, 'Invalid auth token');
      }
    });
  }

  broadcast(event: WsBroadcastEvent) {
    if (!this.wss) return;
    const message = JSON.stringify(event);
    this.wss.clients.forEach((client) => {
      const authed = client as AuthedSocket;
      if (authed.readyState === WebSocket.OPEN && authed.businessId === event.businessId) {
        authed.send(message);
      }
    });
  }
}

export const wsHub = new WsHub();
