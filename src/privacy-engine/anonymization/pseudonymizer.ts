import { DetectedEntity, PseudonymizationResult, Pseudonymizer } from '../types';

export interface SerializedSessionMapping {
  tokenToOriginal: Array<[string, string]>;
  originalToToken: Array<[string, string]>;
  typeCounters: Record<string, number>;
  createdAt: number;
}

interface SessionMapping {
  tokenToOriginal: Map<string, string>;
  originalToToken: Map<string, string>;
  typeCounters: Record<string, number>;
  createdAt: number;
}

/**
 * In-Memory Local Pseudonymizer.
 * Creates reversible pseudonyms (e.g., <EMAIL_1>, <PHONE_1>) strictly in volatile memory.
 * Never persists raw sensitive data to localStorage or persistent storage.
 */
export class LocalSessionPseudonymizer implements Pseudonymizer {
  private sessions: Map<string, SessionMapping> = new Map();

  pseudonymize(text: string, entities: DetectedEntity[]): PseudonymizationResult {
    const sessionId = this.generateSessionId();
    const session: SessionMapping = {
      tokenToOriginal: new Map(),
      originalToToken: new Map(),
      typeCounters: {},
      createdAt: Date.now(),
    };
    this.sessions.set(sessionId, session);

    if (!text || entities.length === 0) {
      return {
        originalText: text,
        sanitizedText: text,
        entities: [],
        maskCount: 0,
        sessionId,
        tokensCount: 0,
      };
    }

    // Sort forward to establish consistent token numbering
    const forward = [...entities].sort((a, b) => a.start - b.start);
    const entityTokenMap = new Map<string, string>();

    for (const entity of forward) {
      let token = session.originalToToken.get(entity.value);

      if (!token) {
        const count = (session.typeCounters[entity.type] || 0) + 1;
        session.typeCounters[entity.type] = count;
        token = `<${entity.type}_${count}>`;

        session.originalToToken.set(entity.value, token);
        session.tokenToOriginal.set(token, entity.value);
      }

      entityTokenMap.set(entity.id, token);
    }

    // Replace backwards from end to start to prevent index drift
    const backward = [...entities].sort((a, b) => b.start - a.start);
    let sanitized = text;

    for (const entity of backward) {
      const token = entityTokenMap.get(entity.id);
      if (token) {
        sanitized = sanitized.slice(0, entity.start) + token + sanitized.slice(entity.end);
      }
    }

    return {
      originalText: text,
      sanitizedText: sanitized,
      entities,
      maskCount: entities.length,
      sessionId,
      tokensCount: session.tokenToOriginal.size,
    };
  }

  createSession(): string {
    const sessionId = this.generateSessionId();
    this.sessions.set(sessionId, {
      tokenToOriginal: new Map(),
      originalToToken: new Map(),
      typeCounters: {},
      createdAt: Date.now(),
    });
    return sessionId;
  }

  getOrCreateToken(sessionId: string, entity: DetectedEntity): string {
    let session = this.sessions.get(sessionId);
    if (!session) {
      session = {
        tokenToOriginal: new Map(),
        originalToToken: new Map(),
        typeCounters: {},
        createdAt: Date.now(),
      };
      this.sessions.set(sessionId, session);
    }

    let token = session.originalToToken.get(entity.value);
    if (!token) {
      const count = (session.typeCounters[entity.type] || 0) + 1;
      session.typeCounters[entity.type] = count;
      token = `<${entity.type}_${count}>`;
      session.originalToToken.set(entity.value, token);
      session.tokenToOriginal.set(token, entity.value);
    }
    return token;
  }

  depseudonymize(pseudonymizedText: string, sessionId: string): string {
    const session = this.sessions.get(sessionId);
    if (!session || !pseudonymizedText) {
      return pseudonymizedText;
    }

    let restored = pseudonymizedText;
    // Replace all tokens with original values
    for (const [token, original] of session.tokenToOriginal.entries()) {
      restored = restored.split(token).join(original);
    }

    return restored;
  }

  hasActiveSession(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  exportSession(sessionId: string): SerializedSessionMapping | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    return {
      tokenToOriginal: Array.from(session.tokenToOriginal.entries()),
      originalToToken: Array.from(session.originalToToken.entries()),
      typeCounters: { ...session.typeCounters },
      createdAt: session.createdAt,
    };
  }

  importSession(sessionId: string, data: SerializedSessionMapping): void {
    this.sessions.set(sessionId, {
      tokenToOriginal: new Map(data.tokenToOriginal),
      originalToToken: new Map(data.originalToToken),
      typeCounters: { ...data.typeCounters },
      createdAt: data.createdAt,
    });
  }

  clearSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.tokenToOriginal.clear();
      session.originalToToken.clear();
      this.sessions.delete(sessionId);
    }
  }

  private generateSessionId(): string {
    return `ps_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
}
