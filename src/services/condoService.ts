import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  db,
  handleFirestoreError,
} from '../lib/firebase';
import {
  LIMITS,
  clampString,
  computeUnitPaymentStatus,
  isValidId,
  safeHttpsUrl,
  todayIsoDate,
  unitIdFromNumber,
  type AuditEntityType,
  type AuditLog,
  type Campaign,
  type CondoSettings,
  type CurrencyCode,
  type Expense,
  type ExpenseCategory,
  type LangCode,
  type LotClaim,
  type NotificationItem,
  type Payment,
  type PaymentMethod,
  type TreasurySummary,
  type Unit,
  type UnitStatus,
  type UserProfile,
} from '../types/condo';

function genId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function receiptNum(): string {
  const y = new Date().getFullYear();
  const tail = String(Math.floor(10000 + Math.random() * 89999));
  return `REC-${y}-${tail}`;
}

export async function isEmailSyndic(email?: string | null, uid?: string | null): Promise<boolean> {
  if (!email || !uid) return false;
  if (email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) return true;
  try {
    const adminDoc = await getDoc(doc(db, 'admins', uid));
    return adminDoc.exists();
  } catch {
    return false;
  }
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string,
  emailVerified: boolean
): Promise<UserProfile> {
  const ref = doc(db, 'users', uid);
  const syndic = emailVerified && (await isEmailSyndic(email, uid));
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      if (syndic && data.role !== 'syndic') {
        await updateDoc(ref, {
          role: 'syndic',
          updatedAt: serverTimestamp(),
        });
        return { ...data, role: 'syndic' };
      }
      return data;
    }

    const profile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
      uid,
      displayName: clampString(displayName || email.split('@')[0] || 'Copropriétaire', LIMITS.NAME_MAX),
      email: clampString(email, LIMITS.EMAIL_MAX),
      phone: '',
      role: syndic ? 'syndic' : 'voisin',
      lotNumber: 0,
      preferredLang: 'fr',
    };
    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const created = await getDoc(ref);
    return created.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserLang(uid: string, preferredLang: LangCode): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferredLang,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function loadSettings(): Promise<CondoSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'condo'));
    return snap.exists() ? (snap.data() as CondoSettings) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'settings/condo');
  }
}

export async function saveSettings(
  actor: { uid: string; email: string },
  settings: Partial<CondoSettings>
): Promise<void> {
  try {
    const existing = await loadSettings();
    const next: Omit<CondoSettings, 'updatedAt'> = {
      name: clampString(settings.name ?? existing?.name ?? 'Résidence Les Oliviers', LIMITS.NAME_MAX),
      address: clampString(settings.address ?? existing?.address ?? '', LIMITS.ADDRESS_MAX),
      currency: (settings.currency ?? existing?.currency ?? 'DA') as CurrencyCode,
      totalUnits: 40,
      syndicName: clampString(settings.syndicName ?? existing?.syndicName ?? '', LIMITS.NAME_MAX),
      bankName: clampString(settings.bankName ?? existing?.bankName ?? '', LIMITS.NAME_MAX),
      iban: clampString(settings.iban ?? existing?.iban ?? '', 80),
      defaultAmount: Math.max(0, Number(settings.defaultAmount ?? existing?.defaultAmount ?? 3000)),
      initialized: true,
    };
    await setDoc(doc(db, 'settings', 'condo'), {
      ...next,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(actor, 'update_settings', 'settings', 'condo', `Mise à jour des paramètres (${next.name})`, 0);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/condo');
  }
}

export async function loadTreasurySummary(): Promise<TreasurySummary | null> {
  try {
    const snap = await getDoc(doc(db, 'treasury', 'summary'));
    return snap.exists() ? (snap.data() as TreasurySummary) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'treasury/summary');
  }
}

export async function loadSyndicData() {
  try {
    const [
      settingsSnap,
      treasurySnap,
      unitsSnap,
      campaignsSnap,
      statusesSnap,
      paymentsSnap,
      expensesSnap,
      notifsSnap,
      logsSnap,
      claimsSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'settings', 'condo')),
      getDoc(doc(db, 'treasury', 'summary')),
      getDocs(query(collection(db, 'units'), limit(50))),
      getDocs(query(collection(db, 'campaigns'), limit(50))),
      getDocs(query(collection(db, 'unitStatuses'), limit(400))),
      getDocs(query(collection(db, 'payments'), limit(300))),
      getDocs(query(collection(db, 'expenses'), limit(300))),
      getDocs(query(collection(db, 'notifications'), limit(100))),
      getDocs(query(collection(db, 'auditLogs'), limit(120))),
      getDocs(query(collection(db, 'lotClaims'), limit(100))),
    ]);

    const units = unitsSnap.docs
      .map((d) => d.data() as Unit)
      .sort((a, b) => a.lotNumber - b.lotNumber);
    const campaigns = campaignsSnap.docs
      .map((d) => d.data() as Campaign)
      .sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || ''));
    const unitStatuses = statusesSnap.docs.map((d) => d.data() as UnitStatus);
    const payments = paymentsSnap.docs
      .map((d) => d.data() as Payment)
      .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
    const expenses = expensesSnap.docs
      .map((d) => d.data() as Expense)
      .sort((a, b) => (b.expenseDate || '').localeCompare(a.expenseDate || ''));
    const notifications = notifsSnap.docs
      .map((d) => d.data() as NotificationItem)
      .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
    const auditLogs = logsSnap.docs
      .map((d) => d.data() as AuditLog)
      .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
    const lotClaims = claimsSnap.docs
      .map((d) => d.data() as LotClaim)
      .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));

    return {
      settings: settingsSnap.exists() ? (settingsSnap.data() as CondoSettings) : null,
      treasury: treasurySnap.exists() ? (treasurySnap.data() as TreasurySummary) : null,
      units,
      campaigns,
      unitStatuses,
      payments,
      expenses,
      notifications,
      auditLogs,
      lotClaims,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'syndic_dashboard');
  }
}

export async function loadResidentData(uid: string) {
  try {
    const [
      settingsSnap,
      treasurySnap,
      myUnitsSnap,
      campaignsSnap,
      myStatusesSnap,
      myPaymentsSnap,
      expensesSnap,
      notifsSnap,
      myClaimsSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'settings', 'condo')),
      getDoc(doc(db, 'treasury', 'summary')),
      getDocs(query(collection(db, 'units'), where('ownerUid', '==', uid), limit(5))),
      getDocs(
        query(collection(db, 'campaigns'), where('status', 'in', ['active', 'closed']), limit(30))
      ),
      getDocs(query(collection(db, 'unitStatuses'), where('ownerUid', '==', uid), limit(40))),
      getDocs(query(collection(db, 'payments'), where('payerUid', '==', uid), limit(100))),
      getDocs(
        query(collection(db, 'expenses'), where('visibility', '==', 'public'), limit(200))
      ),
      getDocs(
        query(collection(db, 'notifications'), where('targetUid', 'in', [uid, 'all']), limit(60))
      ),
      getDocs(query(collection(db, 'lotClaims'), where('uid', '==', uid), limit(10))),
    ]);

    return {
      settings: settingsSnap.exists() ? (settingsSnap.data() as CondoSettings) : null,
      treasury: treasurySnap.exists() ? (treasurySnap.data() as TreasurySummary) : null,
      myUnit: myUnitsSnap.empty ? null : (myUnitsSnap.docs[0].data() as Unit),
      campaigns: campaignsSnap.docs
        .map((d) => d.data() as Campaign)
        .sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || '')),
      myStatuses: myStatusesSnap.docs.map((d) => d.data() as UnitStatus),
      myPayments: myPaymentsSnap.docs
        .map((d) => d.data() as Payment)
        .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '')),
      expenses: expensesSnap.docs
        .map((d) => d.data() as Expense)
        .sort((a, b) => (b.expenseDate || '').localeCompare(a.expenseDate || '')),
      notifications: notifsSnap.docs
        .map((d) => d.data() as NotificationItem)
        .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0)),
      myClaims: myClaimsSnap.docs
        .map((d) => d.data() as LotClaim)
        .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0)),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'resident_portal');
  }
}

async function appendAuditLog(
  actor: { uid: string; email: string },
  action: string,
  entityType: AuditEntityType,
  entityId: string,
  summary: string,
  amount: number
): Promise<void> {
  const logId = genId('log');
  await setDoc(doc(db, 'auditLogs', logId), {
    logId,
    action: clampString(action, 80),
    entityType,
    entityId: isValidId(entityId) ? entityId : 'system',
    actorUid: actor.uid,
    actorEmail: clampString(actor.email, LIMITS.EMAIL_MAX),
    summary: clampString(summary, 400),
    amount: Math.max(0, Number(amount) || 0),
    createdAt: serverTimestamp(),
  });
}

export async function recomputeTreasurySummary(): Promise<void> {
  try {
    const [campaignsSnap, paymentsSnap, expensesSnap, statusesSnap] = await Promise.all([
      getDocs(query(collection(db, 'campaigns'), limit(50))),
      getDocs(query(collection(db, 'payments'), limit(300))),
      getDocs(query(collection(db, 'expenses'), limit(300))),
      getDocs(query(collection(db, 'unitStatuses'), limit(400))),
    ]);

    const campaigns = campaignsSnap.docs.map((d) => d.data() as Campaign);
    const active =
      campaigns.find((c) => c.status === 'active') ||
      campaigns.sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || ''))[0];

    const totalCollected = paymentsSnap.docs
      .map((d) => d.data() as Payment)
      .filter((p) => p.status === 'validated')
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

    const totalSpent = expensesSnap.docs
      .map((d) => d.data() as Expense)
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

    const activeStatuses = active
      ? statusesSnap.docs
          .map((d) => d.data() as UnitStatus)
          .filter((s) => s.campaignId === active.campaignId)
      : [];

    const paidCount = activeStatuses.filter((s) => s.status === 'paid').length;
    const partialCount = activeStatuses.filter((s) => s.status === 'partial').length;
    const pendingCount = activeStatuses.filter((s) => s.status === 'pending').length;
    const overdueCount = activeStatuses.filter((s) => s.status === 'overdue').length;
    const totalExpected = active ? active.amountPerUnit * 40 : 0;

    await setDoc(doc(db, 'treasury', 'summary'), {
      totalCollected,
      totalSpent,
      netBalance: totalCollected - totalSpent,
      totalExpected,
      paidCount,
      partialCount,
      pendingCount,
      overdueCount,
      totalUnits: 40,
      activeCampaignId: active?.campaignId ?? '',
      activeCampaignTitle: active?.title ?? '',
      activeCampaignDueDate: active?.dueDate ?? '',
      activeCampaignAmount: active?.amountPerUnit ?? 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'treasury/summary');
  }
}

const SAMPLE_NEIGHBOR_NAMES = [
  'Karim Benali', 'Amina Boudiaf', 'Youssef Mansouri', 'Nadia Haddad', 'Sofiane Khelifi',
  'Salima Merabet', 'Rachid Toumi', 'Meriem Zerrouki', 'Mourad Saidi', 'Fatima Chergui',
  'Tarek Rahmani', 'Houda Benmoussa', 'Kamel Belkacem', 'Lina Ferhat', 'Bilal Djebbar',
  'Kenza Amrani', 'Nabil Hamidi', 'Sabrina Meziane', 'Omar Larbi', 'Imane Bouaziz',
  'Hicham Guendouz', 'Djamila Slimani', 'Farid Bendaho', 'Rania Tahri', 'Walid Khalfallah',
  'Samia Ouali', 'Adel Boukhelifa', 'Yasmine Kaci', 'Mehdi Sellami', 'Asma Rezzoug',
  'Zaki Boukhalfa', 'Siham Chikhi', 'Riyad Bencherif', 'Nawel Madani', 'Amine Mokhtari',
  'Chaima Brahimi', 'Hakim Aouad', 'Soraya Benyahia', 'Reda Khettab', 'Malika Seddiki',
];

export async function initializeCondo(
  actor: { uid: string; email: string; displayName: string },
  withDemoData: boolean
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const defaultAmount = 5000;
    const campaignId = 'camp_2026_t4';
    const dueDate = '2026-12-31';

    batch.set(doc(db, 'settings', 'condo'), {
      name: 'Résidence Les Oliviers',
      address: '14 Rue des Jardins, Bloc A & B',
      currency: 'DA',
      totalUnits: 40,
      syndicName: clampString(actor.displayName || 'Gestionnaire Syndic', LIMITS.NAME_MAX),
      bankName: 'BNA Agence Centrale',
      iban: '001 00412 0300048192 45',
      defaultAmount,
      initialized: true,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'campaigns', campaignId), {
      campaignId,
      title: 'Cotisation Trimestrielle — T4 2026',
      description:
        'Couverture des charges communes : entretien ascenseurs, éclairage des paliers, nettoyage, sécurité et réserve travaux.',
      amountPerUnit: defaultAmount,
      dueDate,
      status: 'active',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    let totalCollected = 0;
    let paidCount = 0;
    let partialCount = 0;
    let pendingCount = 0;
    let overdueCount = 0;

    for (let i = 1; i <= 40; i++) {
      const unitId = unitIdFromNumber(i);
      const building = i <= 20 ? 'Bloc A' : 'Bloc B';
      const floorNum = Math.floor(((i - 1) % 20) / 4);
      const floor = floorNum === 0 ? 'RDC' : `${floorNum}e étage`;
      const name = withDemoData ? SAMPLE_NEIGHBOR_NAMES[i - 1] : `Voisin Lot ${i}`;
      const email = withDemoData
        ? `lot${String(i).padStart(2, '0')}@residence40.dz`
        : '';
      const phone = withDemoData
        ? `0550 ${String(10 + i).padStart(2, '0')} ${String(20 + (i % 70)).padStart(2, '0')} ${String(30 + ((i * 3) % 60)).padStart(2, '0')}`
        : '';

      batch.set(doc(db, 'units', unitId), {
        unitId,
        lotNumber: i,
        ownerName: name,
        email,
        phone,
        building,
        floor,
        surfaceM2: 85 + (i % 4) * 15,
        ownerUid: '',
        updatedAt: serverTimestamp(),
      });

      let paid = 0;
      let status: 'paid' | 'partial' | 'pending' | 'overdue' = 'pending';
      let lastDate = '';
      let method: PaymentMethod = i % 3 === 0 ? 'transfer' : i % 5 === 0 ? 'check' : 'cash';

      if (withDemoData) {
        if (i <= 26) {
          paid = defaultAmount;
          status = 'paid';
          const day = String(1 + ((i * 2) % 26)).padStart(2, '0');
          lastDate = `2026-12-${day}`;
          paidCount++;
        } else if (i <= 32) {
          paid = i % 2 === 0 ? 2500 : 3000;
          status = 'partial';
          const day = String(10 + (i % 15)).padStart(2, '0');
          lastDate = `2026-12-${day}`;
          partialCount++;
        } else if (i <= 36) {
          paid = 0;
          status = 'pending';
          pendingCount++;
        } else {
          paid = 0;
          status = 'overdue';
          overdueCount++;
        }
      } else {
        pendingCount++;
      }

      totalCollected += paid;

      const statusId = `${campaignId}_${unitId}`;
      batch.set(doc(db, 'unitStatuses', statusId), {
        statusId,
        campaignId,
        unitId,
        lotNumber: i,
        ownerUid: '',
        amountDue: defaultAmount,
        amountPaid: paid,
        status,
        lastPaymentDate: lastDate,
        reminderCount: status === 'overdue' ? 1 : 0,
        lastReminderAt: status === 'overdue' ? '2026-12-20' : '',
        updatedAt: serverTimestamp(),
      });

      if (withDemoData && paid > 0) {
        const paymentId = `pay_init_${String(i).padStart(2, '0')}`;
        batch.set(doc(db, 'payments', paymentId), {
          paymentId,
          campaignId,
          unitId,
          lotNumber: i,
          payerUid: '',
          payerName: name,
          amount: paid,
          paymentDate: lastDate,
          method,
          reference: method === 'transfer' ? `VIR-2026-${1000 + i}` : method === 'check' ? `CHQ-${4400 + i}` : '',
          proofUrl: '',
          status: 'validated',
          receiptNumber: `REC-2026-${String(i).padStart(4, '0')}`,
          notes: paid === defaultAmount ? 'Cotisation T4 2026 réglée.' : 'Versement partiel T4 2026.',
          createdBy: actor.uid,
          validatedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    let totalSpent = 0;
    if (withDemoData) {
      const demoExpenses: Array<{
        id: string;
        title: string;
        description: string;
        amount: number;
        date: string;
        category: ExpenseCategory;
        vendor: string;
        ref: string;
      }> = [
        {
          id: 'exp_01',
          title: 'Révision & maintenance ascenseur Bloc A',
          description: 'Contrôle des câbles, remplacement des capteurs de porte et graissage trimestriel.',
          amount: 24500,
          date: '2026-12-04',
          category: 'ascenseur',
          vendor: 'SARL LiftTech Maintenance',
          ref: 'FAC-2026-081',
        },
        {
          id: 'exp_02',
          title: 'Éclairage hall et détecteurs LED paliers',
          description: 'Remplacement de 14 ampoules LED et installation de 3 détecteurs de mouvement (Bloc A & B).',
          amount: 9800,
          date: '2026-12-09',
          category: 'eclairage',
          vendor: 'Électro Lumière',
          ref: 'FAC-2026-089',
        },
        {
          id: 'exp_03',
          title: "Produits d'entretien & nettoyage commun",
          description: 'Désinfectants, détergents sols, balais, sacs-poubelle et prestation de ménage mensuelle.',
          amount: 14200,
          date: '2026-12-12',
          category: 'entretien',
          vendor: 'Hygiène Pro Services',
          ref: 'FAC-2026-094',
        },
        {
          id: 'exp_04',
          title: 'Réparation fuite colonne eau sous-sol',
          description: "Intervention urgente plomberie : joint haute pression et vanne d'arrêt générale.",
          amount: 16500,
          date: '2026-12-18',
          category: 'plomberie',
          vendor: 'Eurl PlombExpress',
          ref: 'FAC-2026-102',
        },
        {
          id: 'exp_05',
          title: 'Entretien espaces verts & taille oliviers',
          description: "Taille saisonnière des arbustes de la cour intérieure et nettoyage des jardinières.",
          amount: 7500,
          date: '2026-12-22',
          category: 'jardinage',
          vendor: 'Pépinière El-Boustane',
          ref: 'REC-2026-019',
        },
      ];

      for (const e of demoExpenses) {
        totalSpent += e.amount;
        batch.set(doc(db, 'expenses', e.id), {
          expenseId: e.id,
          title: e.title,
          description: e.description,
          amount: e.amount,
          expenseDate: e.date,
          category: e.category,
          vendor: e.vendor,
          receiptRef: e.ref,
          receiptUrl: '',
          visibility: 'public',
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.set(doc(db, 'treasury', 'summary'), {
      totalCollected,
      totalSpent,
      netBalance: totalCollected - totalSpent,
      totalExpected: defaultAmount * 40,
      paidCount,
      partialCount,
      pendingCount,
      overdueCount,
      totalUnits: 40,
      activeCampaignId: campaignId,
      activeCampaignTitle: 'Cotisation Trimestrielle — T4 2026',
      activeCampaignDueDate: dueDate,
      activeCampaignAmount: defaultAmount,
      updatedAt: serverTimestamp(),
    });

    const notifId = genId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      notificationId: notifId,
      targetUid: 'all',
      targetLot: 0,
      type: 'campaign',
      title: 'Nouvel appel de fonds — T4 2026',
      message: `La cotisation trimestrielle est fixée à ${defaultAmount} DA par lot. Échéance : ${dueDate}.`,
      isRead: false,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });

    const logId = genId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      logId,
      action: 'init_condo',
      entityType: 'settings',
      entityId: 'condo',
      actorUid: actor.uid,
      actorEmail: clampString(actor.email, LIMITS.EMAIL_MAX),
      summary: withDemoData
        ? 'Initialisation des 40 lots avec jeu de démonstration.'
        : 'Initialisation de 40 lots vierges.',
      amount: totalCollected,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'init_condo');
  }
}

export async function createCampaign(
  actor: { uid: string; email: string },
  payload: { title: string; description: string; amountPerUnit: number; dueDate: string; makeActive: boolean },
  units: Unit[],
  existingCampaigns: Campaign[]
): Promise<void> {
  try {
    const campaignId = genId('camp');
    const batch = writeBatch(db);
    const amountPerUnit = Math.max(1, Number(payload.amountPerUnit));

    if (payload.makeActive) {
      for (const c of existingCampaigns) {
        if (c.status === 'active') {
          batch.update(doc(db, 'campaigns', c.campaignId), {
            status: 'closed',
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    batch.set(doc(db, 'campaigns', campaignId), {
      campaignId,
      title: clampString(payload.title, LIMITS.TITLE_MAX),
      description: clampString(payload.description, LIMITS.DESC_MAX),
      amountPerUnit,
      dueDate: payload.dueDate,
      status: payload.makeActive ? 'active' : 'draft',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const initStatus = payload.dueDate < todayIsoDate() ? 'overdue' : 'pending';
    for (let i = 1; i <= 40; i++) {
      const unitId = unitIdFromNumber(i);
      const u = units.find((item) => item.unitId === unitId);
      const statusId = `${campaignId}_${unitId}`;
      batch.set(doc(db, 'unitStatuses', statusId), {
        statusId,
        campaignId,
        unitId,
        lotNumber: i,
        ownerUid: u?.ownerUid ?? '',
        amountDue: amountPerUnit,
        amountPaid: 0,
        status: initStatus,
        lastPaymentDate: '',
        reminderCount: 0,
        lastReminderAt: '',
        updatedAt: serverTimestamp(),
      });
    }

    if (payload.makeActive) {
      const notifId = genId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUid: 'all',
        targetLot: 0,
        type: 'campaign',
        title: clampString(`Nouvel appel : ${payload.title}`, LIMITS.TITLE_MAX),
        message: clampString(
          `Montant : ${amountPerUnit} par lot. Échéance : ${payload.dueDate}. ${payload.description}`,
          800
        ),
        isRead: false,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await appendAuditLog(
      actor,
      'create_campaign',
      'campaign',
      campaignId,
      `Création de l'appel de fonds : ${payload.title}`,
      amountPerUnit * 40
    );
    await recomputeTreasurySummary();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'campaigns');
  }
}

export async function setCampaignStatus(
  actor: { uid: string; email: string },
  campaignId: string,
  status: 'active' | 'closed' | 'draft',
  existingCampaigns: Campaign[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (status === 'active') {
      for (const c of existingCampaigns) {
        if (c.status === 'active' && c.campaignId !== campaignId) {
          batch.update(doc(db, 'campaigns', c.campaignId), {
            status: 'closed',
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
    batch.update(doc(db, 'campaigns', campaignId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await appendAuditLog(actor, 'update_campaign', 'campaign', campaignId, `Statut campagne : ${status}`, 0);
    await recomputeTreasurySummary();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `campaigns/${campaignId}`);
  }
}

export async function updateUnitInfo(
  actor: { uid: string; email: string },
  unit: Unit,
  patch: Partial<Pick<Unit, 'ownerName' | 'email' | 'phone' | 'building' | 'floor' | 'surfaceM2' | 'ownerUid'>>
): Promise<void> {
  try {
    const updated = {
      unitId: unit.unitId,
      lotNumber: unit.lotNumber,
      ownerName: clampString(patch.ownerName ?? unit.ownerName, LIMITS.NAME_MAX) || `Voisin Lot ${unit.lotNumber}`,
      email: clampString(patch.email ?? unit.email, LIMITS.EMAIL_MAX),
      phone: clampString(patch.phone ?? unit.phone, LIMITS.PHONE_MAX),
      building: clampString(patch.building ?? unit.building, 40),
      floor: clampString(patch.floor ?? unit.floor, 40),
      surfaceM2: Math.max(0, Number(patch.surfaceM2 ?? unit.surfaceM2 ?? 0)),
      ownerUid: clampString(patch.ownerUid ?? unit.ownerUid, 128),
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, 'units', unit.unitId), updated);

    if (patch.ownerUid !== undefined && patch.ownerUid !== unit.ownerUid) {
      const statusesSnap = await getDocs(
        query(collection(db, 'unitStatuses'), where('unitId', '==', unit.unitId), limit(50))
      );
      const batch = writeBatch(db);
      for (const s of statusesSnap.docs) {
        batch.update(s.ref, {
          ownerUid: updated.ownerUid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await appendAuditLog(
      actor,
      'update_unit',
      'unit',
      unit.unitId,
      `Mise à jour fiche Lot #${unit.lotNumber} (${updated.ownerName})`,
      0
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `units/${unit.unitId}`);
  }
}

export async function recordSyndicPayment(
  actor: { uid: string; email: string },
  params: {
    campaign: Campaign;
    unit: Unit;
    currentStatus: UnitStatus;
    amount: number;
    paymentDate: string;
    method: PaymentMethod;
    reference: string;
    notes: string;
  }
): Promise<Payment> {
  try {
    const paymentId = genId('pay');
    const rec = receiptNum();
    const amount = Math.max(0.01, Number(params.amount));
    const newPaid = (Number(params.currentStatus.amountPaid) || 0) + amount;
    const newStatus = computeUnitPaymentStatus(
      newPaid,
      params.currentStatus.amountDue,
      params.campaign.dueDate
    );

    const paymentData = {
      paymentId,
      campaignId: params.campaign.campaignId,
      unitId: params.unit.unitId,
      lotNumber: params.unit.lotNumber,
      payerUid: params.unit.ownerUid || '',
      payerName: clampString(params.unit.ownerName, LIMITS.NAME_MAX),
      amount,
      paymentDate: params.paymentDate,
      method: params.method,
      reference: clampString(params.reference, LIMITS.REF_MAX),
      proofUrl: '',
      status: 'validated' as const,
      receiptNumber: rec,
      notes: clampString(params.notes, LIMITS.NOTES_MAX),
      createdBy: actor.uid,
      validatedBy: actor.uid,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'payments', paymentId), {
      ...paymentData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'unitStatuses', params.currentStatus.statusId), {
      amountPaid: newPaid,
      status: newStatus,
      lastPaymentDate: params.paymentDate,
      updatedAt: serverTimestamp(),
    });

    if (params.unit.ownerUid) {
      const notifId = genId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUid: params.unit.ownerUid,
        targetLot: params.unit.lotNumber,
        type: 'payment_confirmed',
        title: `Paiement validé — Reçu ${rec}`,
        message: `Votre versement de ${amount} pour le lot #${params.unit.lotNumber} a été enregistré (${params.paymentDate}).`,
        isRead: false,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await appendAuditLog(
      actor,
      'record_payment',
      'payment',
      paymentId,
      `Dépôt validé Lot #${params.unit.lotNumber} (${params.unit.ownerName}) · ${rec}`,
      amount
    );
    await recomputeTreasurySummary();

    return paymentData as Payment;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'payments');
  }
}

export async function validateResidentPayment(
  actor: { uid: string; email: string },
  payment: Payment,
  campaign: Campaign,
  unitStatus: UnitStatus
): Promise<void> {
  try {
    const rec = payment.receiptNumber || receiptNum();
    const newPaid = (Number(unitStatus.amountPaid) || 0) + (Number(payment.amount) || 0);
    const newStatus = computeUnitPaymentStatus(newPaid, unitStatus.amountDue, campaign.dueDate);

    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', payment.paymentId), {
      status: 'validated',
      receiptNumber: rec,
      validatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'unitStatuses', unitStatus.statusId), {
      amountPaid: newPaid,
      status: newStatus,
      lastPaymentDate: payment.paymentDate,
      updatedAt: serverTimestamp(),
    });
    if (payment.payerUid) {
      const notifId = genId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUid: payment.payerUid,
        targetLot: payment.lotNumber,
        type: 'payment_confirmed',
        title: `Paiement confirmé — Reçu ${rec}`,
        message: `Votre paiement déclaré de ${payment.amount} pour le lot #${payment.lotNumber} est validé.`,
        isRead: false,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await appendAuditLog(
      actor,
      'validate_payment',
      'payment',
      payment.paymentId,
      `Validation déclaration Lot #${payment.lotNumber} · Reçu ${rec}`,
      payment.amount
    );
    await recomputeTreasurySummary();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.paymentId}`);
  }
}

export async function rejectResidentPayment(
  actor: { uid: string; email: string },
  payment: Payment,
  reason: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', payment.paymentId), {
      status: 'rejected',
      validatedBy: actor.uid,
      notes: clampString(reason || payment.notes, LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
    if (payment.payerUid) {
      const notifId = genId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUid: payment.payerUid,
        targetLot: payment.lotNumber,
        type: 'payment_rejected',
        title: `Déclaration refusée — Lot #${payment.lotNumber}`,
        message: clampString(reason || 'Veuillez vérifier le justificatif ou contacter le syndic.', 800),
        isRead: false,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await appendAuditLog(
      actor,
      'reject_payment',
      'payment',
      payment.paymentId,
      `Refus déclaration Lot #${payment.lotNumber}`,
      payment.amount
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.paymentId}`);
  }
}

export async function declareResidentPayment(
  user: { uid: string; displayName: string },
  unit: Unit,
  campaignId: string,
  params: {
    amount: number;
    paymentDate: string;
    method: PaymentMethod;
    reference: string;
    proofUrl: string;
    notes: string;
  }
): Promise<void> {
  try {
    const paymentId = genId('pay');
    await setDoc(doc(db, 'payments', paymentId), {
      paymentId,
      campaignId,
      unitId: unit.unitId,
      lotNumber: unit.lotNumber,
      payerUid: user.uid,
      payerName: clampString(unit.ownerName || user.displayName, LIMITS.NAME_MAX),
      amount: Math.max(0.01, Number(params.amount)),
      paymentDate: params.paymentDate,
      method: params.method,
      reference: clampString(params.reference, LIMITS.REF_MAX),
      proofUrl: safeHttpsUrl(params.proofUrl),
      status: 'pending_validation',
      receiptNumber: '',
      notes: clampString(params.notes, LIMITS.NOTES_MAX),
      createdBy: user.uid,
      validatedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'payments');
  }
}

export async function saveExpense(
  actor: { uid: string; email: string },
  payload: {
    expenseId?: string;
    title: string;
    description: string;
    amount: number;
    expenseDate: string;
    category: ExpenseCategory;
    vendor: string;
    receiptRef: string;
    receiptUrl: string;
  },
  isEdit: boolean
): Promise<void> {
  try {
    const expenseId = isEdit && payload.expenseId ? payload.expenseId : genId('exp');
    const amount = Math.max(0.01, Number(payload.amount));

    if (isEdit) {
      await updateDoc(doc(db, 'expenses', expenseId), {
        title: clampString(payload.title, LIMITS.EXPENSE_TITLE_MAX),
        description: clampString(payload.description, LIMITS.EXPENSE_DESC_MAX),
        amount,
        expenseDate: payload.expenseDate,
        category: payload.category,
        vendor: clampString(payload.vendor, LIMITS.VENDOR_MAX),
        receiptRef: clampString(payload.receiptRef, LIMITS.REF_MAX),
        receiptUrl: safeHttpsUrl(payload.receiptUrl),
        visibility: 'public',
        updatedAt: serverTimestamp(),
      });
      await appendAuditLog(
        actor,
        'update_expense',
        'expense',
        expenseId,
        `Modification dépense : ${payload.title}`,
        amount
      );
    } else {
      const batch = writeBatch(db);
      batch.set(doc(db, 'expenses', expenseId), {
        expenseId,
        title: clampString(payload.title, LIMITS.EXPENSE_TITLE_MAX),
        description: clampString(payload.description, LIMITS.EXPENSE_DESC_MAX),
        amount,
        expenseDate: payload.expenseDate,
        category: payload.category,
        vendor: clampString(payload.vendor, LIMITS.VENDOR_MAX),
        receiptRef: clampString(payload.receiptRef, LIMITS.REF_MAX),
        receiptUrl: safeHttpsUrl(payload.receiptUrl),
        visibility: 'public',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const notifId = genId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUid: 'all',
        targetLot: 0,
        type: 'expense',
        title: clampString(`Nouvelle dépense : ${payload.title}`, LIMITS.TITLE_MAX),
        message: clampString(
          `Montant : ${amount} — Date : ${payload.expenseDate}. ${payload.description}`,
          800
        ),
        isRead: false,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      await appendAuditLog(
        actor,
        'create_expense',
        'expense',
        expenseId,
        `Nouvelle dépense : ${payload.title}`,
        amount
      );
    }

    await recomputeTreasurySummary();
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, 'expenses');
  }
}

export async function removeExpense(
  actor: { uid: string; email: string },
  expense: Expense
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'expenses', expense.expenseId));
    await appendAuditLog(
      actor,
      'delete_expense',
      'expense',
      expense.expenseId,
      `Suppression dépense : ${expense.title}`,
      expense.amount
    );
    await recomputeTreasurySummary();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${expense.expenseId}`);
  }
}

export async function sendReminders(
  actor: { uid: string; email: string },
  targets: Array<{ unit: Unit; status: UnitStatus }>,
  title: string,
  message: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const today = todayIsoDate();

    for (const t of targets) {
      batch.update(doc(db, 'unitStatuses', t.status.statusId), {
        reminderCount: (t.status.reminderCount || 0) + 1,
        lastReminderAt: today,
        updatedAt: serverTimestamp(),
      });
      if (t.unit.ownerUid) {
        const notifId = genId('notif');
        batch.set(doc(db, 'notifications', notifId), {
          notificationId: notifId,
          targetUid: t.unit.ownerUid,
          targetLot: t.unit.lotNumber,
          type: 'reminder',
          title: clampString(title, LIMITS.TITLE_MAX),
          message: clampString(message, 800),
          isRead: false,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    await appendAuditLog(
      actor,
      'send_reminders',
      'notification',
      'reminders_batch',
      `Rappel envoyé à ${targets.length} voisin(s) (${targets.map((t) => `#${t.unit.lotNumber}`).slice(0, 12).join(', ')})`,
      0
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { isRead: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function submitLotClaim(
  user: { uid: string; email: string; displayName: string },
  lotNumber: number,
  phone: string,
  note: string
): Promise<void> {
  try {
    const claimId = genId('claim');
    const unitId = unitIdFromNumber(lotNumber);
    await setDoc(doc(db, 'lotClaims', claimId), {
      claimId,
      uid: user.uid,
      email: clampString(user.email, LIMITS.EMAIL_MAX),
      displayName: clampString(user.displayName || user.email.split('@')[0], LIMITS.NAME_MAX),
      phone: clampString(phone, LIMITS.PHONE_MAX),
      requestedLotNumber: lotNumber,
      unitId,
      note: clampString(note, 400),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'lotClaims');
  }
}

export async function reviewLotClaim(
  actor: { uid: string; email: string },
  claim: LotClaim,
  approve: boolean
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'lotClaims', claim.claimId), {
      status: approve ? 'approved' : 'rejected',
      updatedAt: serverTimestamp(),
    });

    if (approve) {
      batch.update(doc(db, 'units', claim.unitId), {
        ownerUid: claim.uid,
        ownerName: clampString(claim.displayName, LIMITS.NAME_MAX),
        email: clampString(claim.email, LIMITS.EMAIL_MAX),
        phone: clampString(claim.phone, LIMITS.PHONE_MAX),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', claim.uid), {
        lotNumber: claim.requestedLotNumber,
        phone: clampString(claim.phone, LIMITS.PHONE_MAX),
        updatedAt: serverTimestamp(),
      });

      const statusesSnap = await getDocs(
        query(collection(db, 'unitStatuses'), where('unitId', '==', claim.unitId), limit(50))
      );
      for (const s of statusesSnap.docs) {
        batch.update(s.ref, {
          ownerUid: claim.uid,
          updatedAt: serverTimestamp(),
        });
      }

      const notifId = genId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUid: claim.uid,
        targetLot: claim.requestedLotNumber,
        type: 'payment_confirmed',
        title: `Lot #${claim.requestedLotNumber} associé à votre compte`,
        message: 'Votre compte est désormais rattaché. Vous pouvez consulter vos cotisations et déclarer un paiement.',
        isRead: false,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await appendAuditLog(
      actor,
      approve ? 'approve_lot_claim' : 'reject_lot_claim',
      'lotClaim',
      claim.claimId,
      `${approve ? 'Validation' : 'Refus'} rattachement Lot #${claim.requestedLotNumber} (${claim.email})`,
      0
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `lotClaims/${claim.claimId}`);
  }
}
