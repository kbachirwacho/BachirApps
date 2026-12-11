import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  VALIDATION_LIMITS,
  type AdvisoryRecord,
  type AdvisorFocus,
  type Batch,
  type BatchStatus,
  type CostRecord,
  type DailyLog,
  type SaleRecord,
  type StructuredAdvisoryResponse,
  type UserProfile,
} from '../types/broiler';

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function assertValidIsoDate(val: string, label: string): string {
  const cleaned = val.trim();
  if (!VALIDATION_LIMITS.ISO_DATE_PATTERN.test(cleaned)) {
    throw new Error(`${label} must be in YYYY-MM-DD format.`);
  }
  return cleaned;
}

export async function ensureUserProfile(farmName?: string): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user) throw new Error('User must be signed in.');

  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: user.uid,
      email: clampString(user.email || 'farmer@example.com', 200),
      displayName: clampString(user.displayName || 'Farm Manager', VALIDATION_LIMITS.DISPLAY_NAME_MAX),
      farmName: clampString(farmName || 'Sunrise Broiler Farm', VALIDATION_LIMITS.FARM_NAME_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeBatches(
  uid: string,
  onData: (batches: Batch[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'batches';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Batch, 'id'>) }))
        .sort((a, b) => b.startDate.localeCompare(a.startDate));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export function subscribeBatchSubcollections(
  uid: string,
  batchId: string,
  callbacks: {
    onDailyLogs: (rows: DailyLog[]) => void;
    onSales: (rows: SaleRecord[]) => void;
    onCosts: (rows: CostRecord[]) => void;
    onAdvisories: (rows: AdvisoryRecord[]) => void;
    onError?: (err: Error) => void;
  },
): Unsubscribe {
  const unsubLogs = onSnapshot(
    query(
      collection(db, `batches/${batchId}/dailyLogs`),
      where('ownerId', '==', uid),
      limit(120),
    ),
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DailyLog, 'id'>) }))
        .sort((a, b) => a.dayAge - b.dayAge || a.date.localeCompare(b.date));
      callbacks.onDailyLogs(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `batches/${batchId}/dailyLogs`);
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    },
  );

  const unsubSales = onSnapshot(
    query(
      collection(db, `batches/${batchId}/sales`),
      where('ownerId', '==', uid),
      limit(150),
    ),
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SaleRecord, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date));
      callbacks.onSales(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `batches/${batchId}/sales`);
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    },
  );

  const unsubCosts = onSnapshot(
    query(
      collection(db, `batches/${batchId}/costs`),
      where('ownerId', '==', uid),
      limit(150),
    ),
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CostRecord, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date));
      callbacks.onCosts(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `batches/${batchId}/costs`);
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    },
  );

  const unsubAdvisories = onSnapshot(
    query(
      collection(db, `batches/${batchId}/advisories`),
      where('ownerId', '==', uid),
      limit(20),
    ),
    (snap) => {
      const parsed: AdvisoryRecord[] = snap.docs
        .map((d) => {
          const raw = d.data() as Omit<AdvisoryRecord, 'id'>;
          return {
            id: d.id,
            ownerId: raw.ownerId,
            batchId: raw.batchId,
            focus: raw.focus,
            executiveSummary: raw.executiveSummary,
            fxRisks: Array.isArray(raw.fxRisks) ? raw.fxRisks : [],
            benchmarkGuidance: Array.isArray(raw.benchmarkGuidance) ? raw.benchmarkGuidance : [],
            broilerStrategies: Array.isArray(raw.broilerStrategies) ? raw.broilerStrategies : [],
            businessIdeas: Array.isArray(raw.businessIdeas) ? raw.businessIdeas : [],
            createdAt: raw.createdAt,
          };
        })
        .sort((a, b) => {
          const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return bSec - aSec;
        });
      callbacks.onAdvisories(parsed);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `batches/${batchId}/advisories`);
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    },
  );

  return () => {
    unsubLogs();
    unsubSales();
    unsubCosts();
    unsubAdvisories();
  };
}

export type BatchInput = Omit<Batch, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export async function createBatch(input: BatchInput): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in required.');
  const path = 'batches';
  try {
    const payload = {
      ownerId: uid,
      batchCode: clampString(input.batchCode, VALIDATION_LIMITS.BATCH_CODE_MAX),
      houseName: clampString(input.houseName, VALIDATION_LIMITS.HOUSE_NAME_MAX),
      breed: input.breed,
      startDate: assertValidIsoDate(input.startDate, 'Placement Date'),
      targetSaleDate: assertValidIsoDate(input.targetSaleDate, 'Target Sale Date'),
      initialChicks: Math.max(1, Math.min(500000, Math.round(input.initialChicks))),
      chickCostUsd: Math.max(0, Number(input.chickCostUsd) || 0),
      chickCostZig: Math.max(0, Number(input.chickCostZig) || 0),
      targetWeightKg: Math.max(0.5, Math.min(6, Number(input.targetWeightKg) || 2.1)),
      status: input.status,
      notes: clampString(input.notes || '', VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const res = await addDoc(collection(db, path), payload);
    return res.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBatch(batchId: string, input: Partial<BatchInput>): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in required.');
  const path = `batches/${batchId}`;
  try {
    const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (input.batchCode !== undefined) updates.batchCode = clampString(input.batchCode, VALIDATION_LIMITS.BATCH_CODE_MAX);
    if (input.houseName !== undefined) updates.houseName = clampString(input.houseName, VALIDATION_LIMITS.HOUSE_NAME_MAX);
    if (input.breed !== undefined) updates.breed = input.breed;
    if (input.startDate !== undefined) updates.startDate = assertValidIsoDate(input.startDate, 'Placement Date');
    if (input.targetSaleDate !== undefined) updates.targetSaleDate = assertValidIsoDate(input.targetSaleDate, 'Target Sale Date');
    if (input.initialChicks !== undefined) updates.initialChicks = Math.max(1, Math.min(500000, Math.round(input.initialChicks)));
    if (input.chickCostUsd !== undefined) updates.chickCostUsd = Math.max(0, Number(input.chickCostUsd) || 0);
    if (input.chickCostZig !== undefined) updates.chickCostZig = Math.max(0, Number(input.chickCostZig) || 0);
    if (input.targetWeightKg !== undefined) updates.targetWeightKg = Math.max(0.5, Math.min(6, Number(input.targetWeightKg) || 2.1));
    if (input.status !== undefined) updates.status = input.status;
    if (input.notes !== undefined) updates.notes = clampString(input.notes, VALIDATION_LIMITS.NOTES_MAX);
    await updateDoc(doc(db, 'batches', batchId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setBatchStatus(batchId: string, status: BatchStatus): Promise<void> {
  const path = `batches/${batchId}`;
  try {
    await updateDoc(doc(db, 'batches', batchId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBatch(batchId: string): Promise<void> {
  const path = `batches/${batchId}`;
  try {
    await deleteDoc(doc(db, 'batches', batchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type DailyLogInput = Omit<DailyLog, 'id' | 'ownerId' | 'batchId' | 'createdAt' | 'updatedAt'>;

export async function saveDailyLog(
  batchId: string,
  input: DailyLogInput,
  existingId?: string,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in required.');
  const path = `batches/${batchId}/dailyLogs`;
  const payload = {
    ownerId: uid,
    batchId,
    date: assertValidIsoDate(input.date, 'Log Date'),
    dayAge: Math.max(0, Math.min(120, Math.round(input.dayAge))),
    mortalityCount: Math.max(0, Math.min(500000, Math.round(input.mortalityCount))),
    cullsCount: Math.max(0, Math.min(500000, Math.round(input.cullsCount))),
    feedGivenKg: Math.max(0, Number(input.feedGivenKg) || 0),
    feedType: input.feedType,
    avgWeightGrams: Math.max(0, Math.min(8000, Number(input.avgWeightGrams) || 0)),
    waterLiters: Math.max(0, Number(input.waterLiters) || 0),
    tempMinC: Number(input.tempMinC) || 0,
    tempMaxC: Number(input.tempMaxC) || 0,
    notes: clampString(input.notes || '', VALIDATION_LIMITS.DAILY_NOTES_MAX),
  };

  try {
    if (existingId) {
      const { ownerId: _o, batchId: _b, ...editableFields } = payload;
      await updateDoc(doc(db, path, existingId), {
        ...editableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await addDoc(collection(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteDailyLog(batchId: string, logId: string): Promise<void> {
  const path = `batches/${batchId}/dailyLogs/${logId}`;
  try {
    await deleteDoc(doc(db, `batches/${batchId}/dailyLogs`, logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type SaleInput = Omit<SaleRecord, 'id' | 'ownerId' | 'batchId' | 'createdAt' | 'updatedAt'>;

export async function saveSaleRecord(
  batchId: string,
  input: SaleInput,
  existingId?: string,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in required.');
  const path = `batches/${batchId}/sales`;
  const totalDue = Math.max(0, Number(input.totalDue) || 0);
  const paid = Math.max(0, Number(input.paid) || 0);
  const balance = Number((totalDue - paid).toFixed(2));

  const payload = {
    ownerId: uid,
    batchId,
    date: assertValidIsoDate(input.date, 'Sale Date'),
    buyer: clampString(input.buyer, VALIDATION_LIMITS.BUYER_MAX),
    form: input.form,
    birds: Math.max(1, Math.min(500000, Math.round(input.birds))),
    totalWeightKg: Math.max(0, Number(input.totalWeightKg) || 0),
    currency: input.currency,
    totalDue,
    paid,
    method: input.method,
    balance,
    dueDate: assertValidIsoDate(input.dueDate, 'Due Date'),
    status: input.status,
    notes: clampString(input.notes || '', VALIDATION_LIMITS.SALE_NOTES_MAX),
  };

  try {
    if (existingId) {
      const { ownerId: _o, batchId: _b, ...editableFields } = payload;
      await updateDoc(doc(db, path, existingId), {
        ...editableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await addDoc(collection(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteSaleRecord(batchId: string, saleId: string): Promise<void> {
  const path = `batches/${batchId}/sales/${saleId}`;
  try {
    await deleteDoc(doc(db, `batches/${batchId}/sales`, saleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type CostInput = Omit<CostRecord, 'id' | 'ownerId' | 'batchId' | 'createdAt' | 'updatedAt'>;

export async function saveCostRecord(
  batchId: string,
  input: CostInput,
  existingId?: string,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in required.');
  const path = `batches/${batchId}/costs`;
  const payload = {
    ownerId: uid,
    batchId,
    date: assertValidIsoDate(input.date, 'Expense Date'),
    category: input.category,
    supplier: clampString(input.supplier, VALIDATION_LIMITS.SUPPLIER_MAX),
    description: clampString(input.description, VALIDATION_LIMITS.DESCRIPTION_MAX),
    quantity: Math.max(0.01, Number(input.quantity) || 1),
    unit: clampString(input.unit, VALIDATION_LIMITS.UNIT_MAX),
    currency: input.currency,
    amount: Math.max(0, Number(input.amount) || 0),
    method: input.method,
    status: input.status,
  };

  try {
    if (existingId) {
      const { ownerId: _o, batchId: _b, ...editableFields } = payload;
      await updateDoc(doc(db, path, existingId), {
        ...editableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await addDoc(collection(db, path), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCostRecord(batchId: string, costId: string): Promise<void> {
  const path = `batches/${batchId}/costs/${costId}`;
  try {
    await deleteDoc(doc(db, `batches/${batchId}/costs`, costId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAdvisorySnapshot(
  batchId: string,
  focus: AdvisorFocus,
  report: StructuredAdvisoryResponse,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in required.');
  const path = `batches/${batchId}/advisories`;
  try {
    await addDoc(collection(db, path), {
      ownerId: uid,
      batchId,
      focus,
      executiveSummary: clampString(report.executiveSummary, 2500),
      fxRisks: Array.isArray(report.fxRisks) ? report.fxRisks.slice(0, 15) : [],
      benchmarkGuidance: Array.isArray(report.benchmarkGuidance) ? report.benchmarkGuidance.slice(0, 15) : [],
      broilerStrategies: Array.isArray(report.broilerStrategies) ? report.broilerStrategies.slice(0, 15) : [],
      businessIdeas: Array.isArray(report.businessIdeas) ? report.businessIdeas.slice(0, 15) : [],
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function seedSampleBatch(): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in required.');

  const batchRef = doc(collection(db, 'batches'));
  const batchId = batchRef.id;
  const wb = writeBatch(db);

  const offsetIso = (daysAgo: number): string => {
    const d = new Date(Date.now() - daysAgo * 86400000);
    return d.toISOString().slice(0, 10);
  };

  try {
    await setDoc(batchRef, {
      ownerId: uid,
      batchCode: 'BR-2026-H1',
      houseName: 'House 1 — North Brooder',
      breed: 'Ross 308',
      startDate: offsetIso(42),
      targetSaleDate: offsetIso(0),
      initialChicks: 1000,
      chickCostUsd: 880,
      chickCostZig: 0,
      targetWeightKg: 2.55,
      status: 'harvesting',
      notes: 'Full 6-week (42-day) grow-out cycle; starter, grower, and finisher phases completed with market harvest underway.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `batches/${batchId}`);
  }

  const sampleLogs = [
    { daysAgo: 41, dayAge: 1, mort: 3, culls: 1, feedKg: 15, feedType: 'Starter Crumble', wt: 56, water: 36, tMin: 31.0, tMax: 33.2, notes: 'Good crop fill at 24h check.' },
    { daysAgo: 35, dayAge: 7, mort: 4, culls: 1, feedKg: 34, feedType: 'Starter Crumble', wt: 184, water: 72, tMin: 28.5, tMax: 31.0, notes: 'Week 1 complete; Newcastle/IB spray done.' },
    { daysAgo: 28, dayAge: 14, mort: 2, culls: 0, feedKg: 62, feedType: 'Starter Crumble', wt: 465, water: 130, tMin: 25.0, tMax: 28.0, notes: 'Week 2 complete; Gumboro booster via drinker lines.' },
    { daysAgo: 21, dayAge: 21, mort: 5, culls: 2, feedKg: 106, feedType: 'Grower Pellet', wt: 905, water: 215, tMin: 22.0, tMax: 26.5, notes: 'Week 3 transition to Grower Pellet; adjusted east curtain height.' },
    { daysAgo: 14, dayAge: 28, mort: 4, culls: 1, feedKg: 148, feedType: 'Finisher Pellet', wt: 1445, water: 295, tMin: 21.5, tMax: 27.0, notes: 'Week 4 transition to Finisher Pellet.' },
    { daysAgo: 7, dayAge: 35, mort: 5, culls: 1, feedKg: 182, feedType: 'Finisher Pellet', wt: 2040, water: 360, tMin: 21.0, tMax: 26.5, notes: 'Week 5 flock uniformity strong; early heavy birds selected.' },
    { daysAgo: 0, dayAge: 42, mort: 4, culls: 1, feedKg: 196, feedType: 'Finisher Pellet', wt: 2590, water: 390, tMin: 21.0, tMax: 27.0, notes: 'Week 6 maturity reached; main live and dressed harvest underway.' },
  ];

  for (const row of sampleLogs) {
    const logRef = doc(collection(db, `batches/${batchId}/dailyLogs`));
    wb.set(logRef, {
      ownerId: uid,
      batchId,
      date: offsetIso(row.daysAgo),
      dayAge: row.dayAge,
      mortalityCount: row.mort,
      cullsCount: row.culls,
      feedGivenKg: row.feedKg,
      feedType: row.feedType,
      avgWeightGrams: row.wt,
      waterLiters: row.water,
      tempMinC: row.tMin,
      tempMaxC: row.tMax,
      notes: row.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const sampleSales = [
    {
      daysAgo: 1,
      buyer: 'Mbare Wholesale Fresh',
      form: 'Live',
      birds: 180,
      wt: 459,
      currency: 'USD',
      due: 1260,
      paid: 1260,
      method: 'Cash',
      dueDaysAgo: 1,
      status: 'Paid',
      notes: 'Week 6 live-weight cash pickup at $7.00/bird',
    },
    {
      daysAgo: 2,
      buyer: 'Highfield Family Butchery',
      form: 'Dressed',
      birds: 120,
      wt: 228,
      currency: 'ZiG',
      due: 26400,
      paid: 12000,
      method: 'Bank Transfer',
      dueDaysAgo: -5,
      status: 'Partial',
      notes: 'Balance cleared via ZiG RTGS within 5 days',
    },
    {
      daysAgo: 8,
      buyer: 'Savanna Catering Lodge',
      form: 'Dressed',
      birds: 80,
      wt: 148,
      currency: 'ZiG',
      due: 17600,
      paid: 0,
      method: 'Credit',
      dueDaysAgo: 2,
      status: 'Overdue',
      notes: 'Invoice past due date — follow up for USD or immediate ZiG settlement',
    },
  ];

  for (const s of sampleSales) {
    const saleRef = doc(collection(db, `batches/${batchId}/sales`));
    wb.set(saleRef, {
      ownerId: uid,
      batchId,
      date: offsetIso(s.daysAgo),
      buyer: s.buyer,
      form: s.form,
      birds: s.birds,
      totalWeightKg: s.wt,
      currency: s.currency,
      totalDue: s.due,
      paid: s.paid,
      method: s.method,
      balance: Number((s.due - s.paid).toFixed(2)),
      dueDate: offsetIso(s.dueDaysAgo),
      status: s.status,
      notes: s.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const sampleCosts = [
    { daysAgo: 42, cat: 'Starter Feed', supplier: 'Profeeds Depot', desc: '16 x 50kg Starter Crumble', qty: 16, unit: '50kg bags', cur: 'USD', amt: 544, method: 'Cash', status: 'Paid' },
    { daysAgo: 24, cat: 'Grower Feed', supplier: 'National Foods', desc: '28 x 50kg Grower Pellet', qty: 28, unit: '50kg bags', cur: 'USD', amt: 896, method: 'Bank Transfer', status: 'Paid' },
    { daysAgo: 14, cat: 'Finisher Feed', supplier: 'Profeeds Depot', desc: '36 x 50kg Finisher Pellet', qty: 36, unit: '50kg bags', cur: 'USD', amt: 1116, method: 'Cash', status: 'Paid' },
    { daysAgo: 35, cat: 'Vaccines & Vet', supplier: 'Agrivet Hub', desc: 'Newcastle, Gumboro & Stress Pack', qty: 4, unit: 'vials', cur: 'ZiG', amt: 2150, method: 'EcoCash', status: 'Paid' },
    { daysAgo: 20, cat: 'Heating & Bedding', supplier: 'Msasa Wood Shavings', desc: 'Sawdust bales & LP gas refill', qty: 14, unit: 'units', cur: 'ZiG', amt: 3600, method: 'ZiG Swipe', status: 'Paid' },
  ];

  for (const c of sampleCosts) {
    const costRef = doc(collection(db, `batches/${batchId}/costs`));
    wb.set(costRef, {
      ownerId: uid,
      batchId,
      date: offsetIso(c.daysAgo),
      category: c.cat,
      supplier: c.supplier,
      description: c.desc,
      quantity: c.qty,
      unit: c.unit,
      currency: c.cur,
      amount: c.amt,
      method: c.method,
      status: c.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await wb.commit();
    return batchId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `batches/${batchId}`);
  }
}
