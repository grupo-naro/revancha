import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';
import { extraerToken } from './authenticate';
import { verifyToken } from '../utils/jwt';

/** Comparación en tiempo constante: un `===` filtra la clave por timing. */
const apiKeyValida = (recibida: string): boolean => {
  const esperada = Buffer.from(env.BOT_API_KEY);
  const actual = Buffer.from(recibida);
  if (esperada.length !== actual.length) return false;
  return timingSafeEqual(esperada, actual);
};

export const botOrJwt: RequestHandler = (req, _res, next) => {
  const apiKey = req.headers['x-api-key'];

  if (typeof apiKey === 'string' && apiKey.length > 0) {
    if (!apiKeyValida(apiKey)) {
      next(AppError.unauthorized('API key invalida', 'INVALID_API_KEY'));
      return;
    }
    req.isBot = true;
    next();
    return;
  }

  const token = extraerToken(req.headers.authorization);
  if (!token) {
    next(AppError.unauthorized('Se requiere JWT o api key del bot', 'MISSING_CREDENTIALS'));
    return;
  }

  const payload = verifyToken(token);
  req.user = { id: payload.sub, rol: payload.rol };
  req.isBot = false;
  next();
};
