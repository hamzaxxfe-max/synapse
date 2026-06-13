import { WebSocketServer, WebSocket } from 'ws';
import { createServer, IncomingMessage, ServerResponse } from 'http';
import { randomUUID } from 'crypto';
import { parse } from 'url';

import { AuthManager } from './auth/AuthManager';
import { DocumentManager } from './crdt/DocumentManager';
import { PresenceManager } from './presence/PresenceManager';
import { SyncManager } from './sync/SyncManager';
import { Logger } from './utils/Logger';
import { Config } from './config';

export class SynapseServer {
  private httpServer: ReturnType<typeof createServer>;
  private wss: WebSocketServer;
  private authManager: AuthManager;
  private documentManager: DocumentManager;
  private presenceManager: PresenceManager;
  private syncManager: SyncManager;
  private logger: Logger;
  private config: Config;

  constructor(config: Config) {
    this.config = config;
    this.logger = new Logger('Synapse');
    this.authManager = new AuthManager(config);
    this.documentManager = new DocumentManager();
    this.presenceManager = new PresenceManager();
    this.syncManager = new SyncManager(this.documentManager, this.presenceManager);

    this.httpServer = createServer((req, res) => this.handleHTTP(req, res));
    this.wss = new WebSocketServer({ 
      server: this.httpServer, 
      path: '/ws',
      maxPayload: 1024 * 1024 * 10 
    });

    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
  }

  async start(): Promise<void> {
    return new Promise((resolve) => {
      this.httpServer.listen(this.config.port, () => {
        this.logger.info(`Synapse server listening on port ${this.config.port}`);

        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    return new Promise((resolve) => {
      this.wss.close(() => {
        this.httpServer.close(() => {
          this.logger.info('Synapse server stopped');
          resolve();
        });
      });
    });
  }

  private handleHTTP(req: IncomingMessage, res: ServerResponse): void {
    const parsedUrl = parse(req.url || '', true);
    const path = parsedUrl.pathname || '';

    if (req.method === 'GET' && path === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ 
        status: 'ok', 
        version: '1.0.0',
        uptime: process.uptime(),
        connections: this.wss.clients.size,
        documents: this.documentManager.count(),
      }));
      return;
    }

    if (req.method === 'GET' && path === '/metrics') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        connections: this.wss.clients.size,
        documents: this.documentManager.count(),
        operations: this.syncManager.getOperationCount(),
        presence_events: this.presenceManager.getEventCount(),
      }));
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage): void {
    const url = parse(req.url || '', true);
    const token = url.query.token as string;
    const docId = url.query.doc as string;

    if (!token) {
      ws.close(4001, 'Authentication required');
      return;
    }

    const user = this.authManager.verifyToken(token);
    if (!user) {
      ws.close(4001, 'Invalid token');
      return;
    }

    if (!docId) {
      ws.close(4002, 'Document ID required');
      return;
    }

    this.logger.info(`Client ${user.id} connected to document ${docId}`);

    
    const clientId = randomUUID();
    (ws as any).data = { clientId, userId: user.id, docId };

    this.presenceManager.join(docId, { userId: user.id, clientId, name: user.name });
    this.syncManager.subscribe(docId, ws, clientId);

    const state = this.documentManager.getState(docId);
    ws.send(JSON.stringify({
      type: 'sync_state',
      document: state,
      clients: this.presenceManager.getPresence(docId),
    }));

    this.broadcast(docId, {
      type: 'user_joined',
      userId: user.id,
      clientId,
      name: user.name,
    }, clientId);

    ws.on('message', (data) => this.handleMessage(ws, data.toString()));
    ws.on('close', () => this.handleDisconnect(ws, docId, clientId, user.id));
    ws.on('error', (err) => this.logger.error(`WebSocket error: ${err}`));
  }

  private handleMessage(ws: WebSocket, raw: string): void {
    try {
      const message = JSON.parse(raw);
      const { clientId, docId } = (ws as any).data as { clientId: string; docId: string };

      switch (message.type) {
        case 'op':
          this.syncManager.applyOperation(docId, message.operation, clientId);
          break;
        case 'presence':
          this.presenceManager.update(docId, clientId, message.data);
          this.broadcast(docId, {
            type: 'presence_update',
            clientId,
            data: message.data,
          }, clientId);
          break;
        case 'ping':
          ws.send(JSON.stringify({ type: 'pong' }));
          break;
        default:
          this.logger.warn(`Unknown message type: ${message.type}`);
        }
      } catch (err) {
        this.logger.error(`Failed to handle message: ${err}`);
      }
  }

  private handleDisconnect(ws: WebSocket, docId: string, clientId: string, userId: string): void {
    this.logger.info(`Client ${clientId} disconnected from ${docId}`);
    this.presenceManager.leave(docId, clientId);
    this.syncManager.unsubscribe(docId, ws);
    this.broadcast(docId, { type: 'user_left', userId, clientId }, clientId);
  }

  private broadcast(docId: string, message: unknown, excludeClientId?: string): void {
    const data = JSON.stringify(message);
    this.wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN && (client as any).data.docId === docId) {
        if (excludeClientId && (client as any).data.clientId === excludeClientId) return;
        client.send(data);
      }
    });
  }
}
