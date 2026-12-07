'use strict';

let mockLimit;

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
    end() {
      return this;
    },
    setHeader() {},
  };
}

function loadHandler() {
  jest.resetModules();
  jest.doMock('../lib/_supabase', () => ({
    createServiceRoleClient: () => ({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({ limit: mockLimit }),
      }),
    }),
  }));
  return require('../health');
}

beforeEach(() => {
  mockLimit = jest.fn().mockResolvedValue({ error: null });
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('reports database permission and query errors as degraded instead of healthy', async () => {
  mockLimit.mockResolvedValue({ error: { code: '42501', message: 'permission denied' } });
  const handler = loadHandler();
  const res = makeRes();

  await handler({ method: 'GET', query: {}, headers: {} }, res);

  expect(res.statusCode).toBe(503);
  expect(res.body.checks.supabase).toBe(false);
});

test('checks Supabase with a read-only query', async () => {
  const handler = loadHandler();
  const res = makeRes();

  await handler({ method: 'GET', query: {}, headers: {} }, res);

  expect(res.body.checks.supabase).toBe(true);
});
