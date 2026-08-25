import { z } from 'zod';

export const loginSchema = z.object({
  email: z.email('Email invalido'),
  password: z.string().min(8, 'La password debe tener al menos 8 caracteres'),
});

export type LoginInput = z.infer<typeof loginSchema>;
