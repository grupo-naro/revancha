import { app } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';

const server = app.listen(env.PORT, () => {
  console.log(`API La Revancha escuchando en http://localhost:${env.PORT}/api/v1`);
});

const shutdown = async (signal: string): Promise<void> => {
  console.log(`\n${signal} recibido, cerrando...`);
  server.close(() => {
    void prisma.$disconnect().then(() => process.exit(0));
  });
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
