// api/lib/_scoring.js
// KloudAudit — Audit Scoring Engine
// Calculates waste scores, letter grades, and performance metrics

'use strict';

// ── CONSTANTS ─────────────────────────────────────────────────────────────────
// Impact weights for score calculation
const IMPACT_WEIGHTS = {
  'Critical': 10,
  'High': 7,
  'Medium': 4,
  'Low': 2,
};

const TOTAL_CHECKS_BY_AUDIT_TYPE = {
  cost: 18,
  security: 16,
  ai: 12,
  coding_tools: 10,
};
const MAX_POSSIBLE_ISSUES = TOTAL_CHECKS_BY_AUDIT_TYPE.cost;

const SAVINGS_RANGES_BY_ISSUE = {
  rightsizing: [15, 40],
  reserved: [20, 45],
  spot: [60, 80],
  old_gen: [5, 15],
  stopped: [2, 8],
  s3_tier: [30, 60],
  unattached_volumes: [5, 20],
  snapshots: [5, 15],
  data_transfer: [10, 35],
  nat_gateway: [10, 30],
  unused_ips: [1, 5],
  lb_unused: [3, 10],
  rds_idle: [40, 70],
  rds_size: [20, 40],
  cache_missing: [15, 30],
  no_budgets: [5, 20],
  unused_services: [3, 15],
  dev_prod_parity: [30, 50],
  ai_model_routing: [30, 60],
  ai_legacy_models: [20, 50],
  ai_model_tier: [15, 40],
  ai_no_caching: [20, 50],
  ai_no_prompt_cache: [10, 35],
  ai_no_spend_cap: [10, 40],
  ai_no_token_limits: [5, 20],
  ai_no_cost_alerts: [5, 20],
  ai_dev_hits_prod_api: [10, 30],
  ai_no_batch: [30, 50],
  ai_no_attribution: [5, 15],
  ai_no_monitoring: [5, 15],
  ct_multi_tool_overlap: [15, 35],
  ct_shadow_procurement: [5, 15],
  ct_no_usage_tracking: [10, 25],
  ct_offboarded_seats: [5, 20],
  ct_wrong_tier: [10, 25],
  ct_no_downgrade_review: [5, 20],
  ct_enterprise_overkill: [5, 15],
  ct_annual_no_pilot: [3, 10],
  ct_no_renewal_tracking: [3, 12],
  ct_no_attribution: [3, 10],
};

function calculateSavedAuditScore({ flaggedIds = [], monthlyBill = 0, auditType = 'cost' }) {
  let rawMin = 0;
  let rawMax = 0;
  for (const id of flaggedIds) {
    const range = SAVINGS_RANGES_BY_ISSUE[id];
    if (!range) continue;
    rawMin += monthlyBill * range[0] / 100;
    rawMax += monthlyBill * range[1] / 100;
  }
  const savingsMin = Math.min(Math.round(rawMin), Math.round(monthlyBill * 0.70));
  const savingsMax = Math.min(Math.round(rawMax), Math.round(monthlyBill * 0.85));
  const totalChecks = TOTAL_CHECKS_BY_AUDIT_TYPE[auditType] || TOTAL_CHECKS_BY_AUDIT_TYPE.cost;
  const issuePenalty = Math.min(flaggedIds.length / totalChecks, 1) * 30;
  const savingsPercent = monthlyBill > 0
    ? ((savingsMin + savingsMax) / 2 / monthlyBill) * 100
    : 0;
  const savingsPenalty = Math.min(savingsPercent / 50, 1) * 70;
  const wasteScore = Math.max(0, Math.min(100, Math.round(100 - issuePenalty - savingsPenalty)));

  return {
    wasteScore,
    letterGrade: getLetterGrade(wasteScore),
    wastePercentage: monthlyBill > 0 ? Math.round((savingsMin / monthlyBill) * 100) : 0,
    savingsMin,
    savingsMax,
  };
}

// ── CALCULATE WASTE SCORE ─────────────────────────────────────────────────────
/**
 * Calculate waste score (0-100) based on flagged issues
 * Higher score = BETTER (less waste)
 * 
 * @param {Array<string>} flaggedIds - Array of flagged check IDs (e.g., ['rightsizing', 'spot'])
 * @param {number} monthlyBill - Monthly cloud spend
 * @param {number} savingsMin - Minimum estimated savings
 * @param {Array<object>} allChecks - All available checks with impact levels (from AUDIT_SECTIONS)
 * @returns {number} Score from 0-100
 */
function calculateWasteScore(flaggedIds = [], monthlyBill = 0, savingsMin = 0, allChecks = [], auditType = 'cost') {
  // Start with perfect score
  let score = 100;
  
  // ── PENALTY 1: Number of issues found ──
  const totalChecks = allChecks.length || TOTAL_CHECKS_BY_AUDIT_TYPE[auditType] || MAX_POSSIBLE_ISSUES;
  const issueCountPenalty = (flaggedIds.length / totalChecks) * 30;
  score -= issueCountPenalty;
  
  // ── PENALTY 2: Impact severity of issues ──
  let impactPenalty = 0;
  flaggedIds.forEach(id => {
    const check = allChecks.find(c => c.id === id);
    if (check && check.impact) {
      impactPenalty += IMPACT_WEIGHTS[check.impact] || 0;
    }
  });
  // Normalize impact penalty (max ~40 points)
  score -= Math.min(40, impactPenalty);
  
  // ── PENALTY 3: Waste percentage ──
  if (monthlyBill > 0 && savingsMin > 0) {
    const wastePercentage = (savingsMin / monthlyBill) * 100;
    if (wastePercentage > 40) score -= 20;      // >40% waste = critical
    else if (wastePercentage > 30) score -= 15; // >30% waste = very bad
    else if (wastePercentage > 20) score -= 10; // >20% waste = bad
    else if (wastePercentage > 10) score -= 5;  // >10% waste = could improve
  }
  
  // Clamp to 0-100
  return Math.max(0, Math.min(100, Math.round(score)));
}

// ── CALCULATE LETTER GRADE ────────────────────────────────────────────────────
/**
 * Convert numerical score to letter grade
 * @param {number} score - Waste score (0-100)
 * @returns {string} Letter grade (A+, A, B+, B, C+, C, D, F)
 */
function getLetterGrade(score) {
  if (score >= 95) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 85) return 'B+';
  if (score >= 80) return 'B';
  if (score >= 75) return 'C+';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

// ── GET GRADE COLOR ───────────────────────────────────────────────────────────
/**
 * Get color for grade display
 * @param {string} grade - Letter grade
 * @returns {string} Hex color code
 */
function getGradeColor(grade) {
  if (grade.startsWith('A')) return '#4ade80'; // green
  if (grade.startsWith('B')) return '#fbbf24'; // yellow
  if (grade.startsWith('C')) return '#fb923c'; // orange
  return '#f87171'; // red (D and F)
}

// ── GET SCORE COLOR ───────────────────────────────────────────────────────────
/**
 * Get color for numerical score display
 * @param {number} score - Waste score (0-100)
 * @returns {string} Hex color code
 */
function getScoreColor(score) {
  if (score >= 80) return '#4ade80'; // green
  if (score >= 60) return '#fbbf24'; // yellow
  if (score >= 40) return '#fb923c'; // orange
  return '#f87171'; // red
}

// ── CALCULATE ALL SCORES ──────────────────────────────────────────────────────
/**
 * Calculate complete scoring data for an audit
 * @param {object} auditData - Audit data object
 * @returns {object} Complete scoring data
 */
function calculateScores(auditData) {
  const {
    flaggedIds = [],
    monthlyBill = 0,
    savingsMin = 0,
    savingsMax = 0,
    allChecks = [],
    auditType = 'cost',
  } = auditData;
  
  const wasteScore = calculateWasteScore(flaggedIds, monthlyBill, savingsMin, allChecks, auditType);
  const letterGrade = getLetterGrade(wasteScore);
  const gradeColor = getGradeColor(letterGrade);
  const scoreColor = getScoreColor(wasteScore);
  
  // Calculate waste percentage
  const wastePercentage = monthlyBill > 0 
    ? Math.round((savingsMin / monthlyBill) * 100)
    : 0;
  
  // Calculate annual impact
  const annualSavingsMin = savingsMin * 12;
  const annualSavingsMax = savingsMax * 12;
  
  return {
    wasteScore,
    letterGrade,
    gradeColor,
    scoreColor,
    wastePercentage,
    flaggedCount: flaggedIds.length,
    totalChecks: allChecks.length || TOTAL_CHECKS_BY_AUDIT_TYPE[auditType] || MAX_POSSIBLE_ISSUES,
    annualSavingsMin,
    annualSavingsMax,
    monthlyBill,
    savingsMin,
    savingsMax,
  };
}

// ── GET PERFORMANCE MESSAGE ───────────────────────────────────────────────────
/**
 * Get human-readable message based on score
 * @param {number} score - Waste score (0-100)
 * @returns {string} Performance message
 */
function getPerformanceMessage(score) {
  if (score >= 90) {
    return '🎉 Excellent! Your cloud infrastructure is highly optimized.';
  }
  if (score >= 80) {
    return '👍 Great job! Minor improvements could save even more.';
  }
  if (score >= 70) {
    return '⚠️ Good foundation, but significant savings are available.';
  }
  if (score >= 60) {
    return '⚠️ Your cloud has notable waste. Time to optimize.';
  }
  if (score >= 40) {
    return '🚨 Critical issues detected. Immediate action recommended.';
  }
  return '🚨 Severe waste detected. Your cloud is burning cash.';
}

// ── COMPARE SCORES ────────────────────────────────────────────────────────────
/**
 * Compare two audit scores (for battle mode / before-after)
 * @param {number} score1 - First score
 * @param {number} score2 - Second score
 * @returns {object} Comparison result
 */
function compareScores(score1, score2) {
  const diff = score2 - score1;
  const improvement = diff > 0;
  const percentChange = score1 > 0 ? Math.abs((diff / score1) * 100) : 0;
  
  return {
    diff: Math.abs(diff),
    improvement,
    percentChange: Math.round(percentChange),
    winner: improvement ? 2 : 1,
    message: improvement 
      ? `${diff} points better (${Math.round(percentChange)}% improvement)`
      : diff < 0 
        ? `${Math.abs(diff)} points worse`
        : 'Same score',
  };
}

// ── EXPORT ────────────────────────────────────────────────────────────────────
module.exports = {
  calculateWasteScore,
  getLetterGrade,
  getGradeColor,
  getScoreColor,
  calculateScores,
  calculateSavedAuditScore,
  getPerformanceMessage,
  compareScores,
  
  // Constants (for testing)
  MAX_POSSIBLE_ISSUES,
  IMPACT_WEIGHTS,
};
