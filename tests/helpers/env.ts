import dotenv from 'dotenv';

// Carga las variables reales del .env del proyecto (credenciales de esta maquina).
dotenv.config();

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error(
    'TEST_DATABASE_URL no esta definida. Los tests de integracion la necesitan para ' +
      'conectarse a la base de datos de test (revancha_test) y NUNCA a la de desarrollo. ' +
      'Definila en el archivo .env.',
  );
}

process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT ?? '4001';
// La API bajo test siempre corre contra la base de test, nunca contra la de desarrollo.
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'secreto_de_test_con_mas_de_32_caracteres_ok';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.BCRYPT_SALT_ROUNDS = process.env.BCRYPT_SALT_ROUNDS ?? '4';
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS ?? 'http://localhost:3000';
process.env.BOT_API_KEY = process.env.BOT_API_KEY ?? 'api_key_de_test';
