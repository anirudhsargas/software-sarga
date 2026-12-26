const mockQuery = jest.fn();
const mockConnection = {
  query: jest.fn(), beginTransaction: jest.fn(), commit: jest.fn(),
  rollback: jest.fn(), release: jest.fn(),
};
jest.mock('../database', () => ({ pool: { query: mockQuery, getConnection: jest.fn(async () => mockConnection) } }));
jest.mock('../middleware/auth', () => ({
  authenticateToken: (req, _res, next) => { req.user = { id: 1, role: req.headers['x-test-role'] || 'Designer' }; next(); },
  authorizeRoles: (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.sendStatus(403),
}));
jest.mock('../helpers', () => ({ auditLog: jest.fn(), asyncHandler: fn => fn }));
jest.mock('../routes/jobs', () => ({ invalidateHierarchyCache: jest.fn() }));
jest.mock('../helpers/cloudinaryUpload', () => ({ uploadBufferToCloudinary: jest.fn(), deleteFromCloudinary: jest.fn() }));
const express = require('express');
const request = require('supertest');
const app = express();
app.use(express.json());
app.use('/api', require('../routes/products')({ single: () => (_req, _res, next) => next() }, async () => {}));

describe('pricing basis product approval workflow (mock database)', () => {
  let proposed;
  const current = { id: 8, subcategory_id: 2, name: 'A4', calculation_type: 'Slab', pricing_basis: null };
  beforeEach(() => {
    jest.clearAllMocks();
    proposed = null;
    mockQuery.mockImplementation(async (sql, args) => {
      if (sql.includes('SELECT * FROM sarga_products WHERE id')) return [[current]];
      if (sql.includes('INSERT INTO sarga_product_update_requests')) { proposed = JSON.parse(args[2]); return [{ insertId: 42 }]; }
      return [[]];
    });
    mockConnection.query.mockImplementation(async (sql, args) => {
      if (sql.includes('FROM sarga_product_update_requests')) return [[{ id: 42, product_id: 8, status: 'pending', request_type: 'edit', current_data: JSON.stringify(current), proposed_data: JSON.stringify(proposed) }]];
      if (sql.includes('SELECT company_code FROM sarga_products')) return [[{ company_code: null }]];
      return [[]];
    });
  });
  test('designer submits explicit basis; admin approval writes it and commits', async () => {
    const draft = await request(app).put('/api/products/8').set('x-test-role', 'Designer').send({ name: 'A4', pricing_basis: 'per_piece' });
    expect(draft.status).toBe(202);
    expect(proposed.pricing_basis).toBe('per_piece');
    expect(mockConnection.query).not.toHaveBeenCalled();
    const review = await request(app).patch('/api/products/update-requests/42').set('x-test-role', 'Admin').send({ action: 'approve' });
    expect(review.status).toBe(200);
    const update = mockConnection.query.mock.calls.find(([sql]) => sql.startsWith('UPDATE sarga_products SET'));
    expect(update[0]).toContain('pricing_basis = ?');
    expect(update[1]).toContain('per_piece');
    expect(mockConnection.commit).toHaveBeenCalledTimes(1);
  });
  test('rejecting a request does not update the product', async () => {
    proposed = { pricing_basis: 'batch_total' };
    const response = await request(app).patch('/api/products/update-requests/42').set('x-test-role', 'Admin').send({ action: 'reject' });
    expect(response.status).toBe(200);
    expect(mockConnection.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE sarga_products SET'))).toBe(false);
    expect(mockConnection.commit).toHaveBeenCalledTimes(1);
  });
  test('invalid basis and unauthorised approval are rejected', async () => {
    const bad = await request(app).put('/api/products/8').send({ name: 'A4', pricing_basis: 'invalid' });
    expect(bad.status).toBe(400);
    const review = await request(app).patch('/api/products/update-requests/42').set('x-test-role', 'Designer').send({ action: 'approve' });
    expect(review.status).toBe(403);
  });
  test('admin direct edit stores a selected batch basis in its transaction', async () => {
    const response = await request(app).put('/api/products/8').set('x-test-role', 'Admin').send({ name: 'A4', subcategory_id: 2, calculation_type: 'Slab', pricing_basis: 'batch_total', slabs: [] });
    expect(response.status).toBe(200);
    expect(mockConnection.query.mock.calls).toEqual(expect.arrayContaining([
      ['UPDATE sarga_products SET pricing_basis = ? WHERE id = ?', ['batch_total', '8']],
    ]));
    expect(mockConnection.commit).toHaveBeenCalledTimes(1);
  });
});
