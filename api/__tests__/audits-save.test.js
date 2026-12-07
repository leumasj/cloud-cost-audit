'use strict';

const { calculateSavedAuditScore } = require('../lib/_scoring');

let mockAuditUpsert;
let mockSubscriberUpdate;
let mockSubscriberUpdateEmailEq;
let mockSubscriberUpdateEq;
let mockSubscriberUpsert;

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
    createClient: () => ({
      from(table) {
        if (table === 'audits') return { upsert: mockAuditUpsert };
        return {
          update: mockSubscriberUpdate,
          upsert: mockSubscriberUpsert,
        };
      },
    }),
  }));
  jest.doMock('../lib/_ratelimit', () => ({
    checkRateLimit: jest.fn().mockResolvedValue({
      limited: false,
      limit: 10,
      remaining: 9,
      resetAt: Date.now() + 60000,
    }),
  }));
  return require('../audits');
}

beforeEach(() => {
  mockAuditUpsert = jest.fn().mockResolvedValue({ error: null });
  mockSubscriberUpdateEq = jest.fn().mockResolvedValue({ error: null });
  mockSubscriberUpdateEmailEq = jest.fn(() => ({ eq: mockSubscriberUpdateEq }));
  mockSubscriberUpdate = jest.fn(() => ({ eq: mockSubscriberUpdateEmailEq }));
  mockSubscriberUpsert = jest.fn().mockResolvedValue({ error: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('recalculates the saved score without enrolling report recipients in the newsletter', async () => {
  const handler = loadHandler();
  const req = {
    method: 'POST',
    query: {},
    headers: {},
    body: {
      action: 'save',
      sessionId: 'ka_1737782400123_c9f3a1e0-2b6d-4e7a-9c3f-1a2b3c4d5e6f',
      email: 'buyer@example.com',
      provider: 'AI APIs',
      monthlyBill: 1000,
      companyName: 'Example',
      flaggedIds: ['ai_model_routing'],
      wasteScore: 99,
      savingsMin: 100,
      savingsMax: 200,
      auditType: 'ai',
    },
  };
  const res = makeRes();
  const expectedScores = calculateSavedAuditScore({
    flaggedIds: ['ai_model_routing'],
    monthlyBill: 1000,
    auditType: 'ai',
  });

  await handler(req, res);

  expect(res.statusCode).toBe(200);
  expect(res.body.scores.wasteScore).toBe(expectedScores.wasteScore);
  expect(res.body.scores.wasteScore).not.toBe(99);
  expect(mockAuditUpsert.mock.calls[0][0]).toMatchObject({
    waste_score: expectedScores.wasteScore,
    audit_type: 'ai',
    savings_min: expectedScores.savingsMin,
    savings_max: expectedScores.savingsMax,
  });
  expect(mockSubscriberUpdate).not.toHaveBeenCalled();
  expect(mockSubscriberUpsert).not.toHaveBeenCalled();
});

test('only an explicit newsletter action writes a subscriber record', async () => {
  const handler = loadHandler();
  const req = {
    method: 'POST',
    query: {},
    headers: {},
    body: { action: 'newsletter', email: 'Subscriber@Example.com' },
  };
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(200);
  expect(mockSubscriberUpsert).toHaveBeenCalledWith(expect.objectContaining({
    email: 'subscriber@example.com',
    source: 'newsletter',
    consented_at: expect.any(String),
    unsubscribed: false,
    unsubscribed_at: null,
  }), expect.objectContaining({ onConflict: 'email' }));
  expect(mockSubscriberUpsert.mock.calls[0][0]).not.toHaveProperty('re_audit_due');
});

test('uses the 16-check denominator for saved security audits', () => {
  const scores = calculateSavedAuditScore({
    flaggedIds: Array(8).fill('security_issue'),
    monthlyBill: 0,
    auditType: 'security',
  });

  expect(scores.wasteScore).toBe(85);
});
