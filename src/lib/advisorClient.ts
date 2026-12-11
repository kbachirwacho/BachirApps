import { auth } from './firebase';
import { getBreedCurvePoint, type BatchAnalytics } from './broilerCurves';
import type {
  AdvisorFocus,
  Batch,
  StructuredAdvisoryResponse,
} from '../types/broiler';

export class PreviewSessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PreviewSessionError';
  }
}

export async function refreshPreviewSession(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof document !== 'undefined' && typeof document.requestStorageAccess === 'function') {
    try {
      await document.requestStorageAccess();
    } catch {
      // Storage access prompt may be declined or unsupported; proceed to cookie check redirect
    }
  }
  const returnUrl = encodeURIComponent(window.location.href);
  window.location.assign(`/__cookie_check.html?return_url=${returnUrl}`);
}

export async function requestGeminiAdvisory(
  batch: Batch,
  analytics: BatchAnalytics,
  focus: AdvisorFocus,
): Promise<StructuredAdvisoryResponse> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to run Gemini advisory.');
  }

  const idToken = await user.getIdToken();
  const stdAtCurrentDay = getBreedCurvePoint(batch.breed, analytics.currentDayAge);
  const latestRow = analytics.benchmarkRows[analytics.benchmarkRows.length - 1];

  const payload = {
    focus,
    batch: {
      batchCode: batch.batchCode,
      houseName: batch.houseName,
      breed: batch.breed,
      startDate: batch.startDate,
      targetSaleDate: batch.targetSaleDate,
      initialChicks: batch.initialChicks,
      targetWeightKg: batch.targetWeightKg,
      status: batch.status,
    },
    productionMetrics: {
      currentDayAge: analytics.currentDayAge,
      aliveBirds: analytics.aliveBirds,
      totalMortality: analytics.totalMortality,
      totalCulls: analytics.totalCulls,
      mortalityPct: analytics.mortalityPct,
      cumulativeFeedKg: analytics.cumulativeFeedKg,
      latestAvgWeightGrams: analytics.latestAvgWeightGrams,
      estimatedFcr: analytics.estimatedFcr,
      birdsSold: analytics.birdsSold,
    },
    benchmarkComparison: {
      standardWeightGrams: stdAtCurrentDay.weightGrams,
      weightVarianceGrams: latestRow ? latestRow.weightVarianceGrams : 0,
      standardDailyFeedGrams: stdAtCurrentDay.dailyFeedGrams,
      actualLatestDailyFeedGrams: latestRow ? latestRow.feedPerBirdGrams : 0,
      standardMaxMortalityPct: stdAtCurrentDay.maxMortalityPct,
      recentLogsSummary: analytics.benchmarkRows.slice(-10).map((r) => ({
        dayAge: r.log.dayAge,
        avgWeightGrams: r.log.avgWeightGrams,
        stdWeightGrams: r.std.weightGrams,
        feedPerBirdGrams: r.feedPerBirdGrams,
        stdFeedPerBirdGrams: r.std.dailyFeedGrams,
        cumMortalityPct: r.cumMortalityPct,
        stdMaxMortalityPct: r.std.maxMortalityPct,
        tempMinC: r.log.tempMinC,
        tempMaxC: r.log.tempMaxC,
      })),
    },
    currencyLedgers: {
      usd: {
        chickCost: analytics.usd.chickCost,
        loggedCosts: analytics.usd.loggedCosts,
        totalCosts: analytics.usd.totalCosts,
        salesBilled: analytics.usd.salesBilled,
        salesCollected: analytics.usd.salesCollected,
        receivablesBalance: analytics.usd.receivablesBalance,
        overdueReceivables: analytics.usd.overdueReceivables,
        netCashflow: analytics.usd.netCashflow,
        creditSalesCount: analytics.usd.creditSalesCount,
        costCategories: analytics.usd.costByCategory,
      },
      zig: {
        chickCost: analytics.zig.chickCost,
        loggedCosts: analytics.zig.loggedCosts,
        totalCosts: analytics.zig.totalCosts,
        salesBilled: analytics.zig.salesBilled,
        salesCollected: analytics.zig.salesCollected,
        receivablesBalance: analytics.zig.receivablesBalance,
        overdueReceivables: analytics.zig.overdueReceivables,
        netCashflow: analytics.zig.netCashflow,
        creditSalesCount: analytics.zig.creditSalesCount,
        costCategories: analytics.zig.costByCategory,
      },
    },
  };

  const sendAdvisorRequest = async (): Promise<Response> =>
    fetch('/api/advisor', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });

  let response = await sendAdvisorRequest();

  if (
    response.redirected &&
    (response.url.includes('__cookie_check') || response.url.includes('applet-auth-bridge'))
  ) {
    if (typeof document !== 'undefined' && typeof document.requestStorageAccess === 'function') {
      try {
        await document.requestStorageAccess();
        response = await sendAdvisorRequest();
      } catch {
        // Storage access denied; fall through to recovery prompt
      }
    }
  }

  const rawText = await response.text();
  const isAuthPage =
    (response.redirected &&
      (response.url.includes('__cookie_check') || response.url.includes('applet-auth-bridge'))) ||
    rawText.includes('<title>Cookie check</title>') ||
    rawText.includes('applet-auth-bridge');

  if (isAuthPage) {
    throw new PreviewSessionError(
      'Preview session authentication could not be verified for this API request (blocked or expired cookie in iframe). Refresh the preview session or open the app in a new tab, then try again.',
    );
  }

  if (rawText.trimStart().startsWith('<')) {
    throw new PreviewSessionError(
      `The advisory service returned an unexpected HTML response (HTTP ${response.status}). Refresh the preview session or open the app in a new tab, then try again.`,
    );
  }

  let data: (StructuredAdvisoryResponse & { error?: string }) | null = null;
  try {
    data = JSON.parse(rawText) as StructuredAdvisoryResponse & { error?: string };
  } catch {
    throw new Error(
      `The advisory service returned an invalid response (HTTP ${response.status}). Please try again in a few seconds.`,
    );
  }

  if (!response.ok) {
    throw new Error(data?.error || `Advisory request failed (${response.status}).`);
  }

  return data;
}
