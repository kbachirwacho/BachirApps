import type { Batch, BreedName, CostRecord, DailyLog, SaleRecord } from '../types/broiler';

export interface BreedCurvePoint {
  day: number;
  weightGrams: number;
  dailyFeedGrams: number;
  cumFeedGrams: number;
  targetFcr: number;
  maxMortalityPct: number;
}

interface BreedAnchor {
  day0Weight: number;
  asymptoteWeight: number;
  growthRate: number;
  inflectionDay: number;
  feedScale: number;
  maxMortDay42: number;
}

const BREED_PARAMS: Record<BreedName, BreedAnchor> = {
  'Ross 308': {
    day0Weight: 42,
    asymptoteWeight: 4350,
    growthRate: 0.068,
    inflectionDay: 24.5,
    feedScale: 1.0,
    maxMortDay42: 4.0,
  },
  'Cobb 500': {
    day0Weight: 43,
    asymptoteWeight: 4450,
    growthRate: 0.071,
    inflectionDay: 23.6,
    feedScale: 0.985,
    maxMortDay42: 4.0,
  },
  Hubbard: {
    day0Weight: 41,
    asymptoteWeight: 4150,
    growthRate: 0.065,
    inflectionDay: 25.2,
    feedScale: 1.02,
    maxMortDay42: 4.2,
  },
};

export function getBreedCurvePoint(breed: BreedName, dayAge: number): BreedCurvePoint {
  const day = Math.max(0, Math.min(49, Math.round(dayAge)));
  const p = BREED_PARAMS[breed] ?? BREED_PARAMS['Ross 308'];

  // Gompertz biological growth curve calibrated to commercial broiler performance
  const weightAtDay = (d: number): number => {
    if (d === 0) return p.day0Weight;
    const raw =
      p.asymptoteWeight *
      Math.exp(-Math.exp(-p.growthRate * (d - p.inflectionDay)));
    return Math.round(Math.max(p.day0Weight, raw));
  };

  const weightGrams = weightAtDay(day);

  // Target FCR rises gradually with maintenance energy from 0.95 (early) to ~1.68 (day 42)
  const targetFcr = Number((0.92 + 0.018 * day + 0.00004 * day * day).toFixed(2));

  // Derive cumulative feed and daily feed from biological weight and target FCR
  const cumFeedForDay = (d: number): number => {
    if (d === 0) return 0;
    const w = weightAtDay(d);
    const fcr = 0.92 + 0.018 * d + 0.00004 * d * d;
    return Math.round(Math.max(0, w - p.day0Weight) * fcr * p.feedScale);
  };

  const cumFeedGrams = cumFeedForDay(day);
  const prevCumFeed = day > 0 ? cumFeedForDay(day - 1) : 0;
  const dailyFeedGrams = day === 0 ? 12 : Math.max(12, cumFeedGrams - prevCumFeed);

  // Acceptable cumulative mortality curve: ~1.2% week 1 brooding + gradual ~0.07%/day thereafter
  const maxMortalityPct = Number(
    Math.min(p.maxMortDay42 + 0.5, 0.35 + day * (p.maxMortDay42 / 42)).toFixed(2),
  );

  return {
    day,
    weightGrams,
    dailyFeedGrams,
    cumFeedGrams,
    targetFcr,
    maxMortalityPct,
  };
}

export function generateBreedSeries(breed: BreedName, maxDay = 42): BreedCurvePoint[] {
  const points: BreedCurvePoint[] = [];
  for (let d = 0; d <= maxDay; d += 1) {
    points.push(getBreedCurvePoint(breed, d));
  }
  return points;
}

export interface CurrencySummary {
  chickCost: number;
  loggedCosts: number;
  totalCosts: number;
  salesBilled: number;
  salesCollected: number;
  receivablesBalance: number;
  overdueReceivables: number;
  netCashflow: number;
  creditSalesCount: number;
  costByCategory: Record<string, number>;
}

export interface DailyBenchmarkRow {
  log: DailyLog;
  aliveAfterDay: number;
  cumMortalityCount: number;
  cumMortalityPct: number;
  cumFeedKg: number;
  feedPerBirdGrams: number;
  std: BreedCurvePoint;
  weightVarianceGrams: number;
  feedVarianceGrams: number;
  actualFcrAtDay: number;
}

export interface BatchAnalytics {
  currentDayAge: number;
  aliveBirds: number;
  totalMortality: number;
  totalCulls: number;
  mortalityPct: number;
  cumulativeFeedKg: number;
  latestAvgWeightGrams: number;
  estimatedFcr: number;
  birdsSold: number;
  remainingInventoryBirds: number;
  totalLiveOrDressedKgSold: number;
  benchmarkRows: DailyBenchmarkRow[];
  usd: CurrencySummary;
  zig: CurrencySummary;
}

export function computeBatchAnalytics(
  batch: Batch,
  dailyLogs: DailyLog[],
  sales: SaleRecord[],
  costs: CostRecord[],
): BatchAnalytics {
  const sortedLogs = [...dailyLogs].sort((a, b) => a.dayAge - b.dayAge || a.date.localeCompare(b.date));

  let cumMortality = 0;
  let cumCulls = 0;
  let cumFeedKg = 0;
  let lastKnownWeight = 42;

  const benchmarkRows: DailyBenchmarkRow[] = sortedLogs.map((log) => {
    cumMortality += log.mortalityCount;
    cumCulls += log.cullsCount;
    cumFeedKg += log.feedGivenKg;
    if (log.avgWeightGrams > 0) {
      lastKnownWeight = log.avgWeightGrams;
    }

    const aliveAfterDay = Math.max(0, batch.initialChicks - cumMortality - cumCulls);
    const birdsForFeed = Math.max(1, aliveAfterDay);
    const feedPerBirdGrams = Math.round((log.feedGivenKg * 1000) / birdsForFeed);
    const cumMortalityPct = Number(((cumMortality / Math.max(1, batch.initialChicks)) * 100).toFixed(2));
    const std = getBreedCurvePoint(batch.breed, log.dayAge);

    const avgWeighed = log.avgWeightGrams > 0 ? log.avgWeightGrams : lastKnownWeight;
    const totalLiveMassKg = (aliveAfterDay * avgWeighed) / 1000;
    const actualFcrAtDay = totalLiveMassKg > 0 ? Number((cumFeedKg / totalLiveMassKg).toFixed(2)) : 0;

    return {
      log,
      aliveAfterDay,
      cumMortalityCount: cumMortality,
      cumMortalityPct,
      cumFeedKg: Number(cumFeedKg.toFixed(2)),
      feedPerBirdGrams,
      std,
      weightVarianceGrams: log.avgWeightGrams > 0 ? Math.round(log.avgWeightGrams - std.weightGrams) : 0,
      feedVarianceGrams: Math.round(feedPerBirdGrams - std.dailyFeedGrams),
      actualFcrAtDay,
    };
  });

  const birdsSold = sales.reduce((sum, s) => sum + s.birds, 0);
  const totalLiveOrDressedKgSold = Number(
    sales.reduce((sum, s) => sum + s.totalWeightKg, 0).toFixed(2),
  );

  const aliveBirds = Math.max(0, batch.initialChicks - cumMortality - cumCulls);
  const remainingInventoryBirds = Math.max(0, aliveBirds - birdsSold);
  const mortalityPct = Number(((cumMortality / Math.max(1, batch.initialChicks)) * 100).toFixed(2));

  const latestRow = benchmarkRows[benchmarkRows.length - 1];
  const daysSinceStart = Math.max(
    0,
    Math.floor((Date.now() - new Date(`${batch.startDate}T00:00:00`).getTime()) / 86400000),
  );
  const currentDayAge = latestRow ? latestRow.log.dayAge : Math.min(42, daysSinceStart);
  const latestAvgWeightGrams = latestRow
    ? latestRow.log.avgWeightGrams > 0
      ? latestRow.log.avgWeightGrams
      : lastKnownWeight
    : 42;

  const currentMassKg = (aliveBirds * latestAvgWeightGrams) / 1000;
  const estimatedFcr = currentMassKg > 0 && cumFeedKg > 0
    ? Number((cumFeedKg / currentMassKg).toFixed(2))
    : 0;

  const summarizeCurrency = (currency: 'USD' | 'ZiG', chickCost: number): CurrencySummary => {
    const cSales = sales.filter((s) => s.currency === currency);
    const cCosts = costs.filter((c) => c.currency === currency);

    const loggedCosts = Number(cCosts.reduce((sum, c) => sum + c.amount, 0).toFixed(2));
    const totalCosts = Number((chickCost + loggedCosts).toFixed(2));
    const salesBilled = Number(cSales.reduce((sum, s) => sum + s.totalDue, 0).toFixed(2));
    const salesCollected = Number(cSales.reduce((sum, s) => sum + s.paid, 0).toFixed(2));
    const receivablesBalance = Number(
      cSales.reduce((sum, s) => sum + Math.max(0, s.balance), 0).toFixed(2),
    );
    const overdueReceivables = Number(
      cSales
        .filter((s) => s.status === 'Overdue' || s.status === 'Unpaid' || s.status === 'Partial')
        .reduce((sum, s) => sum + Math.max(0, s.balance), 0)
        .toFixed(2),
    );
    const creditSalesCount = cSales.filter((s) => s.balance > 0).length;

    const costByCategory: Record<string, number> = {};
    if (chickCost > 0) {
      costByCategory['Day-Old Chicks (Placement)'] = chickCost;
    }
    for (const c of cCosts) {
      costByCategory[c.category] = Number(((costByCategory[c.category] ?? 0) + c.amount).toFixed(2));
    }

    return {
      chickCost,
      loggedCosts,
      totalCosts,
      salesBilled,
      salesCollected,
      receivablesBalance,
      overdueReceivables,
      netCashflow: Number((salesCollected - totalCosts).toFixed(2)),
      creditSalesCount,
      costByCategory,
    };
  };

  return {
    currentDayAge,
    aliveBirds,
    totalMortality: cumMortality,
    totalCulls: cumCulls,
    mortalityPct,
    cumulativeFeedKg: Number(cumFeedKg.toFixed(2)),
    latestAvgWeightGrams,
    estimatedFcr,
    birdsSold,
    remainingInventoryBirds,
    totalLiveOrDressedKgSold,
    benchmarkRows,
    usd: summarizeCurrency('USD', batch.chickCostUsd),
    zig: summarizeCurrency('ZiG', batch.chickCostZig),
  };
}

export function formatCurrency(amount: number, currency: 'USD' | 'ZiG'): string {
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency === 'USD' ? `$${formatted}` : `ZiG ${formatted}`;
}
