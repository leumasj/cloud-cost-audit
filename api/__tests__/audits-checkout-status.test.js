'use strict';

let mockRetrieve;

function makeRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    setHeader() {},
  };
}

function loadHandler() {
  jest.resetModules();
  jest.doMock('@supabase/supabase-js', () => ({
    createClient: () => ({}),
  }));
  jest.doMock('../lib/_ratelimit', () => ({
    checkRateLimit: jest.fn().mockResolvedValue({ limited: false }),
  }));
  jest.doMock('stripe', () => jest.fn(() => ({
    checkout: { sessions: { retrieve: mockRetrieve } },
  })));
  return require('../audits');
}

beforeEach(() => {
  mockRetrieve = jest.fn();
  process.env.STRIPE_SECRET_KEY = 'sk_test_fake';
});

afterEach(() => {
  delete process.env.STRIPE_SECRET_KEY;
  jest.restoreAllMocks();
});

test('returns actual Stripe amount and payment status without exposing customer details', async () => {
  mockRetrieve.mockResolvedValue({
    id: 'cs_test_abc123',
    payment_status: 'paid',
    amount_total: 7900,
    currency: 'usd',
    metadata: { type: 'blueprint', email: 'buyer@example.com' },
  });
  const handler = loadHandler();
  const req = { method: 'GET', query: { action: 'checkout-status', session_id: 'cs_test_abc123' }, headers: {} };
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual({
    paid: true,
    amountTotal: 7900,
    currency: 'usd',
    productType: 'blueprint',
    transactionId: 'cs_test_abc123',
  });
  expect(JSON.stringify(res.body)).not.toContain('buyer@example.com');
});

test('does not confirm an unpaid checkout session', async () => {
  mockRetrieve.mockResolvedValue({
    id: 'cs_test_abc123',
    payment_status: 'unpaid',
    amount_total: 7900,
    currency: 'usd',
    metadata: { type: 'blueprint' },
  });
  const handler = loadHandler();
  const req = { method: 'GET', query: { action: 'checkout-status', session_id: 'cs_test_abc123' }, headers: {} };
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(200);
  expect(res.body.paid).toBe(false);
});

test('rejects malformed Stripe session IDs before retrieving them', async () => {
  const handler = loadHandler();
  const req = { method: 'GET', query: { action: 'checkout-status', session_id: 'not-a-session' }, headers: {} };
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(400);
  expect(mockRetrieve).not.toHaveBeenCalled();
});
