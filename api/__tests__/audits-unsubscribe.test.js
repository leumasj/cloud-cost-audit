'use strict';

const { EventEmitter } = require('events');

let mockEq;
let mockSend;

function makeReq(method, query = {}, body = '') {
  const req = new EventEmitter();
  req.method = method;
  req.query = query;
  req.headers = {};
  if (method === 'POST') {
    setImmediate(() => {
      req.emit('data', Buffer.from(body));
      req.emit('end');
    });
  }
  return req;
}

function makeRes() {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
    setHeader() {},
  };
  return res;
}

function loadHandler() {
  jest.resetModules();
  jest.doMock('@supabase/supabase-js', () => ({
    createClient: () => ({
      from: () => ({
        update: () => ({
          eq: mockEq,
        }),
      }),
    }),
  }));
  jest.doMock('../lib/_ratelimit', () => ({
    checkRateLimit: jest.fn().mockResolvedValue({ limited: false }),
  }));
  jest.doMock('resend', () => ({
    Resend: jest.fn().mockImplementation(() => ({
      emails: { send: mockSend },
    })),
  }));
  return require('../audits');
}

beforeEach(() => {
  mockEq = jest.fn().mockResolvedValue({ error: null });
  mockSend = jest.fn().mockResolvedValue({ error: null });
  process.env.RESEND_API_KEY = 're_test';
  delete process.env.UNSUBSCRIBE_SECRET;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

afterEach(() => {
  delete process.env.RESEND_API_KEY;
  jest.restoreAllMocks();
});

test('self-serve unsubscribe returns an error instead of false success when Supabase reports a failure', async () => {
  process.env.UNSUBSCRIBE_SECRET = 'test-unsubscribe-secret';
  mockEq.mockResolvedValue({ error: { message: 'database unavailable' } });
  const handler = loadHandler();
  const { generateUnsubscribeToken } = require('../lib/_unsubscribe');
  const token = generateUnsubscribeToken('person@example.com');
  const req = makeReq('POST', { action: 'unsubscribe' }, `email=person%40example.com&token=${token}`);
  const res = makeRes();
  const logError = jest.spyOn(console, 'error').mockImplementation(() => {});

  await handler(req, res);

  expect(res.statusCode).toBe(500);
  expect(res.body).toContain('Something went wrong');
  expect(res.body).not.toContain("You're unsubscribed");
  expect(logError).toHaveBeenCalledWith('unsubscribe error:', 'database unavailable');
});

test('confirmed unsubscribe returns an error when the database update rejects', async () => {
  process.env.UNSUBSCRIBE_SECRET = 'test-unsubscribe-secret';
  mockEq.mockRejectedValue(new Error('connection lost'));
  const handler = loadHandler();
  const { generateUnsubscribeToken } = require('../lib/_unsubscribe');
  const token = generateUnsubscribeToken('person@example.com');
  const req = makeReq('POST', { action: 'unsubscribe' }, `email=person%40example.com&token=${token}`);
  const res = makeRes();
  const logError = jest.spyOn(console, 'error').mockImplementation(() => {});

  await handler(req, res);

  expect(res.statusCode).toBe(500);
  expect(res.body).toContain('Something went wrong');
  expect(res.body).not.toContain("You're unsubscribed");
  expect(logError).toHaveBeenCalledWith('unsubscribe error:', 'connection lost');
});

test('a signed email link shows a confirm step and does not unsubscribe on GET', async () => {
  process.env.UNSUBSCRIBE_SECRET = 'test-unsubscribe-secret';
  const handler = loadHandler();
  const { generateUnsubscribeToken } = require('../lib/_unsubscribe');
  const token = generateUnsubscribeToken('person@example.com');
  const req = makeReq('GET', { action: 'unsubscribe', email: 'person@example.com', token });
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(200);
  expect(res.body).toContain('Confirm Unsubscribe');
  expect(res.body).toContain(`name="token" value="${token}"`);
  expect(mockEq).not.toHaveBeenCalled();
});

test('self-serve unsubscribe confirms only after the database update succeeds', async () => {
  process.env.UNSUBSCRIBE_SECRET = 'test-unsubscribe-secret';
  const handler = loadHandler();
  const { generateUnsubscribeToken } = require('../lib/_unsubscribe');
  const token = generateUnsubscribeToken('person@example.com');
  const req = makeReq('POST', { action: 'unsubscribe' }, `email=person%40example.com&token=${token}`);
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(200);
  expect(res.body).toContain("You're unsubscribed");
  expect(mockEq).toHaveBeenCalledWith('email', 'person@example.com');
});

test('email-only requests send a signed confirmation link without changing subscription state', async () => {
  process.env.UNSUBSCRIBE_SECRET = 'test-unsubscribe-secret';
  const handler = loadHandler();
  const req = makeReq('POST', { action: 'unsubscribe' }, 'email=person%40example.com');
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(200);
  expect(res.body).toContain('Your subscription will remain active until you confirm');
  expect(mockEq).not.toHaveBeenCalled();
  expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({
    to: ['person@example.com'],
    subject: 'Confirm your KloudAudit unsubscribe request',
    text: expect.stringContaining('token='),
  }));
});

test('unverified unsubscribe links render a confirmation form without changing subscription state', async () => {
  process.env.UNSUBSCRIBE_SECRET = 'test-unsubscribe-secret';
  const handler = loadHandler();
  const req = makeReq('GET', { action: 'unsubscribe', email: 'person@example.com', token: 'invalid' });
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(200);
  expect(res.body).toContain('Send confirmation link');
  expect(mockEq).not.toHaveBeenCalled();
});

test('missing signing secret fails closed instead of accepting an unsigned unsubscribe', async () => {
  const handler = loadHandler();
  const req = makeReq('GET', { action: 'unsubscribe', email: 'person@example.com' });
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(200);
  expect(res.body).toContain('Confirm unsubscribe');
  expect(mockEq).not.toHaveBeenCalled();
  expect(mockSend).not.toHaveBeenCalled();
});

test('confirmation requests fail explicitly when no signing secret is configured', async () => {
  const handler = loadHandler();
  const req = makeReq('POST', { action: 'unsubscribe' }, 'email=person%40example.com');
  const res = makeRes();

  await handler(req, res);

  expect(res.statusCode).toBe(503);
  expect(res.body).toContain('temporarily unavailable');
  expect(mockEq).not.toHaveBeenCalled();
});
