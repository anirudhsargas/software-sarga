// Runs only against the dedicated local test server; never uses production env vars.
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const express = require('express');
const { execFile } = require('child_process');
const { promisify } = require('util');
const mockPool = { query: (...args) => mockPool.pool.query(...args), getConnection: () => mockPool.pool.getConnection() };
jest.mock('../database', () => ({ pool: mockPool }));
jest.mock('../middleware/auth', () => ({
  authenticateToken: (req, _res, next) => { req.user = { id: 1, role: req.headers['x-test-role'] || 'Designer' }; next(); },
  authorizeRoles: (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.sendStatus(403),
}));
jest.mock('../helpers', () => ({ auditLog: jest.fn(), asyncHandler: fn => fn }));
jest.mock('../routes/jobs', () => ({ invalidateHierarchyCache: jest.fn() }));
jest.mock('../helpers/cloudinaryUpload', () => ({ uploadBufferToCloudinary: jest.fn(), deleteFromCloudinary: jest.fn() }));
const app = express();
app.use(express.json());
app.use('/api', require('../routes/products')({ single: () => (_req, _res, next) => next() }, async () => {}));
app.use('/api', require('../routes/websiteCatalog'));
const testDatabase = `sarga_pricing_test_${process.pid}_${Date.now()}`;

describe('pricing migration and approvals on isolated local MariaDB', () => {
  beforeAll(async () => {
    if (!process.env.SARGA_ISOLATED_TEST_PASSWORD) throw new Error('Dedicated local test password required');
    const port = Number(process.env.SARGA_ISOLATED_TEST_PORT || 43316);
    if (![43316, 43317].includes(port)) throw new Error('Dedicated local test port required');
    const settings = { host: '127.0.0.1', port, user: 'root', password: process.env.SARGA_ISOLATED_TEST_PASSWORD };
    const admin = await mysql.createConnection(settings);
    await admin.query(`CREATE DATABASE \`${testDatabase}\``);
    await admin.end();
    mockPool.pool = mysql.createPool({ ...settings, database: testDatabase, connectionLimit: 2, multipleStatements: true });
    if (port === 43317) {
      // Create the product tables from the repository's actual MySQL schema.
      // Minimal referenced tables keep the test isolated from customer data.
      await mockPool.query('CREATE TABLE sarga_inventory (id INT PRIMARY KEY); CREATE TABLE sarga_staff (id INT PRIMARY KEY)');
      await mockPool.query(fs.readFileSync(path.join(__dirname, '../schemas/005_products.sql'), 'utf8'));
      await mockPool.query('ALTER TABLE sarga_products ADD COLUMN is_deleted TINYINT(1) NOT NULL DEFAULT 0');
      await mockPool.query('ALTER TABLE sarga_products ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1; ALTER TABLE sarga_product_categories ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1; ALTER TABLE sarga_product_subcategories ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1');
      const dynamic = fs.readFileSync(path.join(__dirname, '../schemas/024_dynamic_tables.sql'), 'utf8');
      for (const table of ['sarga_product_links', 'sarga_product_update_requests']) {
        const match = dynamic.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\([\\s\\S]*?;`));
        if (!match) throw new Error(`Missing ${table} in source schema`);
        await mockPool.query(match[0]);
      }
      await mockPool.query(fs.readFileSync(path.join(__dirname, '../schemas/028_product_request_enhancements.sql'), 'utf8'));
      await mockPool.query("INSERT INTO sarga_product_categories (id, name) VALUES (1, 'Test'); INSERT INTO sarga_product_subcategories (id, category_id, name) VALUES (2, 1, 'Test')");
    } else {
      await mockPool.query(`CREATE TABLE sarga_products (
      id INT PRIMARY KEY, subcategory_id INT, name VARCHAR(255), product_code VARCHAR(255), company_name VARCHAR(255),
      company_code VARCHAR(255), size VARCHAR(255), calculation_type VARCHAR(30), description TEXT, image_url TEXT,
      has_paper_rate TINYINT DEFAULT 0, paper_rate DECIMAL(12,2) DEFAULT 0, has_double_side_rate TINYINT DEFAULT 0,
      inventory_item_id INT NULL, is_physical_product TINYINT DEFAULT 0, is_deleted TINYINT DEFAULT 0)`);
      await mockPool.query('CREATE TABLE sarga_product_slabs (id INT AUTO_INCREMENT PRIMARY KEY, product_id INT, min_qty INT, max_qty INT NULL, base_value DECIMAL(12,2), unit_rate DECIMAL(12,2), offset_unit_rate DECIMAL(12,2), double_side_unit_rate DECIMAL(12,2))');
      await mockPool.query('CREATE TABLE sarga_product_extras_template (id INT AUTO_INCREMENT PRIMARY KEY, product_id INT, purpose VARCHAR(255), amount DECIMAL(12,2))');
      await mockPool.query('CREATE TABLE sarga_product_links (id INT AUTO_INCREMENT PRIMARY KEY, product_id INT, name VARCHAR(255), url TEXT)');
      await mockPool.query(`CREATE TABLE sarga_product_update_requests (id INT AUTO_INCREMENT PRIMARY KEY, product_id INT, current_data LONGTEXT, proposed_data LONGTEXT, requested_by INT, status VARCHAR(30), request_type VARCHAR(30), admin_note TEXT, reviewed_by INT, reviewed_at DATETIME)`);
    }
    await mockPool.query(fs.readFileSync(path.join(__dirname, '../schemas/052_product_pricing_basis.sql'), 'utf8'));
    if (port === 43317) await mockPool.query(fs.readFileSync(path.join(__dirname, '../schemas/053_website_publication.sql'), 'utf8'));
    if (port === 43317) await mockPool.query(fs.readFileSync(path.join(__dirname, '../schemas/054_website_category_labels.sql'), 'utf8'));
    await mockPool.query("INSERT INTO sarga_products (id, subcategory_id, name, calculation_type) VALUES (8, 2, 'A4', 'Slab')");
  });
  afterAll(async () => {
    if (mockPool.pool) {
      await mockPool.query(`DROP DATABASE \`${testDatabase}\``);
      await mockPool.pool.end();
    }
  });

  test('migration leaves existing product unconfigured, then approval persists the requested basis', async () => {
    const [[before]] = await mockPool.query('SELECT pricing_basis FROM sarga_products WHERE id=8');
    expect(before.pricing_basis).toBeNull();
    const submit = await request(app).put('/api/products/8').set('x-test-role', 'Designer').send({ name: 'A4', pricing_basis: 'per_piece' });
    expect(submit.status).toBe(202);
    const [[pending]] = await mockPool.query('SELECT * FROM sarga_product_update_requests WHERE id=?', [submit.body.request_id]);
    expect(JSON.parse(pending.proposed_data).pricing_basis).toBe('per_piece');
    const [[unchanged]] = await mockPool.query('SELECT pricing_basis FROM sarga_products WHERE id=8');
    expect(unchanged.pricing_basis).toBeNull();
    const approval = await request(app).patch(`/api/products/update-requests/${pending.id}`).set('x-test-role', 'Admin').send({ action: 'approve' });
    expect(approval.status).toBe(200);
    const [[after]] = await mockPool.query('SELECT pricing_basis FROM sarga_products WHERE id=8');
    expect(after.pricing_basis).toBe('per_piece');
    const [[reviewed]] = await mockPool.query('SELECT status FROM sarga_product_update_requests WHERE id=?', [pending.id]);
    expect(reviewed.status).toBe('approved');
  });
  test('rejected designer request keeps existing basis', async () => {
    const submit = await request(app).put('/api/products/8').set('x-test-role', 'Designer').send({ name: 'A4', pricing_basis: 'batch_total' });
    expect(submit.status).toBe(202);
    const review = await request(app).patch(`/api/products/update-requests/${submit.body.request_id}`).set('x-test-role', 'Admin').send({ action: 'reject' });
    expect(review.status).toBe(200);
    const [[product]] = await mockPool.query('SELECT pricing_basis FROM sarga_products WHERE id=8');
    expect(product.pricing_basis).toBe('per_piece');
  });
  test('only published public fields and GST-inclusive estimates reach the catalog', async () => {
    if (Number(process.env.SARGA_ISOLATED_TEST_PORT) !== 43317) return;
    await mockPool.query('UPDATE sarga_products SET has_double_side_rate=1 WHERE id=8');
    await mockPool.query('INSERT INTO sarga_product_slabs (product_id,min_qty,base_value,double_side_unit_rate) VALUES (8,1,3,5),(8,25,2,4),(8,100,1,2)');
    let listing = await request(app).get('/api/website/products');
    expect(listing.body.products).toHaveLength(0);
    const settings = { published: true, show_estimate: true, allow_double_side: true, public_name: 'A4 photocopy', public_description: 'Print both sides.', gallery_url: '/models?product=8' };
    expect((await request(app).put('/api/website/admin/products/8').set('x-test-role','Designer').send(settings)).status).toBe(200);
    listing = await request(app).get('/api/website/products');
    expect(listing.body.products).toHaveLength(1);
    expect(listing.body.products[0].name).toBe('A4 photocopy');
    expect(listing.body.products[0]).not.toHaveProperty('pricing_basis');
    expect(listing.body.products[0]).not.toHaveProperty('slabs');
    expect((await request(app).get('/api/website/products/8/gallery')).body).toEqual({ visible:true, name:'A4 photocopy' });
    const categorySettings = { public_name:'Website paper', public_description:'Paper services' };
    expect((await request(app).put('/api/website/admin/categories/subcategory/2').set('x-test-role','Designer').send(categorySettings)).status).toBe(200);
    listing = await request(app).get('/api/website/products');
    expect(listing.body.products[0].subcategory).toBe('Website paper');
    const [[softwareCategory]] = await mockPool.query('SELECT name FROM sarga_product_subcategories WHERE id=2');
    expect(softwareCategory.name).toBe('Test');
    const quote = await request(app).get('/api/website/products/8/estimate?quantity=100&side=double');
    expect(quote.status).toBe(200);
    expect(quote.body.total_including_gst).toBe(200);
    expect(quote.body).not.toHaveProperty('slabs');
    if (process.env.SARGA_WEBSITE_PROXY_TEST) {
      const listener = app.listen(0, '127.0.0.1');
      try {
        await new Promise(resolve => listener.once('listening', resolve));
        await promisify(execFile)(process.execPath, [process.env.SARGA_WEBSITE_PROXY_TEST], { env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, SARGA_TEST_HTTP_PORT: String(listener.address().port) }, timeout: 10000 });
      } finally { await new Promise(resolve => listener.close(resolve)); }
    }
    expect((await request(app).get('/api/website/products/8/estimate?quantity=101&side=double')).status).toBe(422);
    expect((await request(app).put('/api/website/admin/products/8').set('x-test-role','Designer').send({ ...settings, gallery_url: 'https://example.com' })).status).toBe(400);
    await mockPool.query('UPDATE sarga_products SET is_active=0 WHERE id=8');
    expect((await request(app).get('/api/website/products')).body.products).toHaveLength(0);
    expect((await request(app).get('/api/website/products/8/estimate?quantity=100&side=single')).status).toBe(404);
    expect((await request(app).get('/api/website/products/8/gallery')).status).toBe(404);
  });
  test('normal and range products follow current saved rates, with no added GST', async () => {
    if (Number(process.env.SARGA_ISOLATED_TEST_PORT) !== 43317) return;
    await mockPool.query("INSERT INTO sarga_products (id,subcategory_id,name,calculation_type) VALUES (9,2,'Stamp','Normal'),(10,2,'Sticker','Range')");
    await mockPool.query('INSERT INTO sarga_product_slabs (product_id,min_qty,max_qty,unit_rate) VALUES (9,0,NULL,400),(10,0,1,60),(10,2,5,35),(10,6,10,34)');
    const settings = { published:true,show_estimate:true,allow_double_side:false,public_name:'Public item',public_description:'',gallery_url:'' };
    for (const id of [9,10]) expect((await request(app).put(`/api/website/admin/products/${id}`).set('x-test-role','Admin').send(settings)).status).toBe(200);
    expect((await request(app).get('/api/website/products/9/estimate?quantity=3')).body.total_including_gst).toBe(1200);
    expect((await request(app).get('/api/website/products/10/estimate?quantity=5')).body.total_including_gst).toBe(175);
    expect((await request(app).get('/api/website/products/10/estimate?quantity=6')).body.total_including_gst).toBe(204);
    expect((await request(app).get('/api/website/products/10/estimate?quantity=6&side=double')).status).toBe(422);
    await mockPool.query('UPDATE sarga_product_slabs SET unit_rate=30 WHERE product_id=10 AND min_qty=6');
    expect((await request(app).get('/api/website/products/10/estimate?quantity=6')).body.total_including_gst).toBe(180);
    await mockPool.query("INSERT INTO sarga_product_extras_template (product_id,purpose,amount) VALUES (10,'Finishing',50)");
    expect((await request(app).get('/api/website/products/10/estimate?quantity=6')).status).toBe(422);
    expect((await request(app).put('/api/website/admin/products/10').set('x-test-role','Admin').send(settings)).status).toBe(400);
  });
});
