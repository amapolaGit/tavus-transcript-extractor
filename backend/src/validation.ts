import { config } from './config';
import { ApiError } from './errors';

export function requireApiKey(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_API_KEY', 'La Tavus API Key es obligatoria.');
  }
  const apiKey = value.trim();
  if (apiKey.length < 8 || apiKey.length > 300) {
    throw new ApiError(400, 'INVALID_API_KEY', 'La Tavus API Key no tiene una longitud valida.');
  }
  if (/\s/.test(apiKey)) {
    throw new ApiError(400, 'INVALID_API_KEY', 'La Tavus API Key no debe contener espacios.');
  }
  return apiKey;
}

export function requirePalId(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_PAL_ID', 'El PAL ID es obligatorio.');
  }
  const palId = value.trim();
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(palId)) {
    throw new ApiError(
      400,
      'INVALID_PAL_ID',
      'El PAL ID debe tener entre 3 y 64 caracteres alfanumericos, guiones o guiones bajos.',
    );
  }
  return palId;
}

export function parseConcurrency(value: unknown): number {
  if (value === undefined || value === null || value === '') return config.defaultConcurrency;
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > config.maxConcurrency) {
    throw new ApiError(
      400,
      'INVALID_CONCURRENCY',
      `La concurrencia debe ser un entero entre 1 y ${config.maxConcurrency}.`,
    );
  }
  return parsed;
}

export function requireConversationId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{3,128}$/.test(value)) {
    throw new ApiError(400, 'INVALID_CONVERSATION_ID', 'El identificador de conversacion no es valido.');
  }
  return value;
}
