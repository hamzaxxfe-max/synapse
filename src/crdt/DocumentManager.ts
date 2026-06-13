export interface CRDTOperation {
  id: string;
  userId: string;
  clientId: string;
  timestamp: number;
  type: 'insert' | 'delete' | 'update';
  path: string[];
  value?: unknown;
  position?: number;
  length?: number;
}

export interface DocumentState {
  id: string;
  content: Record<string, unknown>;
  version: number;
  lastModified: number;
}

export class DocumentManager {
  private documents: Map<string, DocumentState> = new Map();
  private operations: Map<string, CRDTOperation[]> = new Map();

  getState(docId: string): DocumentState | null {
    return this.documents.get(docId) || null;
  }

  createDocument(docId: string, initialContent: Record<string, unknown> = {}): DocumentState {
    const doc: DocumentState = {
      id: docId,
      content: initialContent,
      version: 0,
      lastModified: Date.now(),
    };
    this.documents.set(docId, doc);
    this.operations.set(docId, []);
    return doc;
  }

  applyOperation(docId: string, op: CRDTOperation): DocumentState | null {
    const doc = this.documents.get(docId);
    if (!doc) return null;

    const ops = this.operations.get(docId) || [];
    ops.push(op);
    
    this.applyToContent(doc.content, op);
    doc.version++;
    doc.lastModified = Date.now();

    return doc;
  }

  getOperations(docId: string, sinceVersion?: number): CRDTOperation[] {
    const ops = this.operations.get(docId) || [];
    if (sinceVersion === undefined) return ops;
    return ops.slice(sinceVersion);
  }

  mergeDocuments(docId: string, remoteOps: CRDTOperation[]): DocumentState | null {
    const doc = this.documents.get(docId);
    if (!doc) return null;

    const sorted = [...remoteOps].sort((a, b) => a.timestamp - b.timestamp);
    for (const op of sorted) {
      this.applyToContent(doc.content, op);
      doc.version++;
    }
    doc.lastModified = Date.now();
    return doc;
  }

  private applyToContent(content: Record<string, unknown>, op: CRDTOperation): void {
    switch (op.type) {
      case 'insert':
      case 'update':
        this.setNestedValue(content, op.path, op.value);
        break;
      case 'delete':
        this.deleteNestedValue(content, op.path);
        break;
    }
  }

  private setNestedValue(obj: Record<string, unknown>, path: string[], value: unknown): void {
    let current = obj;
    for (let i = 0; i < path.length - 1; i++) {
      if (!(path[i] in current)) {
        current[path[i]] = {};
      }
      current = current[path[i]] as Record<string, unknown>;
    }
    current[path[path.length - 1]] = value;
  }

  private deleteNestedValue(obj: Record<string, unknown>, path: string[]): void {
    let current = obj;
    for (let i = 0; i < path.length - 1; i++) {
      if (!(path[i] in current)) return;
      current = current[path[i]] as Record<string, unknown>;
    }
    delete current[path[path.length - 1]];
  }

  count(): number {
    return this.documents.size;
  }
}
