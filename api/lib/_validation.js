// api/lib/_validation.js
// KloudAudit — Centralized Input Validation Schemas
// Uses Zod for type-safe validation across all API endpoints

const { z } = require('zod');

// ── SESSION ID ────────────────────────────────────────────────────────────────
// Format: ka_1234567890123_<random> — random suffix is a crypto.randomUUID()
// (hyphenated hex) for IDs minted client-side after the Math.random() fix;
// older cached IDs may still carry the legacy base36 suffix, so both are accepted.
const SessionIdSchema = z.string()
  .regex(/^ka_\d{13,}_[a-z0-9-]{7,}$/, 'Invalid session ID format')
  .max(100);

// ── EMAIL ─────────────────────────────────────────────────────────────────────
const EmailSchema = z.union([
  z.string().email('Invalid email address').max(255),
  z.literal(null),
  z.literal(''),
  z.undefined()
]).optional();

// ── PROVIDER ──────────────────────────────────────────────────────────────────
const ProviderSchema = z.enum([
  'AWS', 'GCP', 'Azure', 'Multi-cloud', 'Multi-Cloud', 'AI APIs', 'AI Coding Tools',
], {
  error: 'Provider must be a supported cloud, AI API, or AI coding tools provider'
});

// ── AUDIT TYPE ────────────────────────────────────────────────────────────────
const AuditTypeSchema = z.enum(['cost', 'security', 'ai', 'coding_tools'], {
  error: 'Audit type must be cost, security, ai, or coding_tools'
}).default('cost');

// ── SAVE AUDIT SCHEMA ─────────────────────────────────────────────────────────
const SaveAuditSchema = z.object({
  sessionId: SessionIdSchema,
  email: EmailSchema,
  provider: ProviderSchema,
  monthlyBill: z.coerce.number()
    .min(0, 'Monthly bill cannot be negative')
    .max(100000000, 'Monthly bill exceeds maximum')
    .transform(v => Math.round(v)), // round floats to int
  companyName: z.union([
    z.string().max(200, 'Company name too long'),
    z.literal(null),
    z.literal(''),
    z.undefined()
  ]).optional(),
  flaggedIds: z.array(z.string().max(50))
    .max(50, 'Too many flagged issues (max 50)'),
  wasteScore: z.coerce.number()
    .min(0, 'Waste score cannot be negative')
    .max(100, 'Waste score cannot exceed 100')
    .transform(v => Math.round(v))
    .optional(),
  savingsMin: z.coerce.number()
    .min(0, 'Savings min cannot be negative')
    .max(100000000, 'Savings min exceeds maximum')
    .transform(v => Math.round(v)),
  savingsMax: z.coerce.number()
    .min(0, 'Savings max cannot be negative')
    .max(100000000, 'Savings max exceeds maximum')
    .transform(v => Math.round(v)),
  auditType: AuditTypeSchema,
}).superRefine((data, ctx) => {
  if (data.savingsMin > data.savingsMax) {
    ctx.addIssue({
      code: 'custom',
      path: ['savingsMin'],
      message: 'Minimum savings cannot exceed maximum savings',
    });
  }
});

const SupportedCurrencySchema = z.string()
  .transform(value => value.toLowerCase())
  .pipe(z.enum(['usd', 'gbp', 'eur', 'cad', 'aud', 'pln']));

const CheckoutRequestSchema = z.object({
  email: z.string().email('Invalid email address').max(255),
  productType: z.enum([
    'blueprint',
    'security_blueprint',
    'bundle',
    'cfo_report',
    'session',
    'ai_blueprint',
    'coding_tools_blueprint',
  ]).optional(),
  provider: z.string().max(64).optional(),
  securityProvider: z.string().max(64).optional(),
  monthlyBill: z.coerce.number().min(0).max(100000000).optional(),
  companyName: z.string().max(200).optional(),
  savingsMin: z.coerce.number().min(0).max(100000000).optional(),
  savingsMax: z.coerce.number().min(0).max(100000000).optional(),
  flaggedIssues: z.array(z.object({
    id: z.string().max(50),
    label: z.string().max(200),
  })).max(50).optional(),
  securityIssues: z.array(z.object({
    id: z.string().max(50),
    label: z.string().max(200),
  })).max(50).optional(),
  currency: SupportedCurrencySchema.optional(),
  stripeCurrency: SupportedCurrencySchema.optional(),
  sessionId: SessionIdSchema.optional(),
});

const SaveSessionSchema = z.object({
  sessionId: SessionIdSchema,
  sessionData: z.object({
    step: z.enum([
      'intro',
      'intake',
      'questions',
      'audit',
      'email_gate',
      'report',
      'security_intro',
      'security_report',
    ]),
    provider: ProviderSchema,
    monthlyBill: z.coerce.number().min(0).max(100000000),
    companyName: z.union([z.string().max(200), z.literal(null)]).optional(),
    checked: z.record(z.string(), z.boolean()).optional(),
    activeSection: z.number().int().min(0).max(100).optional(),
    gateEmail: z.string().max(255).optional(),
  }),
});

// ── CHECKOUT SCHEMA ───────────────────────────────────────────────────────────
const CreateCheckoutSchema = z.object({
  email: z.string().email('Invalid email address').max(255),
  provider: ProviderSchema,
  monthlyBill: z.number().min(0).max(100000000),
  companyName: z.string().max(200),
  savingsMin: z.number().min(0).max(100000000),
  savingsMax: z.number().min(0).max(100000000),
  flaggedIssues: z.array(z.object({
    id: z.string().max(50),
    label: z.string().max(200),
  })).max(50),
  securityProvider: ProviderSchema.optional(),
  securityIssues: z.array(z.object({
    id: z.string().max(50),
    label: z.string().max(200),
  })).max(50).optional(),
  currency: z.string().regex(/^[a-z]{3}$/, 'Invalid currency code'),
  currencyAmount: z.number().int().min(1).max(1000000), // max $10,000
  sessionId: SessionIdSchema.optional(), // SecurityBlueprintModal doesn't send one
  productType: z.enum(['blueprint', 'security_blueprint', 'bundle']).optional(),
});

// ── BENCHMARK SCHEMA ──────────────────────────────────────────────────────────
const GetBenchmarksSchema = z.object({
  provider: ProviderSchema.optional(),
  minBill: z.coerce.number().min(0).max(100000000).optional(),
  maxBill: z.coerce.number().min(0).max(100000000).optional(),
});

// ── UNSUBSCRIBE SCHEMA ────────────────────────────────────────────────────────
const UnsubscribeSchema = z.object({
  email: z.string().email('Invalid email address').max(255),
});

// ── VALIDATION HELPER ─────────────────────────────────────────────────────────
/**
 * Validate request body against a Zod schema
 * @param {object} data - Request body to validate
 * @param {z.ZodSchema} schema - Zod schema to validate against
 * @returns {{ success: boolean, data?: object, error?: string }}
 */
function validate(data, schema) {
  try {
    const validated = schema.parse(data);
    return { success: true, data: validated };
  } catch (err) {
    // Extract first error message
    const issues = err.issues || err.errors || [];
    const firstError = issues[0];
    const message = firstError 
      ? `${firstError.path.join('.')}: ${firstError.message}`
      : 'Validation error';
    
    return { 
      success: false, 
      error: message,
      details: issues,
    };
  }
}

module.exports = {
  // Schemas
  SessionIdSchema,
  EmailSchema,
  ProviderSchema,
  AuditTypeSchema,
  SaveAuditSchema,
  CheckoutRequestSchema,
  SupportedCurrencySchema,
  SaveSessionSchema,
  CreateCheckoutSchema,
  GetBenchmarksSchema,
  UnsubscribeSchema,
  
  // Helper
  validate,
};
