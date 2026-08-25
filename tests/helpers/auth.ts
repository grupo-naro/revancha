import type { RolUsuario, User } from '@prisma/client';
import { prisma } from '../../src/config/prisma';
import { hashPassword } from '../../src/utils/hash';
import { signToken } from '../../src/utils/jwt';

export const PASSWORD_DE_PRUEBA = 'Password123!';

export const crearUsuario = async (
  rol: RolUsuario,
  overrides: Partial<Pick<User, 'email' | 'nombre'>> = {},
): Promise<User> =>
  prisma.user.create({
    data: {
      nombre: overrides.nombre ?? `Usuario ${rol}`,
      email: overrides.email ?? `${rol.toLowerCase()}-${Date.now()}@larevancha.com`,
      passwordHash: await hashPassword(PASSWORD_DE_PRUEBA),
      rol,
    },
  });

export const tokenPara = (user: User): string => signToken({ sub: user.id, rol: user.rol });

export const authHeader = (user: User): [string, string] => ['Authorization', `Bearer ${tokenPara(user)}`];
