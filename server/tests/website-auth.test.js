const mockQuery = jest.fn(async sql => sql.includes('SELECT id FROM sarga_products') ? [[{ id: 8 }]] : [[]]);
jest.mock('../database', () => ({ pool: { query: mockQuery } }));
jest.mock('../helpers/logger', () => ({ warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() }));
jest.mock('../services/auditService', () => ({ createAuditEntry: jest.fn(), getModuleFromPath: () => 'test', extractUserAgentInfo: () => ({}) }));
process.env.JWT_SECRET = 'isolated-test-secret-at-least-32-characters-long';
jest.useFakeTimers();
const router = require('../routes/websiteCatalog');
jest.clearAllTimers();
jest.useRealTimers();
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = express(); app.use(express.json()); app.use('/api', router);
const token = role => jwt.sign({ id: 1, role }, process.env.JWT_SECRET, { expiresIn: '1h' });

test('website publication settings use software authentication and role checks', async () => {
  expect((await request(app).get('/api/website/admin/products/8')).status).toBe(401);
  expect((await request(app).get('/api/website/admin/products/8').set('Authorization', 'Bearer invalid')).status).toBe(401);
  expect((await request(app).get('/api/website/admin/products/8').set('Authorization', 'Bearer ' + token('Front Office'))).status).toBe(403);
  const allowed = await request(app).get('/api/website/admin/products/8').set('Authorization', 'Bearer ' + token('Designer'));
  expect(allowed.status).toBe(200);
  expect(allowed.body.published).toBe(0);
  expect((await request(app).get('/api/website/session')).status).toBe(401);
  expect((await request(app).get('/api/website/session').set('Authorization', 'Bearer ' + token('Front Office'))).status).toBe(403);
  const session = await request(app).get('/api/website/session').set('Authorization', 'Bearer ' + token('Designer'));
  expect(session.status).toBe(200); expect(session.body).toEqual({ ok: true });
});
