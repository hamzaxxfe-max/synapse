export class PresenceManager {
  private presence: Map<string, Map<string, PresenceData>> = new Map();
  private eventCount: number = 0;

  join(docId: string, data: PresenceData): void {
    if (!this.presence.has(docId)) {
      this.presence.set(docId, new Map());
    }
    this.presence.get(docId)!.set(data.clientId, data);
    this.eventCount++;
  }

  leave(docId: string, clientId: string): void {
    const docPresence = this.presence.get(docId);
    if (docPresence) {
      docPresence.delete(clientId);
      if (docPresence.size === 0) {
        this.presence.delete(docId);
      }
    }
    this.eventCount++;
  }

  update(docId: string, clientId: string, data: Partial<PresenceData>): void {
    const docPresence = this.presence.get(docId);
    if (docPresence) {
      const existing = docPresence.get(clientId);
      if (existing) {
        Object.assign(existing, data);
        this.eventCount++;
      }
    }
  }

  getPresence(docId: string): PresenceData[] {
    const docPresence = this.presence.get(docId);
    if (!docPresence) return [];
    return Array.from(docPresence.values());
  }

  getEventCount(): number {
    return this.eventCount;
  }
}

export interface PresenceData {
  userId: string;
  clientId: string;
  name: string;
  cursor?: { x: number; y: number };
  status?: 'online' | 'away' | 'busy';
  lastActive?: number;
}
