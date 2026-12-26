const express = require('express');
const rateLimit = require('express-rate-limit');
const { pool } = require('../database');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { estimateProduct } = require('../services/websiteEstimate');

const router = express.Router();
const publicRate = rateLimit({ windowMs: 60000, limit: 120, standardHeaders: true, legacyHeaders: false });
const protect = [authenticateToken, authorizeRoles('Admin', 'Accountant', 'Designer')];
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const idFrom = req => /^\d{1,10}$/.test(req.params.id) && Number(req.params.id) > 0 ? Number(req.params.id) : null;
const activeJoin = `FROM sarga_products p
  JOIN sarga_product_subcategories s ON s.id=p.subcategory_id
  JOIN sarga_product_categories c ON c.id=s.category_id
  JOIN sarga_website_publication w ON w.product_id=p.id
  WHERE p.id=? AND p.is_active=1 AND p.is_deleted=0 AND s.is_active=1 AND c.is_active=1 AND w.published=1`;

// Used by the website to verify an existing software session for gallery work.
router.get('/website/session', ...protect, (_req, res) => {
  res.set('Cache-Control', 'no-store'); return res.json({ ok: true });
});

router.get('/website/admin/categories/:kind/:id', ...protect, wrap(async (req, res) => {
  const id = idFrom(req), kind = req.params.kind;
  if (!id || !['category','subcategory'].includes(kind)) return res.sendStatus(400);
  const table = kind === 'category' ? 'sarga_product_categories' : 'sarga_product_subcategories';
  const [[item]] = await pool.query(`SELECT id,name FROM ${table} WHERE id=?`, [id]);
  if (!item) return res.sendStatus(404);
  const [[settings]] = await pool.query('SELECT public_name,public_description FROM sarga_website_category_labels WHERE entity_type=? AND entity_id=?', [kind,id]);
  res.set('Cache-Control','no-store'); return res.json(settings || { public_name: '', public_description: '' });
}));

router.put('/website/admin/categories/:kind/:id', ...protect, wrap(async (req, res) => {
  const id = idFrom(req), kind = req.params.kind;
  const { public_name: name, public_description: description } = req.body || {};
  if (!id || !['category','subcategory'].includes(kind) || typeof name !== 'string' || name.trim().length > 150 || typeof description !== 'string' || description.trim().length > 2000) return res.sendStatus(400);
  const table = kind === 'category' ? 'sarga_product_categories' : 'sarga_product_subcategories';
  const [[item]] = await pool.query(`SELECT id FROM ${table} WHERE id=?`, [id]); if (!item) return res.sendStatus(404);
  await pool.query(`INSERT INTO sarga_website_category_labels (entity_type,entity_id,public_name,public_description) VALUES (?,?,?,?)
    ON DUPLICATE KEY UPDATE public_name=VALUES(public_name),public_description=VALUES(public_description)`, [kind,id,name.trim(),description.trim()]);
  res.set('Cache-Control','no-store'); return res.json({ ok:true });
}));

router.get('/website/admin/products/:id', ...protect, wrap(async (req, res) => {
  const id = idFrom(req); if (!id) return res.sendStatus(400);
  const [[product]] = await pool.query('SELECT id FROM sarga_products WHERE id=? AND is_deleted=0', [id]);
  if (!product) return res.sendStatus(404);
  const [[settings]] = await pool.query('SELECT published,show_estimate,allow_double_side,public_name,public_description,gallery_url FROM sarga_website_publication WHERE product_id=?', [id]);
  res.set('Cache-Control', 'no-store');
  return res.json(settings || { published: 0, show_estimate: 0, allow_double_side: 0, public_name: '', public_description: '', gallery_url: '' });
}));

router.put('/website/admin/products/:id', ...protect, wrap(async (req, res) => {
  const id = idFrom(req); if (!id) return res.sendStatus(400);
  const { published, show_estimate: estimate, allow_double_side: double, public_name: name, public_description: description, gallery_url: gallery } = req.body || {};
  const galleryOk = gallery === '' || /^\/wedding-cards\?category=[a-z0-9-]{1,80}$/.test(gallery || '') || gallery === '/models?product='+id;
  if (![published, estimate, double].every(v => typeof v === 'boolean') || typeof name !== 'string' || typeof description !== 'string' || typeof gallery !== 'string' || !galleryOk || name.trim().length > 150 || description.trim().length > 2000 || (published && !name.trim())) return res.status(400).json({ message: 'Enter a public name and valid website settings.' });
  const [[product]] = await pool.query('SELECT id,calculation_type,pricing_basis,has_paper_rate,has_double_side_rate FROM sarga_products WHERE id=? AND is_deleted=0', [id]);
  if (!product) return res.sendStatus(404);
  if (estimate && product.calculation_type === 'Slab' && !['per_piece', 'batch_total'].includes(product.pricing_basis)) return res.status(400).json({ message: 'Choose the slab price basis before enabling estimates.' });
  if (estimate && product.has_paper_rate) return res.status(400).json({ message: 'Products with paper-rate add-ons need a manual quote.' });
  if (estimate) {
    const [[extra]] = await pool.query('SELECT id FROM sarga_product_extras_template WHERE product_id=? LIMIT 1', [id]);
    if (extra) return res.status(400).json({ message: 'Products with extra charges need a manual quote.' });
  }
  if (double && !product.has_double_side_rate) return res.status(400).json({ message: 'Double-sided pricing is not configured for this product.' });
  await pool.query(`INSERT INTO sarga_website_publication (product_id,published,show_estimate,allow_double_side,public_name,public_description,gallery_url)
    VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE published=VALUES(published),show_estimate=VALUES(show_estimate),allow_double_side=VALUES(allow_double_side),public_name=VALUES(public_name),public_description=VALUES(public_description),gallery_url=VALUES(gallery_url)`, [id, Number(published), Number(estimate), Number(double), name.trim(), description.trim(), gallery]);
  res.set('Cache-Control', 'no-store'); return res.json({ ok: true });
}));

router.get('/website/products', publicRate, wrap(async (_req, res) => {
  const [products] = await pool.query(`SELECT p.id,w.public_name AS name,w.public_description AS description,
    w.show_estimate,w.allow_double_side,w.gallery_url,
    COALESCE(NULLIF(wc.public_name,''),c.name) AS category,
    COALESCE(NULLIF(ws.public_name,''),s.name) AS subcategory,
    COALESCE(wc.public_description,'') AS category_description,
    COALESCE(ws.public_description,'') AS subcategory_description
    FROM sarga_website_publication w JOIN sarga_products p ON p.id=w.product_id
    JOIN sarga_product_subcategories s ON s.id=p.subcategory_id JOIN sarga_product_categories c ON c.id=s.category_id
    LEFT JOIN sarga_website_category_labels wc ON wc.entity_type='category' AND wc.entity_id=c.id
    LEFT JOIN sarga_website_category_labels ws ON ws.entity_type='subcategory' AND ws.entity_id=s.id
    WHERE w.published=1 AND p.is_active=1 AND p.is_deleted=0 AND s.is_active=1 AND c.is_active=1
    ORDER BY c.position,s.position,p.position,p.id LIMIT 500`);
  res.set('Cache-Control', 'no-store'); return res.json({ products });
}));

router.get('/website/products/:id/gallery', publicRate, wrap(async (req, res) => {
  const id = idFrom(req); if (!id) return res.sendStatus(400);
  const [[product]] = await pool.query(`SELECT w.gallery_url,w.public_name ${activeJoin}`, [id]);
  res.set('Cache-Control','no-store');
  if (!product || product.gallery_url !== '/models?product='+id) return res.sendStatus(404);
  return res.json({ visible:true, name:product.public_name });
}));

router.get('/website/products/:id/estimate', publicRate, wrap(async (req, res) => {
  const id = idFrom(req), quantityText = String(req.query.quantity || ''), side = String(req.query.side || 'single');
  if (!id || !/^[1-9]\d{0,5}$/.test(quantityText) || !['single','double'].includes(side)) return res.status(400).json({ message: 'Invalid estimate request.' });
  const [[product]] = await pool.query(`SELECT p.calculation_type,p.pricing_basis,p.has_paper_rate,w.show_estimate,w.allow_double_side ${activeJoin}`, [id]);
  if (!product) return res.sendStatus(404);
  if (!product.show_estimate || product.has_paper_rate || (side === 'double' && !product.allow_double_side)) return res.status(422).json({ message: 'Contact Sarga for a quote.' });
  const [[extra]] = await pool.query('SELECT id FROM sarga_product_extras_template WHERE product_id=? LIMIT 1', [id]);
  if (extra) return res.status(422).json({ message: 'Contact Sarga for a quote.' });
  const [slabs] = await pool.query('SELECT min_qty,max_qty,unit_rate,base_value,double_side_unit_rate FROM sarga_product_slabs WHERE product_id=? ORDER BY min_qty', [id]);
  const estimate = estimateProduct({ type: product.calculation_type, basis: product.pricing_basis, quantity: Number(quantityText), slabs, side });
  res.set('Cache-Control', 'no-store');
  if (!estimate) return res.status(422).json({ message: 'Contact Sarga for a quote.' });
  return res.json({ ...estimate, quantity: Number(quantityText), side });
}));

module.exports = router;
