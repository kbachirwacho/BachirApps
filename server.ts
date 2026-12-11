import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

interface FirebaseConfigFile {
  projectId: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(configPath)) {
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as FirebaseConfigFile;
  firebaseProjectId = parsed.projectId || '';
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp(firebaseProjectId ? { projectId: firebaseProjectId } : undefined);

const adminAuth = getAuth(adminApp);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AuthenticatedRequest extends Request {
  uid?: string;
  userEmail?: string;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email account required.' });
      return;
    }
    req.uid = decoded.uid;
    req.userEmail = decoded.email;
    next();
  } catch (err) {
    console.error('Token verification failed:', err instanceof Error ? err.message : String(err));
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

interface AdvisorRequestPayload {
  focus: 'full' | 'fx' | 'benchmark' | 'growth';
  batch: {
    batchCode: string;
    houseName: string;
    breed: string;
    startDate: string;
    targetSaleDate: string;
    initialChicks: number;
    targetWeightKg: number;
    status: string;
  };
  productionMetrics: {
    currentDayAge: number;
    aliveBirds: number;
    totalMortality: number;
    totalCulls: number;
    mortalityPct: number;
    cumulativeFeedKg: number;
    latestAvgWeightGrams: number;
    estimatedFcr: number;
    birdsSold: number;
  };
  benchmarkComparison: {
    standardWeightGrams: number;
    weightVarianceGrams: number;
    standardDailyFeedGrams: number;
    actualLatestDailyFeedGrams: number;
    standardMaxMortalityPct: number;
    recentLogsSummary: Array<{
      dayAge: number;
      avgWeightGrams: number;
      stdWeightGrams: number;
      feedPerBirdGrams: number;
      stdFeedPerBirdGrams: number;
      cumMortalityPct: number;
      stdMaxMortalityPct: number;
      tempMinC: number;
      tempMaxC: number;
    }>;
  };
  currencyLedgers: {
    usd: {
      chickCost: number;
      loggedCosts: number;
      totalCosts: number;
      salesBilled: number;
      salesCollected: number;
      receivablesBalance: number;
      overdueReceivables: number;
      netCashflow: number;
      creditSalesCount: number;
      costCategories: Record<string, number>;
    };
    zig: {
      chickCost: number;
      loggedCosts: number;
      totalCosts: number;
      salesBilled: number;
      salesCollected: number;
      receivablesBalance: number;
      overdueReceivables: number;
      netCashflow: number;
      creditSalesCount: number;
      costCategories: Record<string, number>;
    };
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/advisor', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const payload = req.body as AdvisorRequestPayload;
      if (!payload || !payload.batch || !payload.currencyLedgers || !payload.benchmarkComparison) {
        res.status(400).json({ error: 'Incomplete batch analytics payload.' });
        return;
      }

      const allowedFocus = new Set(['full', 'fx', 'benchmark', 'growth']);
      const focus = allowedFocus.has(payload.focus) ? payload.focus : 'full';

      const ai = getGeminiClient();

      const systemInstruction = `You are a senior poultry production advisor, agribusiness strategist, and Zimbabwean dual-currency (USD & ZiG) financial risk analyst.
CRITICAL ACCOUNTING RULE: USD and ZiG are strictly separate, unmerged currencies. NEVER merge, sum, or invent an exchange rate to combine USD and ZiG totals into one currency. Always evaluate USD cashflows and ZiG cashflows independently, and flag FX mismatch risks (for example: incurring USD-denominated feed or chick costs while selling on ZiG credit terms or holding overdue ZiG receivables).
Focus mode requested: ${focus}.
Provide concise, actionable, commercially realistic recommendations tailored specifically to the farm's actual batch metrics, breed growth curve deviations (${payload.batch.breed}), daily feed/mortality/weight data, and unmerged USD/ZiG cashflows.`;

      const prompt = `Analyze this broiler production batch and generate tailored business advice, FX risk flags, growth curve feeding/management adjustments, broiler production optimization strategies, and business expansion ideas.

BATCH PROFILE:
${JSON.stringify(payload.batch, null, 2)}

PRODUCTION METRICS:
${JSON.stringify(payload.productionMetrics, null, 2)}

GROWTH BENCHMARKING (ACTUAL VS STANDARD ${payload.batch.breed} CURVE):
${JSON.stringify(payload.benchmarkComparison, null, 2)}

UNMERGED CURRENCY LEDGERS (KEEP USD AND ZiG SEPARATE):
${JSON.stringify(payload.currencyLedgers, null, 2)}`;

      const buildRequestParams = (model: string) => ({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: {
                type: Type.STRING,
                description: '2-3 sentence executive synthesis of flock health, growth curve status, and separate USD vs ZiG financial position.',
              },
              fxRisks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    severity: { type: Type.STRING, description: 'High, Medium, or Low' },
                    detail: { type: Type.STRING },
                    action: { type: Type.STRING },
                  },
                  required: ['title', 'severity', 'detail', 'action'],
                },
              },
              benchmarkGuidance: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    area: { type: Type.STRING, description: 'e.g. Body Weight Gain, Feed Intake & FCR, Mortality & Brooding, House Temperature' },
                    status: { type: Type.STRING, description: 'On Track, Watch, or Action Needed' },
                    observation: { type: Type.STRING },
                    feedingAndManagementAction: { type: Type.STRING },
                  },
                  required: ['area', 'status', 'observation', 'feedingAndManagementAction'],
                },
              },
              broilerStrategies: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    strategyTitle: { type: Type.STRING },
                    timeframe: { type: Type.STRING },
                    expectedImpact: { type: Type.STRING },
                    steps: { type: Type.STRING },
                  },
                  required: ['strategyTitle', 'timeframe', 'expectedImpact', 'steps'],
                },
              },
              businessIdeas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    ideaTitle: { type: Type.STRING },
                    revenueModel: { type: Type.STRING },
                    capitalIntensity: { type: Type.STRING, description: 'Low, Medium, or High' },
                    implementationPlan: { type: Type.STRING },
                  },
                  required: ['ideaTitle', 'revenueModel', 'capitalIntensity', 'implementationPlan'],
                },
              },
            },
            required: [
              'executiveSummary',
              'fxRisks',
              'benchmarkGuidance',
              'broilerStrategies',
              'businessIdeas',
            ],
          },
        },
      });

      const candidateModels = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
      let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
      let lastErr: unknown = null;

      for (let i = 0; i < candidateModels.length; i += 1) {
        const modelName = candidateModels[i];
        const hasNextFallback = i < candidateModels.length - 1;
        const maxAttempts = modelName === 'gemini-4-hydrogen' ? 1 : 2;

        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          try {
            response = await ai.models.generateContent(buildRequestParams(modelName));
            break;
          } catch (attemptErr) {
            lastErr = attemptErr;
            const msg = attemptErr instanceof Error ? attemptErr.message : String(attemptErr);
            const isQuotaOrOverload =
              msg.includes('503') ||
              msg.includes('UNAVAILABLE') ||
              msg.includes('high demand') ||
              msg.includes('429') ||
              msg.includes('RESOURCE_EXHAUSTED');
            const isNetworkGlitch = msg.includes('ECONNRESET') || msg.includes('ETIMEDOUT');
            const isDailyQuota = msg.includes('PerDay');

            if (hasNextFallback && (isQuotaOrOverload || isNetworkGlitch)) {
              console.warn(`Model ${modelName} failed (${isQuotaOrOverload ? 'quota/overload' : 'network'}), falling back to ${candidateModels[i + 1]}.`);
              break;
            }

            const canRetrySameModel =
              attempt < maxAttempts && !isDailyQuota && (isQuotaOrOverload || isNetworkGlitch);
            if (!canRetrySameModel) {
              throw attemptErr;
            }
            const delayMs = 800 + Math.floor(Math.random() * 300);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
          }
        }

        if (response) {
          break;
        }
      }

      if (!response) {
        throw lastErr ?? new Error('No response from Gemini advisory service.');
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'Failed to generate advisory.';
      console.error('Gemini advisor error:', rawMessage);

      if (rawMessage.includes('503') || rawMessage.includes('UNAVAILABLE') || rawMessage.includes('high demand')) {
        res.status(503).json({
          error: 'The AI advisory model is temporarily experiencing high demand. Please wait a few seconds and click Run Gemini Analysis again.',
        });
        return;
      }
      if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'AI advisory quota limit reached temporarily. Please wait a moment or check your billing-enabled key in Settings > Secrets.',
        });
        return;
      }
      if (rawMessage.includes('403') || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Gemini API key permission error. Please verify your API key in Settings > Secrets.',
        });
        return;
      }

      res.status(500).json({ error: rawMessage });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(500).json({ error: msg });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
