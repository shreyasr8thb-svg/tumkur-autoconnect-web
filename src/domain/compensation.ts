/**
 * Compensation normalization, Tumakuru vs Bengaluru take-home comparison,
 * and payslip vs personal estimate separation.
 */

export type WagePeriod = 'hourly' | 'daily' | 'weekly' | 'monthly';

export function normalizeToMonthlyRupees(
  amount: number,
  period: WagePeriod,
  workingDaysPerMonth = 26,
  hoursPerDay = 8,
): number {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  switch (period) {
    case 'monthly':
      return Math.round(safe);
    case 'weekly':
      return Math.round((safe * workingDaysPerMonth) / 6);
    case 'daily':
      return Math.round(safe * workingDaysPerMonth);
    case 'hourly':
      return Math.round(safe * hoursPerDay * workingDaysPerMonth);
    default:
      return 0;
  }
}

export interface OpportunityCostInput {
  label: string;
  wageAmount: number;
  wagePeriod: WagePeriod;
  monthlyRent: number;
  dailyCommuteCost: number;
  dailyCommuteMinutesRoundTrip: number;
  workingDaysPerMonth: number;
  hoursPerDay: number;
  nonCashBenefitsValue?: number; // PF/ESIC/subsidies kept SEPARATE from cash take-home
}

export interface OpportunityComparison {
  label: string;
  monthlyGrossCash: number;
  monthlyRent: number;
  monthlyCommuteCost: number;
  monthlyCashAfterCosts: number;
  monthlyCommuteHours: number;
  effectiveHourlyAfterCosts: number;
  nonCashBenefitsSeparate: number;
  assumptions: string[];
}

export function compareOpportunity(input: OpportunityCostInput): OpportunityComparison {
  const days = Math.max(1, Math.min(31, input.workingDaysPerMonth || 26));
  const hours = Math.max(1, Math.min(16, input.hoursPerDay || 8));
  const monthlyGrossCash = normalizeToMonthlyRupees(input.wageAmount, input.wagePeriod, days, hours);
  const monthlyRent = Math.max(0, Math.round(input.monthlyRent || 0));
  const monthlyCommuteCost = Math.max(0, Math.round((input.dailyCommuteCost || 0) * days));
  const monthlyCashAfterCosts = monthlyGrossCash - monthlyRent - monthlyCommuteCost;
  const monthlyCommuteHours = Math.round(((input.dailyCommuteMinutesRoundTrip || 0) * days) / 6) / 10;
  const totalTimeHours = days * hours + monthlyCommuteHours;
  const effectiveHourlyAfterCosts =
    totalTimeHours > 0 ? Math.round((monthlyCashAfterCosts / totalTimeHours) * 10) / 10 : 0;

  return {
    label: input.label,
    monthlyGrossCash,
    monthlyRent,
    monthlyCommuteCost,
    monthlyCashAfterCosts,
    monthlyCommuteHours,
    effectiveHourlyAfterCosts,
    nonCashBenefitsSeparate: Math.max(0, Math.round(input.nonCashBenefitsValue || 0)),
    assumptions: [
      `${days} working days/month, ${hours} hrs/day.`,
      `Normalized from ${input.wagePeriod} wage.`,
      'Non-cash benefits (PF, ESIC, DBT welfare) are shown separately from cash take-home.',
    ],
  };
}

export interface PayslipBreakdown {
  id: string;
  monthLabel: string; // e.g., "November 2026"
  source: 'employer_issued' | 'personal_estimate';
  basePaise: number;
  overtimePaise: number;
  incentivesPaise: number;
  deductionsPaise: number;
  pfEmployeePaise: number;
  pfEmployerSeparatePaise: number;
  takeHomeCashPaise: number;
  issuedAtISO?: string;
}

export function calculateTakeHomeCashPaise(p: Omit<PayslipBreakdown, 'takeHomeCashPaise'>): number {
  return Math.max(
    0,
    p.basePaise + p.overtimePaise + p.incentivesPaise - p.deductionsPaise - p.pfEmployeePaise,
  );
}
