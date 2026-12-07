'use strict';

const { SaveAuditSchema, SaveSessionSchema, CheckoutRequestSchema, validate } = require('../lib/_validation');

const validAudit = {
  sessionId: 'ka_1737782400123_c9f3a1e0-2b6d-4e7a-9c3f-1a2b3c4d5e6f',
  email: 'buyer@example.com',
  provider: 'AI APIs',
  monthlyBill: 1000,
  flaggedIds: ['model_overprovisioning'],
  wasteScore: 99,
  savingsMin: 100,
  savingsMax: 200,
  auditType: 'ai',
};

test('allows AI audit provider and type values to be saved', () => {
  const result = validate(validAudit, SaveAuditSchema);
  expect(result.success).toBe(true);
});

test('rejects savings ranges whose minimum exceeds their maximum', () => {
  const result = validate({ ...validAudit, savingsMin: 250, savingsMax: 200 }, SaveAuditSchema);
  expect(result.success).toBe(false);
  expect(result.error).toContain('Minimum savings cannot exceed maximum savings');
});

test('normalizes supported checkout currencies and rejects unsupported currencies', () => {
  expect(validate({
    email: 'buyer@example.com',
    currency: 'USD',
  }, CheckoutRequestSchema).data.currency).toBe('usd');

  const invalidCurrency = validate({
    email: 'buyer@example.com',
    currency: 'xyz',
  }, CheckoutRequestSchema);
  expect(invalidCurrency.success).toBe(false);
});

test('rejects subscription checkout while recurring billing is unavailable', () => {
  const result = validate({
    email: 'buyer@example.com',
    productType: 'subscription',
  }, CheckoutRequestSchema);

  expect(result.success).toBe(false);
});

test('returns Zod 4 issue details for invalid input', () => {
  const result = validate({ ...validAudit, sessionId: 'bad' }, SaveAuditSchema);
  expect(result.success).toBe(false);
  expect(result.details[0].message).toContain('Invalid session ID format');
});

test('rejects unsupported providers in saved sessions', () => {
  const result = validate({
    sessionId: validAudit.sessionId,
    sessionData: {
      step: 'audit',
      provider: '<script>alert(1)</script>',
      monthlyBill: 1000,
    },
  }, SaveSessionSchema);
  expect(result.success).toBe(false);
});
