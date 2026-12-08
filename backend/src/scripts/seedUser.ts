import { closeDatabase, initDatabase } from '../db';
import { config } from '../config';
import { hashPassword } from '../auth';
import {
  createUser,
  findUserByEmail,
  updateUserPassword,
  updateUserRole,
} from '../repositories/usersRepository';

/**
 * Crea o actualiza un usuario de la aplicacion.
 *
 * Uso:
 *   npm --workspace backend run user:create -- correo contraseña "Nombre" admin
 *   npm --workspace backend run user:create -- correo contraseña "Nombre" user
 *
 * Si no se pasan argumentos se usan ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME.
 */
async function main(): Promise<void> {
  const email = (process.argv[2] || config.auth.adminEmail || '').trim().toLowerCase();
  const password = process.argv[3] || config.auth.adminPassword || '';
  const name = (process.argv[4] || config.auth.adminName || '').trim();
  const role = process.argv[5] === 'admin' ? 'admin' : 'user';

  if (!email || !password) {
    console.error('Uso: npm run user:create -- correo contraseña "Nombre" [admin|user]');
    console.error('Tambien puedes definir ADMIN_EMAIL y ADMIN_PASSWORD en backend/.env.');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error('La contraseña debe tener al menos 8 caracteres.');
    process.exit(1);
  }

  await initDatabase();

  try {
    const existing = await findUserByEmail(email);
    if (existing) {
      await updateUserPassword(existing.id, await hashPassword(password));
      await updateUserRole(existing.id, role);
      console.log(`Usuario actualizado: ${email} (${role})`);
    } else {
      await createUser({
        email,
        passwordHash: await hashPassword(password),
        name,
        role,
      });
      console.log(`Usuario creado: ${email} (${role})`);
    }
  } finally {
    await closeDatabase();
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido');
  process.exit(1);
});
