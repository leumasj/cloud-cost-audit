# KloudAudit — Free Cloud Cost Self-Assessment

**Find potential cloud cost savings in a guided 10–15 minute self-assessment. No credentials, account access, or agents.**

Live at **[kloudaudit.eu](https://www.kloudaudit.eu)**

---

## What it does

KloudAudit leads with a self-assessment for engineering teams reviewing AWS, GCP, Azure, or multi-cloud costs. AI spend, security, and coding-tool audits remain available as secondary products. Engineers answer structured questions and receive:

- **Waste Score** (0–100) with letter grade A+ through F
- **Savings estimate** anchored to their actual monthly bill
- **Prioritised findings** sorted by ease of implementation — quick wins first
- **AI Blueprint** with exact CLI commands, Terraform snippets, and a 30-day roadmap ($79)
- **CFO Team Report** — executive summary formatted for board/finance ($199)

Zero cloud credentials required at every step.

---

## Products

| Product | Price | Who it's for |
|---|---|---|
| Cost Audit | Free | Any engineer |
| Security Audit | Free | Any engineer |
| Cost Blueprint | $79 | DevOps / Infrastructure engineers |
| Security Blueprint | $29 | Security engineers |
| Bundle | $89 | Both blueprints |
| AI Cost Blueprint | $79 | AI platform and application teams |
| AI Coding Tools Blueprint | $14.99 | Engineering leaders managing AI coding seats |
| CFO Team Report | $199 | CTOs / Finance teams |
| 1:1 Session | $249 | Teams needing hands-on implementation |

Prices are geo-detected — PLN for Poland, USD default, GBP/EUR/CAD/AUD for other regions.

---

## Stack

- **Frontend:** Vite + React — SPA with 8 steps, session persistence, URL hash routing
- **Hosting:** Vercel serverless (11 of 12 Hobby-tier functions)
- **Payments:** Stripe Checkout — server-side prices, 6 allowlisted currencies, Stripe-verified purchase analytics
- **AI:** Anthropic Claude Sonnet 4.6 — server-side only
- **Email:** Resend — delivery-status webhooks and admin alerts
- **Database:** Supabase (Postgres) — RLS enabled
- **Validation:** Zod schemas on all API inputs
- **Error tracking:** Sentry (browser telemetry is consent-gated)
- **Analytics:** Optional GA4, Clarity, Vercel Analytics/Speed Insights, and Apollo, loaded only after opt-in; Stripe purchase events follow server-side confirmation
- **Monitoring:** UptimeRobot — /api/health every 5 minutes

---

## Architecture

```
Frontend (React SPA)
    ↓ user completes audit
api/audits.js          — save audit, score calculation, rate limiting (Supabase-backed)
    ↓ user pays
api/create-checkout.js — Stripe session creation (8 product types, 6 currencies)
    ↓ payment webhook
api/webhook.js         — verify signature, queue delivery job, return 200
    ↓ external scheduler invokes the protected worker
api/process-pending.js — atomic queue claim, Claude AI generation, Resend delivery
```

Vercel Hobby does not run the paid-delivery schedule in this repository. An external scheduler must invoke the worker endpoint with its configured authorization secret. `vercel.json` separately schedules the protected audit-retention cleanup daily at 03:00 UTC.

Database changes are manual. Before deploying newsletter/retention code, run `20261207_newsletter_consent_fields.sql` and then `20261207_audit_retention_90_days.sql` from `supabase/migrations/` in the Supabase SQL Editor. The retention function removes only private, unpaid audits inactive for 90 days; paid, publicly shared, and delivery-linked audits are retained.

### API Functions (11/12 Vercel Hobby limit)

| Function | Method | Purpose |
|---|---|---|
| audits.js | GET/POST | Save audit · share · leaderboard · scoring · Stripe checkout status · protected retention cleanup |
| public.js | GET | Public audit view + leaderboard |
| webhook.js | POST | Stripe event handling |
| process-pending.js | GET | Blueprint/CFO Report delivery cron |
| create-checkout.js | POST | Stripe session creation |
| ai-preview.js | POST | Rate-limited AI preview |
| email.js | POST/GET | Requested free report email; legacy re-audit route is disabled |
| get-benchmarks.js | GET | Aggregated audit statistics |
| dashboard.js | GET | Admin analytics |
| health.js | GET | Uptime check |
| resend-webhook.js | POST | Verified email delivery status |

### Shared Library (api/lib/ — excluded from function count)

| File | Purpose |
|---|---|
| _config.js | ALLOWED_ORIGINS, env validation |
| _logger.js | Structured JSON logging |
| _sentry.js | Sentry init with graceful fallback |
| _validation.js | Zod schemas — all API inputs |
| _scoring.js | Waste score, letter grade, savings cap |
| _ratelimit.js | Supabase-backed per-IP rate limiting |
| _supabase.js | Strict service-role Supabase client factory |

---

## Environment Variables

```bash
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_CFO_REPORT_PRICE_ID=          # price_1TcpMr4UtZkJQGHbFe7N2Elu (USD)
ANTHROPIC_API_KEY=
RESEND_API_KEY=
RESEND_WEBHOOK_SECRET=
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
CRON_SECRET=                           # protects process-pending and daily retention cleanup
SENTRY_DSN=                           # optional — degrades gracefully
VITE_SENTRY_DSN=                      # optional browser monitoring; loaded only after consent
NEXT_PUBLIC_URL=https://www.kloudaudit.eu
```

---

## Local Development

```bash
# Install dependencies
npm install

# Run locally
npm run dev

# Build + prerender SEO pages
npm run build

# Run tests
npm test
```

---

## Testing

```bash
npm test
# Regression coverage includes checkout validation, Stripe confirmation,
# queue claiming, audit scoring, opt-out preservation, and email webhooks.
# All external services are mocked — no live Stripe or Supabase calls.
```

Create a hosted checkout session (a charge occurs only if the customer completes checkout; use Stripe test-mode credentials for validation):
```bash
curl -X POST https://www.kloudaudit.eu/api/create-checkout \
  -H "Content-Type: application/json" \
  -H "Origin: https://www.kloudaudit.eu" \
  -d '{"productType":"blueprint","email":"test@test.com","currency":"usd","currencyAmount":7900,"provider":"AWS","monthlyBill":5000,"companyName":"Example","savingsMin":500,"savingsMax":1200,"flaggedIssues":[{"id":"rightsizing","label":"Idle or oversized instances"}]}'
```

---

## SEO

The build prerenders 93 static SEO pages with canonical tags and structured data. The page inventory and schema generation live in `src/SEOPages.jsx` and `scripts/prerender.js`.

---

## Performance (May 2026)

| Metric | Score |
|---|---|
| Mobile Performance | 89 |
| Desktop Performance | 92+ |
| Accessibility | 96 |
| Best Practices | 100 |
| SEO | 100 |

---

## Related

- [aws-bill-analyzer](https://github.com/leumasj/aws-bill-analyzer) — zero-dependency Python script to analyse AWS Cost Explorer CSV exports

---

## Author

**Samuel Ayodele Adomeh** — Senior DevOps Engineer · Azure Solutions Architect  
Wrocław, Poland · [linkedin.com/in/samuel-ayodele-adomeh](https://www.linkedin.com/in/samuel-ayodele-adomeh)  
admin@kloudaudit.eu · [kloudaudit.eu](https://www.kloudaudit.eu)