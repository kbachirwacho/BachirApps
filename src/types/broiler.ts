export type CurrencyCode = 'USD' | 'ZiG';
export type BreedName = 'Ross 308' | 'Cobb 500' | 'Hubbard';
export type BatchStatus = 'active' | 'harvesting' | 'closed';
export type FeedType = 'Starter Crumble' | 'Grower Pellet' | 'Finisher Pellet';
export type SaleFormType = 'Live' | 'Dressed' | 'Portions';
export type PaymentMethod = 'Cash' | 'EcoCash' | 'Bank Transfer' | 'ZiG Swipe' | 'Credit';
export type SaleStatus = 'Paid' | 'Partial' | 'Unpaid' | 'Overdue';
export type CostCategory =
  | 'Day-Old Chicks'
  | 'Starter Feed'
  | 'Grower Feed'
  | 'Finisher Feed'
  | 'Vaccines & Vet'
  | 'Heating & Bedding'
  | 'Labor'
  | 'Processing & Packaging'
  | 'Transport & Utilities'
  | 'Other';
export type CostStatus = 'Paid' | 'Credit';
export type AdvisorFocus = 'full' | 'fx' | 'benchmark' | 'growth';

export const VALIDATION_LIMITS = {
  BATCH_CODE_MAX: 60,
  HOUSE_NAME_MAX: 80,
  NOTES_MAX: 1000,
  DAILY_NOTES_MAX: 600,
  BUYER_MAX: 120,
  SALE_NOTES_MAX: 400,
  SUPPLIER_MAX: 120,
  DESCRIPTION_MAX: 240,
  UNIT_MAX: 40,
  FARM_NAME_MAX: 120,
  DISPLAY_NAME_MAX: 120,
  ISO_DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
} as const;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  farmName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Batch {
  id: string;
  ownerId: string;
  batchCode: string;
  houseName: string;
  breed: BreedName;
  startDate: string;
  targetSaleDate: string;
  initialChicks: number;
  chickCostUsd: number;
  chickCostZig: number;
  targetWeightKg: number;
  status: BatchStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyLog {
  id: string;
  ownerId: string;
  batchId: string;
  date: string;
  dayAge: number;
  mortalityCount: number;
  cullsCount: number;
  feedGivenKg: number;
  feedType: FeedType;
  avgWeightGrams: number;
  waterLiters: number;
  tempMinC: number;
  tempMaxC: number;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SaleRecord {
  id: string;
  ownerId: string;
  batchId: string;
  date: string;
  buyer: string;
  form: SaleFormType;
  birds: number;
  totalWeightKg: number;
  currency: CurrencyCode;
  totalDue: number;
  paid: number;
  method: PaymentMethod;
  balance: number;
  dueDate: string;
  status: SaleStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CostRecord {
  id: string;
  ownerId: string;
  batchId: string;
  date: string;
  category: CostCategory;
  supplier: string;
  description: string;
  quantity: number;
  unit: string;
  currency: CurrencyCode;
  amount: number;
  method: PaymentMethod;
  status: CostStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FxRiskItem {
  title: string;
  severity: 'High' | 'Medium' | 'Low';
  detail: string;
  action: string;
}

export interface BenchmarkGuidanceItem {
  area: string;
  status: 'On Track' | 'Watch' | 'Action Needed';
  observation: string;
  feedingAndManagementAction: string;
}

export interface BroilerStrategyItem {
  strategyTitle: string;
  timeframe: string;
  expectedImpact: string;
  steps: string;
}

export interface BusinessIdeaItem {
  ideaTitle: string;
  revenueModel: string;
  capitalIntensity: 'Low' | 'Medium' | 'High';
  implementationPlan: string;
}

export interface StructuredAdvisoryResponse {
  executiveSummary: string;
  fxRisks: FxRiskItem[];
  benchmarkGuidance: BenchmarkGuidanceItem[];
  broilerStrategies: BroilerStrategyItem[];
  businessIdeas: BusinessIdeaItem[];
}

export interface AdvisoryRecord {
  id: string;
  ownerId: string;
  batchId: string;
  focus: AdvisorFocus;
  executiveSummary: string;
  fxRisks: FxRiskItem[];
  benchmarkGuidance: BenchmarkGuidanceItem[];
  broilerStrategies: BroilerStrategyItem[];
  businessIdeas: BusinessIdeaItem[];
  createdAt?: unknown;
}
