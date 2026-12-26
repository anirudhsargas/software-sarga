const { describe, it: test } = require('node:test');
const assert = require('node:assert/strict');
const { estimateProduct } = require('./websiteEstimate');

describe('isolated website estimates', () => {
  const price = input => estimateProduct(input)?.total_including_gst;
  test('normal rates are per piece and already include GST', () => {
    assert.equal(price({ type: 'Normal', quantity: 3, slabs: [{ min_qty: 0, unit_rate: 400 }] }), 1200);
  });
  test('photocopy slab uses selected per-piece basis and double-sided rate', () => {
    const slabs = [{ min_qty: 1, base_value: 3, double_side_unit_rate: 5 }, { min_qty: 25, base_value: 2, double_side_unit_rate: 4 }, { min_qty: 100, base_value: 1, double_side_unit_rate: 2 }];
    assert.equal(price({ type: 'Slab', basis: 'per_piece', quantity: 100, slabs, side: 'double' }), 200);
    assert.equal(price({ type: 'Slab', basis: 'per_piece', quantity: 50, slabs, side: 'double' }), 200);
  });
  test('wedding batch slabs interpolate the total without adding GST', () => {
    const slabs = [{ min_qty: 700, base_value: 3100 }, { min_qty: 800, base_value: 3300 }];
    assert.equal(price({ type: 'Slab', basis: 'batch_total', quantity: 700, slabs }), 3100);
    assert.equal(price({ type: 'Slab', basis: 'batch_total', quantity: 750, slabs }), 3200);
    assert.equal(price({ type: 'Slab', basis: 'batch_total', quantity: 800, slabs }), 3300);
  });
  test('batch double-sided values are batch totals, not per-piece rates', () => {
    const slabs = [{ min_qty: 500, base_value: 2500, double_side_unit_rate: 3000 }, { min_qty: 1000, base_value: 3500, double_side_unit_rate: 4500 }];
    assert.equal(price({ type: 'Slab', basis: 'batch_total', quantity: 500, slabs, side: 'double' }), 3000);
    assert.equal(estimateProduct({ type: 'Slab', basis: 'batch_total', quantity: 750, slabs, side: 'double' }), null);
  });
  test('range selects a rate at boundaries', () => {
    const slabs = [{ min_qty: 0, max_qty: 1, unit_rate: 60 }, { min_qty: 2, max_qty: 5, unit_rate: 35 }, { min_qty: 6, max_qty: 10, unit_rate: 34 }];
    assert.deepEqual([1, 2, 5, 6].map(quantity => price({ type: 'Range', quantity, slabs })), [60, 70, 175, 204]);
    assert.equal(estimateProduct({ type: 'Range', quantity: 11, slabs }), null);
  });
  test('matches the software calculator for verified inclusive-price examples', async () => {
    const { calculateProductPrice } = await import('../../client/src/utils/pricing.js');
    const examples = [
      { product: { calculation_type: 'Normal', slabs: [{ min_qty: 0, unit_rate: 400 }] }, quantity: 3 },
      { product: { calculation_type: 'Slab', pricing_basis: 'per_piece', slabs: [{ min_qty: 1, base_value: 3, double_side_unit_rate: 5 }, { min_qty: 25, base_value: 2, double_side_unit_rate: 4 }, { min_qty: 100, base_value: 1, double_side_unit_rate: 2 }] }, quantity: 100, isDoubleSide: true },
      { product: { calculation_type: 'Slab', pricing_basis: 'batch_total', slabs: [{ min_qty: 700, base_value: 3100 }, { min_qty: 800, base_value: 3300 }] }, quantity: 750 },
      { product: { calculation_type: 'Range', slabs: [{ min_qty: 0, max_qty: 1, unit_rate: 60 }, { min_qty: 2, max_qty: 5, unit_rate: 35 }, { min_qty: 6, max_qty: 10, unit_rate: 34 }] }, quantity: 6 },
    ];
    for (const example of examples) {
      const expected = calculateProductPrice(example).total_amount;
      const actual = estimateProduct({ type: example.product.calculation_type, basis: example.product.pricing_basis, slabs: example.product.slabs, quantity: example.quantity, side: example.isDoubleSide ? 'double' : 'single' });
      assert.equal(actual.total_including_gst, expected);
    }
  });
  test('rejects ambiguous, invalid, missing and out-of-range prices', () => {
    const slabs = [{ min_qty: 100, base_value: 500, double_side_unit_rate: 7 }];
    assert.equal(estimateProduct({ type: 'Slab', quantity: 100, slabs, side: 'double' }), null);
    assert.equal(estimateProduct({ type: 'Slab', basis: 'batch_total', quantity: 101, slabs }), null);
    assert.equal(estimateProduct({ type: 'Slab', basis: 'per_piece', quantity: 0, slabs }), null);
    assert.equal(estimateProduct({ type: 'Slab', basis: 'per_piece', quantity: 100, slabs, side: 'double', rate: 'offset' }), null);
    assert.equal(estimateProduct({ type: 'Range', quantity: 3, slabs: [{ min_qty: 1, max_qty: 5, unit_rate: 10 }, { min_qty: 3, max_qty: 8, unit_rate: 5 }] }), null);
  });
});
