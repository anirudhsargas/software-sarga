/**
 * Daily Book amounts must match the money received on each invoice.
 * Billing writes machine entries as "Credit, 0" before the payment is saved, so the
 * Laser/Other books must take amounts from the payment, never from those entries.
 */
const mockDb = { handlers: [] };
jest.mock('../database', () => ({
  pool: {
    query: jest.fn(async (sql) => {
      const s = String(sql).replace(/\s+/g, ' ');
      const hit = mockDb.handlers.find(([part]) => s.includes(part));
      return [hit ? hit[1] : []];
    }),
  },
}));
jest.mock('../middleware/auth', () => ({
  authenticate: (req, _res, next) => { req.user = { id: 1, role: 'Admin', branch_id: 1 }; next(); },
  authorizeRoles: () => (_req, _res, next) => next(),
}));
jest.mock('../helpers', () => ({ auditLog: jest.fn() }));
jest.mock('../services/cacheService', () => ({ invalidateReportsCache: jest.fn().mockResolvedValue() }));
jest.mock('../middleware/cache', () => ({ routeCache: () => (_q, _s, n) => n() }));

// The shared setup file already loaded the app; reload so the mocks above take effect.
jest.resetModules();
const express = require('express');
const request = require('supertest');

const app = express();
app.use('/r', require('../routes/dailyReportUnified'));

const payment = (o) => ({
  id: 10, customer_name: 'Walk-in Customer', total_amount: 1000, advance_paid: 1000, payment_method: 'Cash',
  cash_amount: 0, upi_amount: 0, order_lines: '[]', payment_target_book: 'Laser', is_internal: 0, ...o,
});
const job = (o) => ({ id: 5, payment_id: 10, job_name: 'A4', quantity: 4, total_amount: 1000, advance_paid: 1000, book_type: 'Laser', ...o });
const machineEntry = (o) => ({
  id: 1, job_id: 5, payment_id: 10, machine_id: 3, machine_name: 'Konica Minolta', customer_name: 'Walk-in',
  work_details: 'A4', copies: 4, payment_type: 'Credit', cash_amount: 0, upi_amount: 0, total_amount: 1000,
  remarks: 'Auto-synced from Job #J1', ...o,
});

const load = async (book, { payments = [], jobs = [], entries = [], owners = [] }) => {
  mockDb.handlers = [
    ['FROM sarga_machines m', [{ id: 3, machine_name: 'Konica Minolta', branch_id: 1 }]],
    ['SELECT drm.id as report_id', [{ report_id: 7, machine_id: 3 }]],
    ['SELECT mwe.*', entries],
    ['FROM sarga_customer_payments WHERE id IN', owners],
    ['FROM sarga_customer_payments cp', payments],
    ['WHERE j.payment_id IN', jobs],
  ];
  const res = await request(app).get(`/r/${book}-live?date=2026-12-30&branch_id=1`);
  expect(res.status).toBe(200);
  return res.body;
};

describe.each([['laser', 'Laser'], ['other', 'Other']])('%s book with a machine entry', (route, book) => {
  test('paid walk-in bill shows its cash, machine and copies once', async () => {
    const body = await load(route, {
      payments: [payment({ cash_amount: 1000, payment_target_book: book })],
      jobs: [job({ book_type: book })], entries: [machineEntry()],
    });
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0]).toMatchObject({
      payment_method: 'Cash', cash_amount: 1000, total: 1000, balance_due: 0, machine_name: 'Konica Minolta', copies: 4,
    });
    expect(body.summary).toMatchObject({ total_cash_in: 1000, total_upi_in: 0, total_copies: 4, cash_closing: 1000 });
  });

  test('bill paid into another book is listed here without money', async () => {
    const body = await load(route, {
      entries: [machineEntry()], owners: [{ id: 10, payment_method: 'UPI', payment_target_book: 'Offset' }],
    });
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0]).toMatchObject({ total: 0, transferred_to: 'Offset' });
    expect(body.summary).toMatchObject({ total_cash_in: 0, total_copies: 4 });
  });
});

test('manual machine entries still count', async () => {
  const body = await load('laser', {
    entries: [machineEntry({ job_id: null, payment_id: null, remarks: null, payment_type: 'Cash', cash_amount: 50, total_amount: 50 })],
  });
  expect(body.summary).toMatchObject({ total_cash_in: 50, total_copies: 4 });
});

describe('offset book amounts equal the money received', () => {
  const offset = (p, jobs) => load('offset', {
    payments: [payment({ payment_target_book: 'Offset', ...p })], jobs: jobs.map((j) => job({ book_type: 'Offset', ...j })),
  });

  test('discounted bill paid by cash and UPI', async () => {
    const { summary } = await offset({ total_amount: 800, advance_paid: 800, payment_method: 'Both', cash_amount: 400, upi_amount: 400 }, [{}]);
    expect(summary).toMatchObject({ total_cash_in: 400, total_upi_in: 400 });
  });

  test('later payments do not change the first day, and the balance is shown', async () => {
    const { summary, entries } = await offset({ advance_paid: 400, cash_amount: 400 }, [{ advance_paid: 1000 }]);
    expect(summary.total_cash_in).toBe(400);
    expect(entries[0]).toMatchObject({ bill_total: 1000, balance_due: 600 });
  });

  test('rounding across items adds up exactly', async () => {
    const { entries } = await offset({ total_amount: 100, advance_paid: 100 }, [{ id: 1, total_amount: 1 }, { id: 2, total_amount: 1 }, { id: 3, total_amount: 1 }]);
    expect(Math.round(entries.reduce((s, e) => s + e.cash_amount * 100, 0))).toBe(10000);
  });

  test('internal bills never show a balance due', async () => {
    const { entries } = await offset({ advance_paid: 0, is_internal: 1, payment_method: 'Internal' }, [{}]);
    expect(entries[0].balance_due).toBe(0);
  });
});
