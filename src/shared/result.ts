export interface JsonSuccess<T> {
  ok: true;
  command: string;
  version: string;
  timestamp: string;
  durationMs: number;
  data: T;
}

export interface JsonFailure {
  ok: false;
  command: string;
  version: string;
  timestamp: string;
  durationMs: number;
  error: {
    code: string;
    message: string;
    details?: unknown;
    hint?: string;
  };
}

export type JsonEnvelope<T> = JsonSuccess<T> | JsonFailure;

export interface Pagination {
  limit: number;
  offset: number;
  total?: number;
}
