/**
 * Isolated website estimate calculator. Amounts supplied here include GST.
 * The caller must load trusted, staff-approved product data on the server.
 * This module is not connected to a route or the public website.
 */
function estimateProduct({ type, basis, quantity, slabs, side = 'single', rate = 'retail' }) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || !Array.isArray(slabs) || !slabs.length) return null;
  if (!['single', 'double'].includes(side) || !['retail', 'offset'].includes(rate)) return null;
  if (side === 'double' && rate === 'offset') return null;
  if (!['Normal', 'Slab', 'Range'].includes(type)) return null;
  if (type === 'Slab' && !['per_piece', 'batch_total'].includes(basis)) return null;
  const rows = slabs.map(s => ({ ...s, min: Number(s.min_qty), max: s.max_qty == null || s.max_qty === '' ? Infinity : Number(s.max_qty) })).sort((a, b) => a.min - b.min);
  if (rows.some(r => !Number.isSafeInteger(r.min) || r.min < 0 || (r.max !== Infinity && (!Number.isSafeInteger(r.max) || r.max < r.min)))) return null;
  if (rows.some((r, i) => i > 0 && (r.min === rows[i - 1].min || (type === 'Range' && r.min <= rows[i - 1].max)))) return null;
  const amount = (row, field) => {
    const value = row[field];
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const field = side === 'double' ? 'double_side_unit_rate' : rate === 'offset' ? 'offset_unit_rate' : type === 'Slab' ? 'base_value' : 'unit_rate';
  let total;
  if (type === 'Normal') {
    if (rows.length !== 1) return null;
    const value = amount(rows[0], field);
    if (value == null) return null;
    total = value * quantity;
  } else if (type === 'Range') {
    const row = rows.find(r => quantity >= r.min && quantity <= r.max);
    if (!row) return null;
    const value = amount(row, field);
    if (value == null) return null;
    total = value * quantity;
  } else if (basis === 'per_piece') {
    if (quantity < rows[0].min || quantity > rows[rows.length - 1].min) return null;
    const row = [...rows].reverse().find(r => quantity >= r.min);
    const value = amount(row, field);
    if (value == null) return null;
    total = value * quantity;
  } else {
    if (quantity < rows[0].min || quantity > rows[rows.length - 1].min) return null;
    const exact = rows.find(r => r.min === quantity);
    if (exact) total = amount(exact, field);
    else {
      // The existing software uses different rules for alternate-side and
      // offset prices between breakpoints. Do not guess a customer price.
      if (side !== 'single' || rate !== 'retail') return null;
      const index = rows.findIndex(r => r.min > quantity);
      const lo = rows[index - 1], hi = rows[index];
      const a = amount(lo, field), b = amount(hi, field);
      if (a == null || b == null) return null;
      total = a + (quantity - lo.min) / (hi.min - lo.min) * (b - a);
    }
  }
  if (total == null || !Number.isFinite(total) || total <= 0) return null;
  return { currency: 'INR', total_including_gst: Math.round((total + Number.EPSILON) * 100) / 100 };
}

module.exports = { estimateProduct };
