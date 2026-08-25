import { randomBytes } from 'node:crypto';
import type { RolUsuario, User } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { LoginInput } from '../dtos/auth.dto';
import { AppError } from '../utils/AppError';
import { hashPassword, verifyPassword } from '../utils/hash';
import { signToken } from '../utils/jwt';

export interface UsuarioPublico {
  id: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  createdAt: Date;
}

const aPublico = (user: User): UsuarioPublico => ({
  id: user.id,
  nombre: user.nombre,
  email: user.email,
  rol: user.rol,
  createdAt: user.createdAt,
});

// Hash senuelo, generado una unica vez al costo configurado (env.BCRYPT_SALT_ROUNDS),
// para comparar contra el cuando no hay un usuario real con el que comparar. Asi
// bcrypt.compare siempre paga el mismo costo, sin importar si el email existe,
// si la cuenta esta activa o si la password es incorrecta: el tiempo de respuesta
// no filtra informacion (ataque de timing / enumeracion de emails).
let hashSenueloPromise: Promise<string> | null = null;
const obtenerHashSenuelo = (): Promise<string> => {
  hashSenueloPromise ??= hashPassword(randomBytes(32).toString('hex'));
  return hashSenueloPromise;
};

export const login = async (
  input: LoginInput,
): Promise<{ token: string; user: UsuarioPublico }> => {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  const hashParaComparar = user?.passwordHash ?? (await obtenerHashSenuelo());
  const passwordValida = await verifyPassword(input.password, hashParaComparar);

  // Mismo error (y mismo costo de comparacion) para usuario inexistente, inactivo
  // y password incorrecta: distinguirlos, en el body o en el tiempo de respuesta,
  // filtraria que emails estan registrados.
  if (!user || !user.activo || !passwordValida) {
    throw AppError.unauthorized('Email o password incorrectos', 'INVALID_CREDENTIALS');
  }

  return { token: signToken({ sub: user.id, rol: user.rol }), user: aPublico(user) };
};

export const perfil = async (userId: string): Promise<UsuarioPublico> => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.activo) {
    throw AppError.unauthorized('Sesion invalida', 'INVALID_SESSION');
  }
  return aPublico(user);
};
