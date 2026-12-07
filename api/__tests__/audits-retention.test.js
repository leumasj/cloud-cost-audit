'use strict';

let mockRpc;
let mockCreateServiceRoleClient;
let originalCronSecret;

function makeReq(method = 'GET', authorization) {
  return {
    method,
    query: { action: 'cleanup-retention' },
    headers: authorization ? { authorization } : {},
  };
}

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
  };
}

function loadHandler() {
  jest.resetModules();
  jest.doMock('@supabase/supabase-js', () => ({
    createClient: jest.fn(),
  }));
  jest.doMock('../lib/_supabase', () => ({
    createServiceRoleClient: mockCreateServiceRoleClient,
  }));
  return require('../audits');
}

beforeEach(() => {
  originalCronSecret = process.env.CRON_SECRET;
  mockRpc = jest.fn().mockResolvedValue({ data: 4, error: null });
  mockCreateServiceRoleClient = jest.fn(() => ({ rpc: mockRpc }));
  delete process.env.CRON_SECRET;
});

afterEach(() => {
  if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalCronSecret;
  jest.restoreAllMocks();
});

test('retention cleanup rejects requests when the cron secret is unset', async () => {
  const handler = loadHandler();
  const res = makeRes();

  await handler(makeReq(), res);

  expect(res.statusCode).toBe(401);
  expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
});

test('retention cleanup rejects an incorrect cron secret', async () => {
  process.env.CRON_SECRET = 'expected-secret';
  const handler = loadHandler();
  const res = makeRes();

  await handler(makeReq('GET', 'Bearer wrong-secret'), res);

  expect(res.statusCode).toBe(401);
  expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
});

test('authorized cleanup calls the service-role database function', async () => {
  process.env.CRON_SECRET = 'expected-secret';
  const handler = loadHandler();
  const res = makeRes();

  await handler(makeReq('GET', 'Bearer expected-secret'), res);

  expect(mockCreateServiceRoleClient).toHaveBeenCalledTimes(1);
  expect(mockRpc).toHaveBeenCalledWith('cleanup_expired_audits');
  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual({ deleted: 4, retentionDays: 90 });
});

test('cleanup surfaces a database function failure', async () => {
  process.env.CRON_SECRET = 'expected-secret';
  mockRpc.mockResolvedValue({ data: null, error: { message: 'function missing' } });
  const handler = loadHandler();
  const res = makeRes();
  const logError = jest.spyOn(console, 'error').mockImplementation(() => {});

  await handler(makeReq('GET', 'Bearer expected-secret'), res);

  expect(res.statusCode).toBe(500);
  expect(res.body).toEqual({ error: 'Audit retention cleanup failed' });
  expect(logError).toHaveBeenCalledWith('Audit retention cleanup failed:', 'function missing');
});

test('retention cleanup accepts GET only', async () => {
  process.env.CRON_SECRET = 'expected-secret';
  const handler = loadHandler();
  const res = makeRes();

  await handler(makeReq('POST', 'Bearer expected-secret'), res);

  expect(res.statusCode).toBe(405);
  expect(mockCreateServiceRoleClient).not.toHaveBeenCalled();
});
