import { WebSocket } from 'ws';
import { DocumentManager, CRDTOperation } from '../crdt/DocumentManager';
import { PresenceManager } from '../presence/PresenceManager';

interface SyncSubscriber {
  ws: WebSocket;
  clientId: string;
}

export class SyncManager {
  private documentManager: DocumentManager;
  private presenceManager: PresenceManager;
  private subscribers: Map<string, Set<SyncSubscriber>> = new Map();
  private operationCount: number = 0;

  constructor(documentManager: DocumentManager, presenceManager: PresenceManager) {
    this.documentManager = documentManager;
    this.presenceManager = presenceManager;
  }

  subscribe(docId: string, ws: WebSocket, clientId: string): void {
    if (!this.subscribers.has(docId)) {
      this.subscribers.set(docId, new Set());
      this.documentManager.createDocument(docId);
    }
    this.subscribers.get(docId)!.add({ ws, clientId });
  }

  unsubscribe(docId: string, ws: WebSocket): void {
    const subs = this.subscribers.get(docId);
    if (subs) {
      for (const sub of subs) {
        if (sub.ws === ws) {
          subs.delete(sub);
          break;
        }
      }
      if (subs.size === 0) {
        this.subscribers.delete(docId);
      }
    }
  }

  applyOperation(docId: string, operation: CRDTOperation, sourceClientId: string): void {
    this.documentManager.applyOperation(docId, operation);
    this.operationCount++;

    const subs = this.subscribers.get(docId);
    if (!subs) return;

    const message = JSON.stringify({
      type: 'op_ack',
      operation,
      version: this.documentManager.getState(docId)?.version,
    });

    for (const sub of subs) {
      if (sub.clientId !== sourceClientId && sub.ws.readyState === WebSocket.OPEN) {
        sub.ws.send(message);
      }
    }
  }

  getOperationCount(): number {
    return this.operationCount;
  }
}
