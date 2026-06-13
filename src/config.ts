export interface Config {
  port: number;
  jwtSecret: string;
  redisUrl: string;
  maxDocumentSize: number;
  operationRateLimit: number;
  presenceTimeout: number;
}

export function loadConfig(): Config {
  return {
    port: parseInt(process.env.PORT || '4000', 10),
    jwtSecret: process.env.JWT_SECRET || 'synapse-secret-change-me',
    redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
    maxDocumentSize: parseInt(process.env.MAX_DOCUMENT_SIZE || '10485760', 10),
    operationRateLimit: parseInt(process.env.OP_RATE_LIMIT || '100', 10),
    presenceTimeout: parseInt(process.env.PRESENCE_TIMEOUT || '30000', 10),
  };
}
