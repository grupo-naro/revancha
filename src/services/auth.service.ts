import type { RolUsuario, User } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { LoginInput } from '../dtos/auth.dto';
import { AppError } from '../utils/AppError';
import { verifyPassword } from '../utils/hash';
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

export const login = async (
  input: LoginInput,
): Promise<{ token: string; user: UsuarioPublico }> => {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  // Mismo error para usuario inexistente, inactivo y password incorrecta:
  // distinguirlos filtraria que emails estan registrados.
  if (!user || !user.activo || !(await verifyPassword(input.password, user.passwordHash))) {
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
