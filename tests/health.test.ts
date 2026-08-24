import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';

describe('infraestructura HTTP', () => {
  it('responde el healthcheck', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok' } });
  });

  it('devuelve 404 en JSON con la forma de error acordada', async () => {
    const res = await request(app).get('/api/v1/ruta-inexistente');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(typeof res.body.error).toBe('string');
  });
});
