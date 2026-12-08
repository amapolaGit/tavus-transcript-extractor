import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config';
import { ApiError } from './errors';
import {
  countUsers,
  createUser,
  findUserByEmail,
  findUserById,
  type AuthUser,
  type UserRole,
} from './repositories/usersRepository';

const BCRYPT_ROUNDS = 10;

interface TokenPayload extends jwt.JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export function signAuthToken(user: AuthUser): { token: string; expiresAt: string } {
  const tokenTtlSeconds = Math.floor(config.auth.tokenTtlMs / 1000);
  const token = jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    config.auth.jwtSecret,
    { expiresIn: tokenTtlSeconds },
  );
  return {
    token,
    expiresAt: new Date(Date.now() + tokenTtlSeconds * 1000).toISOString(),
  };
}

export function verifyAuthToken(token: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, config.auth.jwtSecret) as TokenPayload;
    if (!payload?.sub || !payload.email || !payload.role) return null;
    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name ?? '',
      role: payload.role,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.header('authorization') ?? '';
  if (header.toLowerCase().startsWith('bearer ')) {
    const token = header.slice(7).trim();
    return token || null;
  }
  const fallback = req.header('x-auth-token');
  return fallback && fallback.trim() ? fallback.trim() : null;
}

/**
 * Middleware de autenticacion de la aplicacion (login con email y contraseña).
 * Se aplica despues de las rutas publicas (health y auth/login).
 * El rol y el estado activo se leen de MySQL en cada solicitud para que los
 * cambios hechos por un administrador surtan efecto de inmediato.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    next(new ApiError(401, 'AUTH_REQUIRED', 'Inicia sesion para acceder a la aplicacion.'));
    return;
  }

  const tokenUser = verifyAuthToken(token);
  if (!tokenUser) {
    next(new ApiError(401, 'AUTH_INVALID', 'Tu sesion expiro o no es valida. Vuelve a iniciar sesion.'));
    return;
  }

  let current;
  try {
    current = await findUserById(tokenUser.id);
  } catch (error) {
    next(error);
    return;
  }

  if (!current || !current.isActive) {
    next(
      new ApiError(
        401,
        'AUTH_INVALID',
        'Tu cuenta no existe o fue desactivada. Contacta al administrador.',
      ),
    );
    return;
  }

  res.locals.authUser = {
    id: current.id,
    email: current.email,
    name: current.name,
    role: current.role,
  } satisfies AuthUser;
  next();
}

/** Middleware para acciones exclusivas de administradores. */
export function requireAdmin(_req: Request, res: Response, next: NextFunction): void {
  const user = getAuthUser(res);
  if (user.role !== 'admin') {
    next(
      new ApiError(
        403,
        'ADMIN_REQUIRED',
        'Esta accion requiere permisos de administrador.',
      ),
    );
    return;
  }
  next();
}

export function getAuthUser(res: Response): AuthUser {
  return res.locals.authUser as AuthUser;
}

export function validatePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
    throw new ApiError(
      400,
      'INVALID_PASSWORD',
      'La contraseña debe tener entre 8 y 128 caracteres.',
    );
  }
  return value;
}

export function validateEmail(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_EMAIL', 'El correo electronico es obligatorio.');
  }
  const email = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    throw new ApiError(400, 'INVALID_EMAIL', 'El correo electronico no tiene un formato valido.');
  }
  return email;
}

/**
 * Crea el usuario administrador inicial a partir de ADMIN_EMAIL / ADMIN_PASSWORD.
 * Si el usuario ya existe no se sobrescribe la contraseña (para no romper cambios hechos
 * desde la aplicacion). Solo se asegura el rol de administrador.
 */
export async function ensureAdminUser(): Promise<void> {
  const { adminEmail, adminPassword, adminName } = config.auth;

  if (!adminEmail || !adminPassword) {
    const total = await countUsers();
    if (total === 0) {
      console.warn(
        '[auth] No hay usuarios en la base de datos. Define ADMIN_EMAIL y ADMIN_PASSWORD ' +
          'en backend/.env y reinicia para crear el primer administrador.',
      );
    }
    return;
  }

  if (adminPassword.length < 8) {
    console.warn('[auth] ADMIN_PASSWORD debe tener al menos 8 caracteres; no se creo el administrador.');
    return;
  }

  const existing = await findUserByEmail(adminEmail);
  if (existing) {
    // No se sobrescribe el rol ni la contraseña: la gestion de usuarios ya se
    // hace desde la interfaz y un reinicio no debe revertir cambios.
    return;
  }

  const total = await countUsers();
  if (total > 0) {
    console.warn(
      `[auth] ADMIN_EMAIL ${adminEmail} no existe y ya hay usuarios. ` +
        'No se crea automaticamente para no alterar los roles existentes.',
    );
    return;
  }

  await createUser({
    email: adminEmail,
    passwordHash: await hashPassword(adminPassword),
    name: adminName,
    role: 'admin',
  });
  console.log(`[auth] Administrador inicial creado: ${adminEmail}`);
}
