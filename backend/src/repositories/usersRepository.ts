import { randomUUID } from 'node:crypto';
import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { getPool } from '../db';

export type UserRole = 'admin' | 'user';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AdminUserRecord extends AuthUser {
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface UserRow extends RowDataPacket {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: UserRole;
  is_active: number;
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface UserWithPassword extends AuthUser {
  passwordHash: string;
  isActive: boolean;
}

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
}

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toAdminUser(row: UserRow): AdminUserRecord {
  return {
    ...toAuthUser(row),
    isActive: row.is_active === 1,
    lastLoginAt: toIso(row.last_login_at),
    createdAt: row.created_at.toISOString(),
  };
}

export async function findUserByEmail(email: string): Promise<UserWithPassword | null> {
  const [rows] = await getPool().query<UserRow[]>(
    `SELECT id, email, password_hash, name, role, is_active, last_login_at, created_at, updated_at
       FROM users
      WHERE email = ?
      LIMIT 1`,
    [email.trim().toLowerCase()],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    ...toAuthUser(row),
    passwordHash: row.password_hash,
    isActive: row.is_active === 1,
  };
}

export async function findUserById(id: string): Promise<AdminUserRecord | null> {
  const [rows] = await getPool().query<UserRow[]>(
    `SELECT id, email, password_hash, name, role, is_active, last_login_at, created_at, updated_at
       FROM users
      WHERE id = ?
      LIMIT 1`,
    [id],
  );
  return rows[0] ? toAdminUser(rows[0]) : null;
}

export async function listUsers(): Promise<AdminUserRecord[]> {
  const [rows] = await getPool().query<UserRow[]>(
    `SELECT id, email, password_hash, name, role, is_active, last_login_at, created_at, updated_at
       FROM users
      ORDER BY (role = 'admin') DESC, name ASC, email ASC`,
  );
  return rows.map(toAdminUser);
}

export async function countActiveAdmins(): Promise<number> {
  const [rows] = await getPool().query<Array<RowDataPacket & { total: number | string }>>(
    "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = 1",
  );
  return Number(rows[0]?.total ?? 0);
}

export async function updateUserProfile(
  userId: string,
  input: { name?: string; role?: UserRole; isActive?: boolean },
): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];

  if (input.name !== undefined) {
    sets.push('name = ?');
    params.push(input.name);
  }
  if (input.role !== undefined) {
    sets.push('role = ?');
    params.push(input.role);
  }
  if (input.isActive !== undefined) {
    sets.push('is_active = ?');
    params.push(input.isActive ? 1 : 0);
  }

  if (sets.length === 0) return;
  params.push(userId);

  await getPool().query<ResultSetHeader>(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function countUsers(): Promise<number> {
  const [rows] = await getPool().query<Array<RowDataPacket & { total: number | string }>>(
    'SELECT COUNT(*) AS total FROM users',
  );
  return Number(rows[0]?.total ?? 0);
}

export async function createUser(input: {
  email: string;
  passwordHash: string;
  name?: string;
  role?: UserRole;
}): Promise<AuthUser> {
  const id = randomUUID();
  const email = input.email.trim().toLowerCase();
  const name = (input.name ?? '').trim();

  await getPool().query<ResultSetHeader>(
    `INSERT INTO users (id, email, password_hash, name, role)
     VALUES (?, ?, ?, ?, ?)`,
    [id, email, input.passwordHash, name, input.role ?? 'user'],
  );

  return { id, email, name, role: input.role ?? 'user' };
}

export async function updateUserPassword(userId: string, passwordHash: string): Promise<void> {
  await getPool().query<ResultSetHeader>('UPDATE users SET password_hash = ? WHERE id = ?', [
    passwordHash,
    userId,
  ]);
}

export async function updateUserRole(userId: string, role: UserRole): Promise<void> {
  await getPool().query<ResultSetHeader>('UPDATE users SET role = ? WHERE id = ?', [role, userId]);
}

export async function touchLastLogin(userId: string): Promise<void> {
  await getPool().query<ResultSetHeader>(
    'UPDATE users SET last_login_at = UTC_TIMESTAMP(3) WHERE id = ?',
    [userId],
  );
}
