'use strict';

const { createMocks } = require('node-mocks-http');

let mockEmailSend;
let mockCreateServiceRoleClient;

function loadHandler() {
  jest.resetModules();
  mockEmailSend = jest.fn().mockResolvedValue({ data: { id: 'email-test' }, error: null });
  mockCreateServiceRoleClient = jest.fn();

  jest.doMock('resend', () => ({
    Resend: jest.fn(() => ({ emails: { send: mockEmailSend } })),
  }));
  jest.doMock('../lib/_supabase', () => ({
    createServiceRoleClient: mockCreateServiceRoleClient,
  }));
  jest.doMock('../lib/_ratelimit', () => ({
    checkRateLimit: jest.fn().mockResolvedValue({ limited: false }),
  }));

  process.env.RESEND_API_KEY = 'test-key';
  return require('../email');
}

test('sends only the requested report and does not create promotional queue jobs', async () => {
  const handler = loadHandler();
  const { req, res } = createMocks({
    method: 'POST',
    query: { action: 'send-report' },
    headers: {},
    body: {
      email: 'customer@example.com',
      provider: 'AWS',
      monthlyBill: 1000,
      savingsMin: 100,
      savingsMax: 200,
      flaggedCount: 1,
      flaggedIssues: ['Idle compute'],
    },
  });

  await handler(req, res);

  expect(res._getStatusCode()).toBe(200);
  expect(mockEmailSend).toHaveBeenCalledTimes(2);
  expect(mockEmailSend.mock.calls[0][0].to).toEqual(['customer@example.com']);
  expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
});

test('returns an error when the requested report cannot be sent', async () => {
  const handler = loadHandler();
  mockEmailSend.mockResolvedValueOnce({ data: null, error: { message: 'provider rejected request' } });
  const { req, res } = createMocks({
    method: 'POST',
    query: { action: 'send-report' },
    headers: {},
    body: { email: 'customer@example.com', flaggedIssues: [] },
  });

  await handler(req, res);

  expect(res._getStatusCode()).toBe(500);
  expect(JSON.parse(res._getData()).error).toBe('provider rejected request');
});

test('disables the legacy re-audit reminder endpoint', async () => {
  const handler = loadHandler();
  const { req, res } = createMocks({
    method: 'GET',
    query: { action: 'send-reaudit' },
    headers: {},
  });

  await handler(req, res);

  expect(res._getStatusCode()).toBe(410);
  expect(mockEmailSend).not.toHaveBeenCalled();
  expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
});
