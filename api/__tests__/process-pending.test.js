// api/__tests__/process-pending.test.js
'use strict';

jest.mock('@anthropic-ai/sdk', () => class MockAnthropic {
  constructor() {
    this.messages = { create: jest.fn() };
  }
});

const {
  buildBlueprintEmail,
  buildBundleAuditMetadata,
  getBundleIssueCount,
  getMinWordCount,
  renderReportMarkdown,
  validateBlueprintQuality,
  claimDeliveryJob,
  retireLegacyDeliveryJob,
  retirePendingFollowUps,
} = require('../process-pending');

describe('delivery queue claiming', () => {
  test('only reports a claim when the pending row was atomically updated', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: { id: 'job-1' }, error: null });
    const select = jest.fn().mockReturnValue({ maybeSingle });
    const statusFilter = jest.fn().mockReturnValue({ select });
    const idFilter = jest.fn().mockReturnValue({ eq: statusFilter });
    const update = jest.fn().mockReturnValue({ eq: idFilter });
    const supabase = { from: jest.fn().mockReturnValue({ update }) };

    await expect(claimDeliveryJob(supabase, { id: 'job-1', attempts: 1 })).resolves.toBe(true);
    expect(supabase.from).toHaveBeenCalledWith('delivery_queue');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'processing',
      attempts: 2,
    }));
    expect(idFilter).toHaveBeenCalledWith('id', 'job-1');
    expect(statusFilter).toHaveBeenCalledWith('status', 'pending');
    expect(select).toHaveBeenCalledWith('id');
  });

  test('skips a job already claimed by another worker', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
    const select = jest.fn().mockReturnValue({ maybeSingle });
    const statusFilter = jest.fn().mockReturnValue({ select });
    const idFilter = jest.fn().mockReturnValue({ eq: statusFilter });
    const update = jest.fn().mockReturnValue({ eq: idFilter });
    const supabase = { from: jest.fn().mockReturnValue({ update }) };

    await expect(claimDeliveryJob(supabase, { id: 'job-1', attempts: 0 })).resolves.toBe(false);
  });

  test('surfaces database errors while claiming jobs', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: new Error('database unavailable') });
    const select = jest.fn().mockReturnValue({ maybeSingle });
    const statusFilter = jest.fn().mockReturnValue({ select });
    const idFilter = jest.fn().mockReturnValue({ eq: statusFilter });
    const update = jest.fn().mockReturnValue({ eq: idFilter });
    const supabase = { from: jest.fn().mockReturnValue({ update }) };

    await expect(claimDeliveryJob(supabase, { id: 'job-1', attempts: 0 }))
      .rejects.toThrow('database unavailable');
  });

  test('retires legacy promotional delivery jobs instead of delivering them', async () => {
    const filter = jest.fn().mockResolvedValue({ error: null });
    const update = jest.fn().mockReturnValue({ eq: filter });
    const supabase = { from: jest.fn().mockReturnValue({ update }) };

    await retireLegacyDeliveryJob(supabase, 'legacy-job');

    expect(supabase.from).toHaveBeenCalledWith('delivery_queue');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'failed',
      error_message: expect.stringContaining('separate consent'),
    }));
    expect(filter).toHaveBeenCalledWith('id', 'legacy-job');
  });

  test('retires pending post-purchase follow-ups and tolerates a missing legacy table', async () => {
    const filter = jest.fn().mockResolvedValue({ error: { code: '42P01' } });
    const update = jest.fn().mockReturnValue({ eq: filter });
    const supabase = { from: jest.fn().mockReturnValue({ update }) };

    await expect(retirePendingFollowUps(supabase)).resolves.toBeUndefined();

    expect(supabase.from).toHaveBeenCalledWith('follow_up_queue');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'failed',
      error: expect.stringContaining('separate consent'),
    }));
    expect(filter).toHaveBeenCalledWith('status', 'pending');
  });
});

describe('process-pending quality validation', () => {
  test('keeps cost and security findings and providers separate for bundle reports', () => {
    const bundleMeta = buildBundleAuditMetadata({
      provider: 'GCP',
      securityProvider: 'AWS',
      flaggedIssueIds: 'idle_compute',
      flaggedIssueLabels: 'Idle compute instances',
      costIssueIds: 'idle_compute',
      costIssueLabels: 'Idle compute instances',
      securityIssueIds: 'mfa_all',
      securityIssueLabels: 'MFA not enforced',
    });

    expect(bundleMeta.cost).toMatchObject({
      provider: 'GCP',
      flaggedIssueIds: 'idle_compute',
      flaggedIssueLabels: 'Idle compute instances',
    });
    expect(bundleMeta.security).toMatchObject({
      provider: 'AWS',
      flaggedIssueIds: 'mfa_all',
      flaggedIssueLabels: 'MFA not enforced',
    });
  });

  test('uses legacy shared findings for already-queued bundle jobs', () => {
    const bundleMeta = buildBundleAuditMetadata({
      provider: 'Azure',
      flaggedIssueIds: 'legacy_issue',
      flaggedIssueLabels: 'Legacy finding',
    });

    expect(bundleMeta.cost.flaggedIssueIds).toBe('legacy_issue');
    expect(bundleMeta.security.flaggedIssueIds).toBe('legacy_issue');
  });

  test('counts findings from both bundle audits for quality validation', () => {
    expect(getBundleIssueCount({
      costIssueIds: 'idle_compute,unused_storage',
      securityIssueIds: 'mfa_all',
    })).toBe(3);
    expect(getBundleIssueCount({
      flaggedIssueIds: 'legacy_issue',
    })).toBe(1);
  });

  test('scales blueprint minimums from a single-issue floor and caps them', () => {
    expect(getMinWordCount('blueprint', 1)).toBe(250);
    expect(getMinWordCount('blueprint', 2)).toBe(340);
    expect(getMinWordCount('blueprint', 8)).toBe(600);
  });

  test('uses the supplied minimum when validating content length', () => {
    const quality = validateBlueprintQuality('short response', 'blueprint', 250);
    expect(quality.valid).toBe(false);
    expect(quality.reason).toContain('Too short');
  });

  test('renders report Markdown into readable email sections and tables', () => {
    const html = renderReportMarkdown([
      '# Cost Blueprint',
      '',
      '## Savings Snapshot',
      '',
      '| Finding | Priority |',
      '| --- | --- |',
      '| **Idle resources** | High |',
      '',
      '1. Review the estimate.',
      '2. Verify the change with `aws ce get-cost-and-usage`.',
      '',
      '```bash',
      'aws s3 ls --profile <profile>',
      '```',
    ].join('\n'));

    expect(html).toContain('<h1');
    expect(html).toContain('<h2');
    expect(html).toContain('<table');
    expect(html).toContain('<strong style=');
    expect(html).toContain('<ol');
    expect(html).toContain('<code style=');
    expect(html).toContain('aws s3 ls --profile &lt;profile&gt;');
    expect(html).not.toContain('<profile>');
  });

  test('escapes raw HTML and leaves non-HTTP Markdown links inactive', () => {
    const html = renderReportMarkdown('<img src=x onerror=alert(1)>\n\n[unsafe](javascript:alert(1))');

    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('[unsafe](javascript:alert(1))');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('href="javascript:');
  });

  test('wraps the formatted report in a polished blueprint email with annualized savings', () => {
    const html = buildBlueprintEmail('# Plan\n\n## Next steps\n\n1. Verify the result.', {
      provider: 'AWS',
      savingsMin: 120,
      savingsMax: 240,
    });

    expect(html).toContain('Your Cost Optimization Blueprint');
    expect(html).toContain('Estimated monthly opportunity');
    expect(html).toContain('$120–$240');
    expect(html).toContain('Annualized opportunity');
    expect(html).toContain('$1,440–$2,880');
    expect(html).toContain('<h1');
    expect(html).toContain('<ol');
    expect(html).not.toContain('white-space:pre-wrap');
  });
});
