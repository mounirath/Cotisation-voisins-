import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  reauthenticateWithCredential,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  type DocumentData,
  type QuerySnapshot,
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db } from '../lib/firebase';
import { compressImageToDataUrl } from '../utils/imageCompress';
import type { CurrencyCode, ExpenseCategory, PaymentUnitStatus } from '../types/condo';
import {
  computePostExpiresAt,
  getPostExpiryInfo,
  type AnnouncementCategory,
  type ChatAttachment,
  type ExpenseKind,
  type InboxContact,
  type OnlineUser,
  type PasswordResetRequest,
  type PlannedStatus,
  type PortalAnnouncement,
  type PortalAuditLog,
  type PortalCampaign,
  type PortalChatMessage,
  type PortalComment,
  type PortalExpense,
  type PortalInboxMessage,
  type PortalPayment,
  type PortalReaction,
  type PortalSettings,
  type PortalStateResponse,
  type PortalUnit,
  type PortalUnitStatus,
  type PortalUser,
  type ReactionType,
} from '../types/portal';

const ADMIN_EMAIL = 'admin54@copro54.app';
const PRESENCE_ONLINE_WINDOW_MS = 120_000;
const PRESENCE_HEARTBEAT_MS = 45_000;

let activePortalUser: PortalUser | null = null;
let cachedAdminUsername = 'admin54';

function parsePresenceOnline(docs: Array<{ data: () => DocumentData }>, self: PortalUser | null): OnlineUser[] {
  const now = Date.now();
  const byId = new Map<string, OnlineUser>();
  for (const d of docs) {
    const x = d.data();
    const id = String(x.actorId || '');
    if (!id) continue;
    const lastSeenMs =
      x.lastSeen instanceof Timestamp
        ? x.lastSeen.toMillis()
        : typeof x.lastSeen === 'string'
        ? Date.parse(x.lastSeen)
        : 0;
    if (!Number.isFinite(lastSeenMs) || now - lastSeenMs > PRESENCE_ONLINE_WINDOW_MS) continue;
    byId.set(id, {
      id,
      name: String(x.name || id).slice(0, 120),
      role: x.role === 'admin' ? 'admin' : 'tenant',
      lotNumber: Number(x.lotNumber || 0),
    });
  }
  if (self && !byId.has(self.id)) {
    byId.set(self.id, {
      id: self.id,
      name: self.name,
      role: self.role,
      lotNumber: self.lotNumber,
    });
  }
  return Array.from(byId.values()).sort((a, b) => {
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return a.lotNumber - b.lotNumber;
  });
}

async function touchPresence(user: PortalUser | null) {
  if (!user) return;
  try {
    await setDoc(doc(db, 'portalPresence', user.id), {
      actorId: user.id,
      name: String(user.name || (user.role === 'admin' ? 'Administration' : `Lot #${user.lotNumber}`)).slice(0, 120),
      role: user.role,
      lotNumber: Number(user.lotNumber || 0),
      lastSeen: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Presence heartbeat error:', err);
  }
}

async function clearPresence(user: PortalUser | null) {
  if (!user) return;
  try {
    await deleteDoc(doc(db, 'portalPresence', user.id));
  } catch {
    // Ignore cleanup errors on logout
  }
}

function padLot(n: number): string {
  return String(Math.max(1, Math.min(40, Math.floor(n)))).padStart(2, '0');
}

function unitIdFromLot(lot: number): string {
  return `lot_${padLot(lot)}`;
}

function tenantEmailFromLot(lot: number): string {
  return `lot${padLot(lot)}@copro54.app`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function createId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function normalizeAccessKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

async function sha256Hex(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(normalizeAccessKey(raw));
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function buildAccessKey(lotNumber: number): Promise<{ plainKey: string; keyHash: string; keyHint: string }> {
  const rnd = new Uint8Array(8);
  crypto.getRandomValues(rnd);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += KEY_ALPHABET[rnd[i] % KEY_ALPHABET.length];
  }
  const plainKey = `B54-${padLot(lotNumber)}-${code}`;
  const keyHash = await sha256Hex(plainKey);
  return {
    plainKey,
    keyHash,
    keyHint: `••••${code.slice(-4)}`,
  };
}

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const PASSWORD_SYMBOLS = '!@#$%&*?';
const ADMIN_PROVISIONED_KEY_HASH = '0'.repeat(64);
const SECONDARY_APP_NAME = 'admin-tenant-provisioning';

function buildTenantPassword(length = 10, includeSymbols = false): string {
  const safeLen = Math.max(8, Math.min(24, Math.floor(length)));
  const alphabet = includeSymbols ? PASSWORD_ALPHABET + PASSWORD_SYMBOLS : PASSWORD_ALPHABET;
  const rnd = new Uint8Array(safeLen);
  crypto.getRandomValues(rnd);
  let pwd = '';
  for (let i = 0; i < safeLen; i++) {
    pwd += alphabet[rnd[i] % alphabet.length];
  }
  return pwd;
}

async function getSecondaryAuth() {
  const existing = getApps().find((a) => a.name === SECONDARY_APP_NAME);
  const secondaryApp = existing ? getApp(SECONDARY_APP_NAME) : initializeApp(firebaseConfig, SECONDARY_APP_NAME);
  const secondaryAuth = getAuth(secondaryApp);
  await setPersistence(secondaryAuth, inMemoryPersistence);
  return secondaryAuth;
}

function safeHttpsUrl(raw?: string | null): string {
  if (!raw) return '';
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'https:') return u.toString().slice(0, 500);
    return '';
  } catch {
    return '';
  }
}

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function sanitizePostImageUrl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 240_000 && SAFE_IMAGE_DATA_URL_RE.test(trimmed)) return trimmed;
  return safeHttpsUrl(trimmed);
}

function sanitizeAttachment(att?: ChatAttachment | null): ChatAttachment | null {
  if (!att || !att.url) return null;
  const raw = att.url.trim();
  const isImage = att.type === 'image';
  if (isImage && raw.length <= 240_000 && SAFE_IMAGE_DATA_URL_RE.test(raw)) {
    return {
      type: 'image',
      url: raw,
      label: String(att.label || '').trim().slice(0, 200),
    };
  }
  const safe = safeHttpsUrl(raw);
  if (!safe) return null;
  return {
    type: isImage ? 'image' : 'link',
    url: safe,
    label: String(att.label || '').trim().slice(0, 200),
  };
}

function mapAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return new Error('FIREBASE_EMAIL_DISABLED');
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return new Error('Identifiant ou mot de passe incorrect.');
  }
  if (code === 'auth/email-already-in-use') {
    return new Error('Ce compte est déjà activé. Utilisez l’onglet « Se connecter ».');
  }
  if (code === 'auth/weak-password') {
    return new Error('Le mot de passe doit contenir au moins 6 caractères.');
  }
  if (code === 'auth/too-many-requests') {
    return new Error('Trop de tentatives. Patientez quelques instants et réessayez.');
  }
  return err instanceof Error ? err : new Error('Erreur d’authentification.');
}

function computeStatus(amountPaid: number, amountDue: number, dueDate: string): PaymentUnitStatus {
  if (amountDue <= 0) return 'paid';
  if (amountPaid >= amountDue) return 'paid';
  if (amountPaid > 0) return 'partial';
  if (dueDate && todayIso() > dueDate) return 'overdue';
  return 'pending';
}

async function addAudit(
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  amount = 0
) {
  const logId = createId('log');
  await setDoc(doc(db, 'portalAuditLogs', logId), {
    logId,
    action: action.slice(0, 80),
    entityType: entityType.slice(0, 40),
    entityId: entityId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96) || 'portal',
    actor: activePortalUser?.name || cachedAdminUsername || 'admin',
    summary: summary.slice(0, 400),
    amount: Math.max(0, Number(amount) || 0),
    createdAt: serverTimestamp(),
  });
}

async function ensurePortalSeeded(username: string) {
  const settingsRef = doc(db, 'portalSettings', 'condo');
  const existingSettings = await getDoc(settingsRef);
  if (existingSettings.exists()) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();
  const campId = 'camp_2026_q4';
  const dueDate = '2026-12-31';

  batch.set(doc(db, 'portalMeta', 'bootstrap'), {
    initialized: true,
    condoName: 'Résidence Bâtiment 54',
    adminUsername: username,
    updatedAt: now,
  });

  batch.set(settingsRef, {
    name: 'Résidence Bâtiment 54',
    address: 'Bâtiment 54 — 40 logements',
    currency: 'DA',
    totalUnits: 40,
    syndicName: 'Administration Bâtiment 54',
    bankName: 'CCP / Banque',
    iban: '',
    defaultAmount: 5000,
    updatedAt: now,
  });

  batch.set(doc(db, 'portalCampaigns', campId), {
    campaignId: campId,
    title: 'Cotisation Trimestrielle — Charges & Entretien',
    description: 'Entretien ascenseur, éclairage hall, nettoyage et fonds de travaux du bâtiment 54.',
    amountPerUnit: 5000,
    dueDate,
    status: 'active',
    createdAt: now,
  });

  for (let i = 1; i <= 40; i++) {
    const uid = unitIdFromLot(i);
    const floor = i <= 8 ? 'RDC' : `Étage ${Math.ceil((i - 8) / 8)}`;
    batch.set(doc(db, 'portalUnits', uid), {
      unitId: uid,
      lotNumber: i,
      ownerName: `Voisin Lot #${i}`,
      email: '',
      phone: '',
      building: 'Bât. 54',
      floor,
      surfaceM2: 85,
      hasPassword: false,
      updatedAt: now,
    });
    batch.set(doc(db, 'portalUnitStatuses', `${campId}_${uid}`), {
      statusId: `${campId}_${uid}`,
      campaignId: campId,
      unitId: uid,
      lotNumber: i,
      amountDue: 5000,
      amountPaid: 0,
      status: 'pending',
      lastPaymentDate: '',
      reminderCount: 0,
      lastReminderAt: '',
      updatedAt: now,
    });
  }

  batch.set(doc(db, 'portalExpenses', 'exp_done_1'), {
    expenseId: 'exp_done_1',
    kind: 'completed',
    plannedStatus: 'completed',
    title: 'Révision trimestrielle de l’ascenseur',
    description: 'Remplacement des capteurs de porte et graissage complet des câbles.',
    amount: 32000,
    expenseDate: todayIso(),
    category: 'ascenseur',
    vendor: 'Sotis Ascenseurs',
    receiptRef: 'FAC-2026-041',
    receiptUrl: '',
    priority: 'high',
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'portalExpenses', 'exp_plan_1'), {
    expenseId: 'exp_plan_1',
    kind: 'planned',
    plannedStatus: 'planned',
    title: 'Rénovation peinture cage d’escalier',
    description: 'Travaux futurs prévus : peinture lessivable du RDC au 4e étage.',
    amount: 85000,
    expenseDate: '2027-02-15',
    category: 'entretien',
    vendor: 'À sélectionner',
    receiptRef: 'DEVIS-2027-01',
    receiptUrl: '',
    priority: 'medium',
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'portalAnnouncements', 'ann_welcome'), {
    announcementId: 'ann_welcome',
    title: 'Bienvenue sur le portail du Bâtiment 54',
    content:
      'Consultez les dépenses des travaux accomplis, le budget des futurs travaux prévus et échangez directement avec vos voisins.',
    category: 'information',
    pinned: true,
    linkUrl: '',
    imageUrl: '',
    authorName: 'Administration Bâtiment 54',
    createdAt: now,
    updatedAt: now,
  });

  await batch.commit();
}

export const firebasePortalApi = {
  authStatus: async () => {
    try {
      const snap = await getDoc(doc(db, 'portalMeta', 'bootstrap'));
      if (snap.exists()) {
        const d = snap.data() as {
          initialized?: boolean;
          condoName?: string;
          adminUsername?: string;
          heroImageUrl?: string;
        };
        cachedAdminUsername = d.adminUsername || 'admin54';
        return {
          adminSetupRequired: !d.initialized,
          envOverrideActive: false,
          condoName: d.condoName || 'Résidence Bâtiment 54',
          heroImageUrl: safeHttpsUrl(d.heroImageUrl) || '',
        };
      }
      return {
        adminSetupRequired: true,
        envOverrideActive: false,
        condoName: 'Résidence Bâtiment 54',
        heroImageUrl: '',
      };
    } catch {
      return {
        adminSetupRequired: true,
        envOverrideActive: false,
        condoName: 'Résidence Bâtiment 54',
        heroImageUrl: '',
      };
    }
  },

  adminSetup: async (username: string, password: string) => {
    try {
      const cleanUser = username.trim().slice(0, 60) || 'admin54';
      const cred = await createUserWithEmailAndPassword(auth, ADMIN_EMAIL, password);
      await setDoc(doc(db, 'portalAdmins', cred.user.uid), {
        uid: cred.user.uid,
        username: cleanUser,
        createdAt: serverTimestamp(),
      });
      await ensurePortalSeeded(cleanUser);
      cachedAdminUsername = cleanUser;
      const user: PortalUser = {
        id: 'admin',
        role: 'admin',
        name: cleanUser,
        username: cleanUser,
        lotNumber: 0,
      };
      activePortalUser = user;
      const token = await cred.user.getIdToken();
      return { token, user };
    } catch (err) {
      throw mapAuthError(err);
    }
  },

  adminLogin: async (username: string, password: string) => {
    try {
      const cleanUser = username.trim().slice(0, 60);
      const metaSnap = await getDoc(doc(db, 'portalMeta', 'bootstrap'));
      const expectedName = metaSnap.exists()
        ? String((metaSnap.data() as { adminUsername?: string }).adminUsername || 'admin54')
        : 'admin54';
      if (
        cleanUser.toLowerCase() !== expectedName.toLowerCase() &&
        cleanUser.toLowerCase() !== 'admin54'
      ) {
        throw new Error('Identifiant ou mot de passe incorrect.');
      }
      const cred = await signInWithEmailAndPassword(auth, ADMIN_EMAIL, password);
      const adminRef = doc(db, 'portalAdmins', cred.user.uid);
      if (!(await getDoc(adminRef)).exists()) {
        await setDoc(adminRef, {
          uid: cred.user.uid,
          username: expectedName,
          createdAt: serverTimestamp(),
        });
      }
      await ensurePortalSeeded(expectedName);
      cachedAdminUsername = expectedName;
      const user: PortalUser = {
        id: 'admin',
        role: 'admin',
        name: expectedName,
        username: expectedName,
        lotNumber: 0,
      };
      activePortalUser = user;
      const token = await cred.user.getIdToken();
      return { token, user };
    } catch (err) {
      throw mapAuthError(err);
    }
  },

  updateAdminCredentials: async (currentPassword: string, newUsername: string, newPassword: string) => {
    const cu = auth.currentUser;
    if (!cu || !cu.email) throw new Error('Non authentifié.');
    try {
      const cred = EmailAuthProvider.credential(cu.email, currentPassword);
      await reauthenticateWithCredential(cu, cred);
      if (newPassword && newPassword.trim().length >= 6) {
        await updatePassword(cu, newPassword.trim());
      }
      const cleanName = newUsername.trim().slice(0, 60) || cachedAdminUsername;
      await setDoc(
        doc(db, 'portalMeta', 'bootstrap'),
        {
          initialized: true,
          condoName: 'Résidence Bâtiment 54',
          adminUsername: cleanName,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      cachedAdminUsername = cleanName;
      if (activePortalUser?.role === 'admin') {
        activePortalUser = { ...activePortalUser, name: cleanName, username: cleanName };
      }
      return { ok: true, username: cleanName };
    } catch (err) {
      throw mapAuthError(err);
    }
  },

  tenantRegister: async (payload: {
    lotNumber: number;
    fullName: string;
    phone: string;
    password: string;
    accessKey: string;
  }) => {
    const lot = Math.max(1, Math.min(40, Math.floor(payload.lotNumber)));
    const unitId = unitIdFromLot(lot);
    const email = tenantEmailFromLot(lot);
    const fullName = payload.fullName.trim().slice(0, 120) || `Voisin Lot #${lot}`;
    const rawKey = payload.accessKey.trim();
    if (!rawKey) {
      throw new Error('Veuillez saisir la clé d’accès remise par l’administration.');
    }
    const keyHash = await sha256Hex(rawKey);
    let createdUser: import('firebase/auth').User | null = null;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, payload.password);
      createdUser = cred.user;
      const claimRef = doc(db, 'portalKeyClaims', keyHash);
      const claimSnap = await getDoc(claimRef);
      if (!claimSnap.exists()) {
        throw new Error(`Clé d’accès invalide pour le lot #${lot}.`);
      }
      const claimData = claimSnap.data() as { unitId?: string; status?: string };
      if (claimData.unitId !== unitId) {
        throw new Error(`Cette clé d’accès n’appartient pas au lot #${lot}.`);
      }
      if (claimData.status !== 'active') {
        throw new Error(`Cette clé d’accès a déjà été utilisée ou révoquée.`);
      }

      const batch = writeBatch(db);
      const now = serverTimestamp();
      batch.set(doc(db, 'portalTenants', cred.user.uid), {
        uid: cred.user.uid,
        unitId,
        lotNumber: lot,
        fullName,
        email,
        keyHash,
        createdAt: now,
      });
      batch.update(claimRef, {
        status: 'used',
        usedAt: now,
      });
      batch.update(doc(db, 'portalUnits', unitId), {
        ownerName: fullName,
        phone: payload.phone.trim().slice(0, 40),
        hasPassword: true,
        updatedAt: now,
      });
      await batch.commit();

      const user: PortalUser = {
        id: unitId,
        role: 'tenant',
        name: fullName,
        lotNumber: lot,
      };
      activePortalUser = user;
      const token = await cred.user.getIdToken();
      return { token, user };
    } catch (err) {
      if (createdUser) {
        await createdUser.delete().catch(() => {});
        await signOut(auth).catch(() => {});
      }
      throw mapAuthError(err);
    }
  },

  tenantLogin: async (lotNumber: number, password: string) => {
    try {
      const lot = Math.max(1, Math.min(40, Math.floor(lotNumber)));
      const unitId = unitIdFromLot(lot);
      const email = tenantEmailFromLot(lot);
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const tRef = doc(db, 'portalTenants', cred.user.uid);
      let fullName = `Voisin Lot #${lot}`;
      const tSnap = await getDoc(tRef);
      if (tSnap.exists()) {
        fullName = String((tSnap.data() as { fullName?: string }).fullName || fullName);
      } else {
        await setDoc(tRef, {
          uid: cred.user.uid,
          unitId,
          lotNumber: lot,
          fullName,
          email,
          createdAt: serverTimestamp(),
        });
      }
      const user: PortalUser = {
        id: unitId,
        role: 'tenant',
        name: fullName,
        lotNumber: lot,
      };
      activePortalUser = user;
      const token = await cred.user.getIdToken();
      return { token, user };
    } catch (err) {
      throw mapAuthError(err);
    }
  },

  logout: async () => {
    const prev = activePortalUser;
    activePortalUser = null;
    await clearPresence(prev);
    await signOut(auth).catch(() => {});
  },

  requestPasswordReset: async (payload: { lotNumber: number; contact: string; note?: string }) => {
    const lot = Math.max(1, Math.min(40, Math.floor(payload.lotNumber)));
    const contact = String(payload.contact || '').trim().slice(0, 120);
    const note = String(payload.note || '').trim().slice(0, 300);
    if (contact.length < 3) {
      throw new Error('Veuillez indiquer votre nom ou numéro de téléphone.');
    }
    const unitId = unitIdFromLot(lot);
    try {
      await setDoc(doc(db, 'portalPasswordResets', unitId), {
        unitId,
        lotNumber: lot,
        contact,
        note,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      // Existing pending doc triggers permission-denied because update is disallowed
      if (code === 'permission-denied' || code === 'already-exists') {
        return { ok: true };
      }
      throw err;
    }
    return { ok: true };
  },

  getState: async (): Promise<PortalStateResponse> => {
    if (!activePortalUser) throw new Error('Non authentifié.');
    const isAdmin = activePortalUser.role === 'admin';

    const [settingsSnap, campaignsSnap, expensesSnap, annSnap] = await Promise.all([
      getDoc(doc(db, 'portalSettings', 'condo')),
      getDocs(query(collection(db, 'portalCampaigns'), orderBy('createdAt', 'desc'), limit(20))),
      getDocs(query(collection(db, 'portalExpenses'), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'portalAnnouncements'), orderBy('createdAt', 'desc'), limit(100))),
    ]);

    const rawSettings = settingsSnap.data() as Record<string, unknown> | undefined;
    const settings: PortalSettings = {
      name: String(rawSettings?.name || 'Résidence Bâtiment 54'),
      address: String(rawSettings?.address || ''),
      currency: (rawSettings?.currency as CurrencyCode) || 'DA',
      totalUnits: 40,
      syndicName: String(rawSettings?.syndicName || 'Administration Bâtiment 54'),
      bankName: String(rawSettings?.bankName || ''),
      iban: String(rawSettings?.iban || ''),
      defaultAmount: Number(rawSettings?.defaultAmount || 5000),
      heroImageUrl: safeHttpsUrl(String(rawSettings?.heroImageUrl || '')),
      updatedAt: tsToIso(rawSettings?.updatedAt),
    };

    const campaigns: PortalCampaign[] = campaignsSnap.docs.map((d) => {
      const x = d.data();
      return {
        campaignId: String(x.campaignId),
        title: String(x.title),
        description: String(x.description || ''),
        amountPerUnit: Number(x.amountPerUnit || 0),
        dueDate: String(x.dueDate || ''),
        status: (x.status as 'active' | 'closed' | 'draft') || 'active',
        createdAt: tsToIso(x.createdAt),
      };
    });

    const expenses: PortalExpense[] = expensesSnap.docs.map((d) => {
      const x = d.data();
      return {
        expenseId: String(x.expenseId),
        kind: x.kind === 'planned' ? 'planned' : 'completed',
        plannedStatus: (x.plannedStatus as PlannedStatus) || 'completed',
        title: String(x.title),
        description: String(x.description || ''),
        amount: Number(x.amount || 0),
        expenseDate: String(x.expenseDate || ''),
        category: (x.category as ExpenseCategory) || 'autre',
        vendor: String(x.vendor || ''),
        receiptRef: String(x.receiptRef || ''),
        receiptUrl: String(x.receiptUrl || ''),
        priority: (x.priority as 'low' | 'medium' | 'high') || 'medium',
        createdAt: tsToIso(x.createdAt),
        updatedAt: tsToIso(x.updatedAt),
      };
    });

    const rawAnnouncements: PortalAnnouncement[] = annSnap.docs.map((d) => {
      const x = d.data();
      const createdAt = tsToIso(x.createdAt);
      return {
        announcementId: String(x.announcementId),
        title: String(x.title),
        content: String(x.content || ''),
        category: (x.category as AnnouncementCategory) || 'information',
        pinned: Boolean(x.pinned),
        linkUrl: String(x.linkUrl || ''),
        imageUrl: String(x.imageUrl || ''),
        authorName: String(x.authorName || 'Administration'),
        authorId: x.authorId ? String(x.authorId) : undefined,
        authorRole: x.authorRole === 'tenant' ? 'tenant' : x.authorRole === 'admin' ? 'admin' : undefined,
        lotNumber: x.lotNumber !== undefined ? Number(x.lotNumber) : undefined,
        hidden: Boolean(x.hidden),
        expiresAt: x.expiresAt ? String(x.expiresAt) : computePostExpiresAt(createdAt),
        createdAt,
        updatedAt: tsToIso(x.updatedAt),
      };
    });

    // 30-day automatic expiration purge (admin deletes from Firestore; everyone filters immediately)
    const expiredPosts = rawAnnouncements.filter((a) => getPostExpiryInfo(a).expired);
    if (isAdmin && expiredPosts.length > 0) {
      for (const exp of expiredPosts) {
        void deleteDoc(doc(db, 'portalAnnouncements', exp.announcementId)).catch(() => {});
      }
    }
    const announcements = rawAnnouncements.filter((a) => {
      if (getPostExpiryInfo(a).expired) return false;
      if (!isAdmin && a.hidden) return false;
      return true;
    });

    const totalSpent = expenses
      .filter((e) => e.kind === 'completed')
      .reduce((s, e) => s + e.amount, 0);
    const totalPlanned = expenses
      .filter((e) => e.kind === 'planned')
      .reduce((s, e) => s + e.amount, 0);

    const activeCamp = campaigns.find((c) => c.status === 'active') || campaigns[0];

    if (isAdmin) {
      const [unitsSnap, statusesSnap, paymentsSnap, logsSnap, inboxInSnap, keysSnap, resetsSnap] = await Promise.all([
        getDocs(query(collection(db, 'portalUnits'), orderBy('lotNumber', 'asc'), limit(40))),
        getDocs(query(collection(db, 'portalUnitStatuses'), limit(400))),
        getDocs(query(collection(db, 'portalPayments'), orderBy('createdAt', 'desc'), limit(200))),
        getDocs(query(collection(db, 'portalAuditLogs'), orderBy('createdAt', 'desc'), limit(80))),
        getDocs(query(collection(db, 'portalInbox'), where('recipientId', '==', 'admin'), limit(200))),
        getDocs(query(collection(db, 'portalAccessKeys'), limit(40))),
        getDocs(query(collection(db, 'portalPasswordResets'), orderBy('createdAt', 'desc'), limit(40))),
      ]);

      const passwordResetRequests: PasswordResetRequest[] = resetsSnap.docs.map((d) => {
        const x = d.data();
        return {
          unitId: String(x.unitId),
          lotNumber: Number(x.lotNumber),
          contact: String(x.contact || ''),
          note: String(x.note || ''),
          status: 'pending',
          createdAt: tsToIso(x.createdAt),
        };
      });

      const keyMap = new Map<string, Record<string, unknown>>();
      for (const kd of keysSnap.docs) {
        keyMap.set(kd.id, kd.data());
      }

      const units: PortalUnit[] = unitsSnap.docs.map((d) => {
        const x = d.data();
        const uid = String(x.unitId);
        const hasPassword = Boolean(x.hasPassword);
        const k = keyMap.get(uid);
        const rawStatus = String(k?.status || 'none') as 'none' | 'active' | 'used' | 'revoked';
        const effectiveStatus = hasPassword && rawStatus === 'active' ? 'used' : rawStatus;
        return {
          unitId: uid,
          lotNumber: Number(x.lotNumber),
          ownerName: String(x.ownerName),
          email: String(x.email || ''),
          phone: String(x.phone || ''),
          building: String(x.building || ''),
          floor: String(x.floor || ''),
          surfaceM2: Number(x.surfaceM2 || 0),
          hasPassword,
          accessKeyHint: String(k?.keyHint || ''),
          accessKeyStatus: effectiveStatus,
          accessKeyCreatedAt: k?.createdAt ? tsToIso(k.createdAt) : '',
          accessKeyUsedAt: k?.usedAt ? tsToIso(k.usedAt) : '',
        };
      });

      const unitStatuses: PortalUnitStatus[] = statusesSnap.docs.map((d) => {
        const x = d.data();
        return {
          statusId: String(x.statusId),
          campaignId: String(x.campaignId),
          unitId: String(x.unitId),
          lotNumber: Number(x.lotNumber),
          amountDue: Number(x.amountDue || 0),
          amountPaid: Number(x.amountPaid || 0),
          status: (x.status as PaymentUnitStatus) || 'pending',
          lastPaymentDate: String(x.lastPaymentDate || ''),
          reminderCount: Number(x.reminderCount || 0),
          lastReminderAt: String(x.lastReminderAt || ''),
        };
      });

      const payments: PortalPayment[] = paymentsSnap.docs.map((d) => {
        const x = d.data();
        return {
          paymentId: String(x.paymentId),
          campaignId: String(x.campaignId),
          unitId: String(x.unitId),
          lotNumber: Number(x.lotNumber),
          payerName: String(x.payerName),
          amount: Number(x.amount || 0),
          paymentDate: String(x.paymentDate || ''),
          method: (x.method as 'cash' | 'transfer' | 'check') || 'cash',
          reference: String(x.reference || ''),
          proofUrl: String(x.proofUrl || ''),
          status: (x.status as 'pending_validation' | 'validated' | 'rejected') || 'pending_validation',
          receiptNumber: String(x.receiptNumber || ''),
          notes: String(x.notes || ''),
          createdAt: tsToIso(x.createdAt),
        };
      });

      const auditLogs: PortalAuditLog[] = logsSnap.docs.map((d) => {
        const x = d.data();
        return {
          logId: String(x.logId),
          action: String(x.action),
          entityType: String(x.entityType),
          entityId: String(x.entityId),
          actor: String(x.actor),
          summary: String(x.summary),
          amount: Number(x.amount || 0),
          createdAt: tsToIso(x.createdAt),
        };
      });

      const totalCollected = payments
        .filter((p) => p.status === 'validated')
        .reduce((s, p) => s + p.amount, 0);
      const paidCount = activeCamp
        ? unitStatuses.filter((s) => s.campaignId === activeCamp.campaignId && s.status === 'paid').length
        : 0;
      const unreadInboxCount = inboxInSnap.docs.filter((d) => !d.data().read).length;

      return {
        role: 'admin',
        adminUsername: cachedAdminUsername,
        envOverrideActive: false,
        settings,
        units,
        campaigns,
        unitStatuses,
        payments,
        expenses,
        announcements,
        auditLogs,
        passwordResetRequests,
        summary: {
          totalCollected,
          totalSpent,
          totalPlanned,
          netBalance: totalCollected - totalSpent,
          paidCount,
        },
        unreadInboxCount,
      };
    }

    // Tenant view (PII strictly isolated)
    const myUnitId = activePortalUser.id;
    const [myUnitSnap, myStatusesSnap, myPaymentsSnap, inboxInSnap] = await Promise.all([
      getDoc(doc(db, 'portalUnits', myUnitId)),
      getDocs(query(collection(db, 'portalUnitStatuses'), where('unitId', '==', myUnitId), limit(50))),
      getDocs(query(collection(db, 'portalPayments'), where('unitId', '==', myUnitId), limit(100))),
      getDocs(query(collection(db, 'portalInbox'), where('recipientId', '==', myUnitId), limit(200))),
    ]);

    const uData = myUnitSnap.data();
    const myUnit: PortalUnit | null = uData
      ? {
          unitId: String(uData.unitId),
          lotNumber: Number(uData.lotNumber),
          ownerName: String(uData.ownerName),
          email: String(uData.email || ''),
          phone: String(uData.phone || ''),
          building: String(uData.building || ''),
          floor: String(uData.floor || ''),
          surfaceM2: Number(uData.surfaceM2 || 0),
        }
      : null;

    const myStatuses: PortalUnitStatus[] = myStatusesSnap.docs.map((d) => {
      const x = d.data();
      return {
        statusId: String(x.statusId),
        campaignId: String(x.campaignId),
        unitId: String(x.unitId),
        lotNumber: Number(x.lotNumber),
        amountDue: Number(x.amountDue || 0),
        amountPaid: Number(x.amountPaid || 0),
        status: (x.status as PaymentUnitStatus) || 'pending',
        lastPaymentDate: String(x.lastPaymentDate || ''),
        reminderCount: Number(x.reminderCount || 0),
        lastReminderAt: String(x.lastReminderAt || ''),
      };
    });

    const myPayments: PortalPayment[] = myPaymentsSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          paymentId: String(x.paymentId),
          campaignId: String(x.campaignId),
          unitId: String(x.unitId),
          lotNumber: Number(x.lotNumber),
          payerName: String(x.payerName),
          amount: Number(x.amount || 0),
          paymentDate: String(x.paymentDate || ''),
          method: (x.method as 'cash' | 'transfer' | 'check') || 'cash',
          reference: String(x.reference || ''),
          proofUrl: String(x.proofUrl || ''),
          status: (x.status as 'pending_validation' | 'validated' | 'rejected') || 'pending_validation',
          receiptNumber: String(x.receiptNumber || ''),
          notes: String(x.notes || ''),
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const unreadInboxCount = inboxInSnap.docs.filter((d) => !d.data().read).length;

    return {
      role: 'tenant',
      settings,
      myUnit,
      campaigns,
      myStatuses,
      myPayments,
      expenses,
      announcements,
      summary: {
        totalCollected: 0,
        totalSpent,
        totalPlanned,
        netBalance: -totalSpent,
        paidCount: 0,
      },
      unreadInboxCount,
    };
  },

  uploadImage: async (file: File) => {
    const dataUrl = await compressImageToDataUrl(file);
    return { url: dataUrl, mime: 'image/jpeg' };
  },

  updateSettings: async (patch: Partial<PortalSettings>) => {
    const ref = doc(db, 'portalSettings', 'condo');
    const snap = await getDoc(ref);
    const curr = (snap.data() || {}) as Record<string, unknown>;
    const heroImageUrl =
      patch.heroImageUrl !== undefined
        ? safeHttpsUrl(patch.heroImageUrl)
        : safeHttpsUrl(String(curr.heroImageUrl || ''));
    const next = {
      name: String(patch.name ?? curr.name ?? 'Résidence Bâtiment 54').slice(0, 120),
      address: String(patch.address ?? curr.address ?? '').slice(0, 240),
      currency: (patch.currency ?? curr.currency ?? 'DA') as CurrencyCode,
      totalUnits: 40,
      syndicName: String(patch.syndicName ?? curr.syndicName ?? '').slice(0, 120),
      bankName: String(patch.bankName ?? curr.bankName ?? '').slice(0, 120),
      iban: String(patch.iban ?? curr.iban ?? '').slice(0, 80),
      defaultAmount: Math.max(0, Number(patch.defaultAmount ?? curr.defaultAmount ?? 5000)),
      heroImageUrl,
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, next);
    await setDoc(
      doc(db, 'portalMeta', 'bootstrap'),
      {
        initialized: true,
        condoName: next.name,
        adminUsername: cachedAdminUsername,
        heroImageUrl,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await addAudit('update_settings', 'settings', 'condo', `Paramètres mis à jour (${next.name})`);
    return { ...next, updatedAt: new Date().toISOString() };
  },

  updateUnit: async (
    lotNumber: number,
    patch: { ownerName?: string; email?: string; phone?: string; building?: string; floor?: string; surfaceM2?: number }
  ) => {
    const unitId = unitIdFromLot(lotNumber);
    const ref = doc(db, 'portalUnits', unitId);
    const snap = await getDoc(ref);
    const curr = (snap.data() || {}) as Record<string, unknown>;
    const next = {
      unitId,
      lotNumber,
      ownerName: String(patch.ownerName ?? curr.ownerName ?? `Voisin Lot #${lotNumber}`).slice(0, 120),
      email: String(patch.email ?? curr.email ?? '').slice(0, 180),
      phone: String(patch.phone ?? curr.phone ?? '').slice(0, 40),
      building: String(patch.building ?? curr.building ?? 'Bât. 54').slice(0, 40),
      floor: String(patch.floor ?? curr.floor ?? '').slice(0, 40),
      surfaceM2: Number(patch.surfaceM2 ?? curr.surfaceM2 ?? 85),
      hasPassword: Boolean(curr.hasPassword),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, next);
    await addAudit('update_unit', 'unit', unitId, `Lot #${lotNumber} mis à jour (${next.ownerName})`);
    return next;
  },

  resetTenantPassword: async (
    lotNumber: number,
    newPassword: string,
    autoGenerate = false,
    options?: { passwordLength?: number; includeSymbols?: boolean }
  ) => {
    const lot = Math.max(1, Math.min(40, Math.floor(lotNumber)));
    const unitId = unitIdFromLot(lot);
    const email = tenantEmailFromLot(lot);
    const trimmed = newPassword.trim();

    if (!autoGenerate && !trimmed) {
      throw new Error(
        'Sur Firebase, veuillez saisir ou générer un mot de passe (min. 6 caractères). La suppression d’un compte existant se fait dans la console Firebase.'
      );
    }
    const targetPassword = autoGenerate
      ? buildTenantPassword(options?.passwordLength || 10, Boolean(options?.includeSymbols))
      : trimmed;
    if (targetPassword.length < 6) {
      throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
    }

    const unitRef = doc(db, 'portalUnits', unitId);
    const unitSnap = await getDoc(unitRef);
    const ownerName = unitSnap.exists()
      ? String(unitSnap.data().ownerName || `Voisin Lot #${lot}`)
      : `Voisin Lot #${lot}`;

    const secondaryAuth = await getSecondaryAuth();
    let createdUid = '';
    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, email, targetPassword);
      createdUid = cred.user.uid;
      await signOut(secondaryAuth).catch(() => {});
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        throw new Error(
          `Le lot #${lot} possède déjà un mot de passe actif sur Firebase. Pour le modifier, utilisez la console Firebase (Authentication → Users → ${email}).`
        );
      }
      throw mapAuthError(err);
    }

    const now = serverTimestamp();
    const isoNow = new Date().toISOString();
    const prevKeySnap = await getDoc(doc(db, 'portalAccessKeys', unitId));
    const batch = writeBatch(db);
    batch.set(doc(db, 'portalTenants', createdUid), {
      uid: createdUid,
      unitId,
      lotNumber: lot,
      fullName: ownerName,
      email,
      keyHash: ADMIN_PROVISIONED_KEY_HASH,
      createdAt: now,
    });
    if (prevKeySnap.exists()) {
      const prevHash = String(prevKeySnap.data().keyHash || '');
      batch.update(doc(db, 'portalAccessKeys', unitId), { status: 'used', usedAt: now });
      if (prevHash && prevHash !== ADMIN_PROVISIONED_KEY_HASH) {
        batch.update(doc(db, 'portalKeyClaims', prevHash), { status: 'used', usedAt: now });
      }
    }
    batch.update(unitRef, {
      hasPassword: true,
      updatedAt: now,
    });
    await batch.commit();
    await deleteDoc(doc(db, 'portalPasswordResets', unitId)).catch(() => {});
    await addAudit('set_tenant_password', 'unit', unitId, `Mot de passe locataire créé par l’administration pour Lot #${lot}.`);

    return {
      ok: true,
      hasPassword: true,
      unitId,
      lotNumber: lot,
      ownerName,
      password: autoGenerate ? targetPassword : undefined,
      createdAt: isoNow,
    };
  },

  dismissPasswordReset: async (lotNumber: number) => {
    const lot = Math.max(1, Math.min(40, Math.floor(lotNumber)));
    const unitId = unitIdFromLot(lot);
    await deleteDoc(doc(db, 'portalPasswordResets', unitId)).catch(() => {});
    await addAudit(
      'dismiss_password_reset',
      'unit',
      unitId,
      `Demande de mot de passe oublié traitée/ignorée pour Lot #${lot}.`
    );
    return { ok: true };
  },

  generatePasswordsBatch: async (
    forceAll = false,
    options?: { passwordLength?: number; includeSymbols?: boolean }
  ) => {
    const [unitsSnap, keysSnap] = await Promise.all([
      getDocs(query(collection(db, 'portalUnits'), orderBy('lotNumber', 'asc'), limit(40))),
      getDocs(query(collection(db, 'portalAccessKeys'), limit(40))),
    ]);
    const keyMap = new Map<string, Record<string, unknown>>();
    for (const kd of keysSnap.docs) keyMap.set(kd.id, kd.data());

    const secondaryAuth = await getSecondaryAuth();
    const passwords: Array<{
      unitId: string;
      lotNumber: number;
      ownerName: string;
      password: string;
      createdAt: string;
    }> = [];
    const skipped: number[] = [];

    for (const ud of unitsSnap.docs) {
      const u = ud.data();
      const unitId = String(u.unitId);
      const lot = Number(u.lotNumber);
      const ownerName = String(u.ownerName || `Voisin Lot #${lot}`);
      if (!forceAll && Boolean(u.hasPassword)) {
        continue;
      }
      const email = tenantEmailFromLot(lot);
      const generated = buildTenantPassword(
        options?.passwordLength || 10,
        Boolean(options?.includeSymbols)
      );
      try {
        const cred = await createUserWithEmailAndPassword(secondaryAuth, email, generated);
        const createdUid = cred.user.uid;
        await signOut(secondaryAuth).catch(() => {});

        const now = serverTimestamp();
        const isoNow = new Date().toISOString();
        const batch = writeBatch(db);
        batch.set(doc(db, 'portalTenants', createdUid), {
          uid: createdUid,
          unitId,
          lotNumber: lot,
          fullName: ownerName,
          email,
          keyHash: ADMIN_PROVISIONED_KEY_HASH,
          createdAt: now,
        });
        const existingKey = keyMap.get(unitId);
        if (existingKey?.keyHash) {
          const prevHash = String(existingKey.keyHash);
          batch.update(doc(db, 'portalAccessKeys', unitId), { status: 'used', usedAt: now });
          if (prevHash !== ADMIN_PROVISIONED_KEY_HASH) {
            batch.update(doc(db, 'portalKeyClaims', prevHash), { status: 'used', usedAt: now });
          }
        }
        batch.update(doc(db, 'portalUnits', unitId), {
          hasPassword: true,
          updatedAt: now,
        });
        await batch.commit();

        passwords.push({
          unitId,
          lotNumber: lot,
          ownerName,
          password: generated,
          createdAt: isoNow,
        });
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/email-already-in-use') {
          skipped.push(lot);
          continue;
        }
        throw mapAuthError(err);
      }
    }

    if (passwords.length > 0) {
      await addAudit(
        'generate_tenant_passwords_batch',
        'unit',
        'batch',
        `Création groupée de ${passwords.length} mot(s) de passe locataire.`
      );
    }
    return { passwords, skipped };
  },

  generateAccessKey: async (lotNumber: number) => {
    const lot = Math.max(1, Math.min(40, Math.floor(lotNumber)));
    const unitId = unitIdFromLot(lot);
    const { plainKey, keyHash, keyHint } = await buildAccessKey(lot);
    const batch = writeBatch(db);
    const now = serverTimestamp();

    const prevKeySnap = await getDoc(doc(db, 'portalAccessKeys', unitId));
    if (prevKeySnap.exists()) {
      const prevHash = String(prevKeySnap.data().keyHash || '');
      if (prevHash) {
        batch.update(doc(db, 'portalKeyClaims', prevHash), { status: 'revoked' });
      }
    }

    batch.set(doc(db, 'portalAccessKeys', unitId), {
      unitId,
      lotNumber: lot,
      keyHash,
      keyHint,
      status: 'active',
      createdAt: now,
    });
    batch.set(doc(db, 'portalKeyClaims', keyHash), {
      keyHash,
      unitId,
      lotNumber: lot,
      status: 'active',
      createdAt: now,
    });
    await batch.commit();
    await addAudit('generate_access_key', 'unit', unitId, `Clé d’accès générée pour Lot #${lot} (${keyHint}).`);
    return {
      unitId,
      lotNumber: lot,
      accessKey: plainKey,
      keyHint,
      status: 'active' as const,
      createdAt: new Date().toISOString(),
    };
  },

  revokeAccessKey: async (lotNumber: number) => {
    const lot = Math.max(1, Math.min(40, Math.floor(lotNumber)));
    const unitId = unitIdFromLot(lot);
    const prevKeySnap = await getDoc(doc(db, 'portalAccessKeys', unitId));
    if (!prevKeySnap.exists()) return { ok: true };
    const prev = prevKeySnap.data();
    const prevHash = String(prev.keyHash || '');
    const batch = writeBatch(db);
    batch.update(doc(db, 'portalAccessKeys', unitId), { status: 'revoked' });
    if (prevHash) {
      batch.update(doc(db, 'portalKeyClaims', prevHash), { status: 'revoked' });
    }
    await batch.commit();
    await addAudit('revoke_access_key', 'unit', unitId, `Clé d’accès révoquée pour Lot #${lot}.`);
    return { ok: true };
  },

  generateAccessKeysBatch: async (forceAll = false) => {
    const [unitsSnap, keysSnap] = await Promise.all([
      getDocs(query(collection(db, 'portalUnits'), orderBy('lotNumber', 'asc'), limit(40))),
      getDocs(query(collection(db, 'portalAccessKeys'), limit(40))),
    ]);
    const keyMap = new Map<string, Record<string, unknown>>();
    for (const kd of keysSnap.docs) keyMap.set(kd.id, kd.data());

    const batch = writeBatch(db);
    const now = serverTimestamp();
    const isoNow = new Date().toISOString();
    const generatedList = [];

    for (const ud of unitsSnap.docs) {
      const u = ud.data();
      const unitId = String(u.unitId);
      const lotNumber = Number(u.lotNumber);
      const existingKey = keyMap.get(unitId);
      if (!forceAll && (Boolean(u.hasPassword) || existingKey?.status === 'active')) {
        continue;
      }
      if (existingKey?.keyHash) {
        batch.update(doc(db, 'portalKeyClaims', String(existingKey.keyHash)), { status: 'revoked' });
      }
      const { plainKey, keyHash, keyHint } = await buildAccessKey(lotNumber);
      batch.set(doc(db, 'portalAccessKeys', unitId), {
        unitId,
        lotNumber,
        keyHash,
        keyHint,
        status: 'active',
        createdAt: now,
      });
      batch.set(doc(db, 'portalKeyClaims', keyHash), {
        keyHash,
        unitId,
        lotNumber,
        status: 'active',
        createdAt: now,
      });
      generatedList.push({
        unitId,
        lotNumber,
        ownerName: String(u.ownerName || `Voisin Lot #${lotNumber}`),
        accessKey: plainKey,
        keyHint,
        status: 'active' as const,
        createdAt: isoNow,
      });
    }

    if (generatedList.length > 0) {
      await batch.commit();
      await addAudit(
        'generate_access_keys_batch',
        'unit',
        'batch',
        `Génération groupée de ${generatedList.length} clé(s) d’accès locataire.`
      );
    }
    return { keys: generatedList };
  },

  createCampaign: async (payload: {
    title: string;
    description: string;
    amountPerUnit: number;
    dueDate: string;
    makeActive: boolean;
  }) => {
    const campaignId = createId('camp');
    const batch = writeBatch(db);
    const now = serverTimestamp();

    if (payload.makeActive) {
      const existingCamps = await getDocs(collection(db, 'portalCampaigns'));
      for (const d of existingCamps.docs) {
        if (d.data().status === 'active') {
          batch.update(d.ref, { status: 'closed' });
        }
      }
    }

    batch.set(doc(db, 'portalCampaigns', campaignId), {
      campaignId,
      title: payload.title.trim().slice(0, 160),
      description: payload.description.trim().slice(0, 1000),
      amountPerUnit: Math.max(1, Number(payload.amountPerUnit) || 5000),
      dueDate: payload.dueDate || todayIso(),
      status: payload.makeActive ? 'active' : 'draft',
      createdAt: now,
    });

    for (let i = 1; i <= 40; i++) {
      const uid = unitIdFromLot(i);
      const stId = `${campaignId}_${uid}`;
      batch.set(doc(db, 'portalUnitStatuses', stId), {
        statusId: stId,
        campaignId,
        unitId: uid,
        lotNumber: i,
        amountDue: Math.max(1, Number(payload.amountPerUnit) || 5000),
        amountPaid: 0,
        status: 'pending',
        lastPaymentDate: '',
        reminderCount: 0,
        lastReminderAt: '',
        updatedAt: now,
      });
    }

    await batch.commit();
    await addAudit('create_campaign', 'campaign', campaignId, `Nouvel appel : ${payload.title}`, payload.amountPerUnit);
    return { campaignId };
  },

  updateCampaign: async (
    campaignId: string,
    patch: {
      title?: string;
      description?: string;
      amountPerUnit?: number;
      dueDate?: string;
      status?: 'active' | 'closed' | 'draft';
    }
  ) => {
    const campRef = doc(db, 'portalCampaigns', campaignId);
    const snap = await getDoc(campRef);
    if (!snap.exists()) {
      throw new Error('Appel de fonds introuvable.');
    }
    const curr = snap.data();
    const nextTitle =
      patch.title !== undefined ? patch.title.trim().slice(0, 160) : String(curr.title || '');
    const nextDesc =
      patch.description !== undefined
        ? patch.description.trim().slice(0, 1000)
        : String(curr.description || '');
    const prevAmount = Math.max(1, Number(curr.amountPerUnit) || 5000);
    const nextAmount =
      patch.amountPerUnit !== undefined
        ? Math.max(1, Number(patch.amountPerUnit) || prevAmount)
        : prevAmount;
    const prevDueDate = String(curr.dueDate || todayIso());
    const nextDueDate = patch.dueDate !== undefined ? patch.dueDate || prevDueDate : prevDueDate;
    const prevStatus = (curr.status as 'active' | 'closed' | 'draft') || 'draft';
    const nextStatus = patch.status ?? prevStatus;

    if (nextTitle.length < 2) {
      throw new Error('Le titre doit contenir au moins 2 caractères.');
    }

    const batch = writeBatch(db);

    if (nextStatus === 'active') {
      const existingCamps = await getDocs(collection(db, 'portalCampaigns'));
      for (const d of existingCamps.docs) {
        if (d.id !== campaignId && d.data().status === 'active') {
          batch.update(d.ref, { status: 'closed' });
        }
      }
    }

    batch.update(campRef, {
      title: nextTitle,
      description: nextDesc,
      amountPerUnit: nextAmount,
      dueDate: nextDueDate,
      status: nextStatus,
    });

    if (nextAmount !== prevAmount || nextDueDate !== prevDueDate) {
      const statusesSnap = await getDocs(
        query(collection(db, 'portalUnitStatuses'), where('campaignId', '==', campaignId), limit(50))
      );
      const now = serverTimestamp();
      for (const d of statusesSnap.docs) {
        const x = d.data();
        const amountPaid = Number(x.amountPaid || 0);
        const amountDue = nextAmount !== prevAmount ? nextAmount : Number(x.amountDue || nextAmount);
        batch.update(d.ref, {
          amountDue,
          status: computeStatus(amountPaid, amountDue, nextDueDate),
          updatedAt: now,
        });
      }
    }

    await batch.commit();
    await addAudit('update_campaign', 'campaign', campaignId, `Modification appel : ${nextTitle}`, nextAmount);
    return { ok: true };
  },

  deleteCampaign: async (campaignId: string) => {
    const campRef = doc(db, 'portalCampaigns', campaignId);
    const snap = await getDoc(campRef);
    if (!snap.exists()) {
      throw new Error('Appel de fonds introuvable.');
    }
    const campTitle = String(snap.data().title || campaignId);

    const paySnap = await getDocs(
      query(collection(db, 'portalPayments'), where('campaignId', '==', campaignId), limit(1))
    );
    if (!paySnap.empty) {
      throw new Error(
        'Impossible de supprimer un appel de fonds contenant déjà des paiements. Vous pouvez le clôturer.'
      );
    }

    const batch = writeBatch(db);
    const statusesSnap = await getDocs(
      query(collection(db, 'portalUnitStatuses'), where('campaignId', '==', campaignId), limit(50))
    );
    for (const d of statusesSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(campRef);
    await batch.commit();
    await addAudit('delete_campaign', 'campaign', campaignId, `Suppression appel : ${campTitle}`);
    return { ok: true };
  },

  createPayment: async (payload: {
    lotNumber?: number;
    campaignId: string;
    amount: number;
    paymentDate: string;
    method: 'cash' | 'transfer' | 'check';
    reference: string;
    proofUrl?: string;
    notes: string;
  }) => {
    const isAdmin = activePortalUser?.role === 'admin';
    const lot = isAdmin
      ? Math.max(1, Math.min(40, Math.floor(payload.lotNumber || 1)))
      : activePortalUser?.lotNumber || 1;
    const unitId = unitIdFromLot(lot);
    const paymentId = createId('pay');
    const amount = Math.max(0.01, Number(payload.amount) || 0);
    const status = isAdmin ? 'validated' : 'pending_validation';
    const receiptNumber = isAdmin ? `REC-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}` : '';
    const payerName = isAdmin ? `Lot #${lot}` : activePortalUser?.name || `Lot #${lot}`;

    const docData = {
      paymentId,
      campaignId: payload.campaignId,
      unitId,
      lotNumber: lot,
      payerName,
      amount,
      paymentDate: payload.paymentDate || todayIso(),
      method: payload.method,
      reference: String(payload.reference || '').slice(0, 100),
      proofUrl: safeHttpsUrl(payload.proofUrl),
      status,
      receiptNumber,
      notes: String(payload.notes || '').slice(0, 600),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'portalPayments', paymentId), docData);

    if (isAdmin) {
      const stRef = doc(db, 'portalUnitStatuses', `${payload.campaignId}_${unitId}`);
      const stSnap = await getDoc(stRef);
      if (stSnap.exists()) {
        const st = stSnap.data();
        const paid = Number(st.amountPaid || 0) + amount;
        const due = Number(st.amountDue || amount);
        await updateDoc(stRef, {
          amountPaid: paid,
          status: computeStatus(paid, due, ''),
          lastPaymentDate: payload.paymentDate || todayIso(),
          updatedAt: serverTimestamp(),
        });
      }
      await addAudit('create_payment', 'payment', paymentId, `Paiement Lot #${lot} · ${receiptNumber}`, amount);
    }

    return { ...docData, createdAt: new Date().toISOString() } as PortalPayment;
  },

  reviewPayment: async (paymentId: string, approve: boolean) => {
    const ref = doc(db, 'portalPayments', paymentId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Paiement introuvable.');
    const p = snap.data();
    const receiptNumber = approve
      ? String(p.receiptNumber || `REC-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`)
      : '';
    await updateDoc(ref, {
      status: approve ? 'validated' : 'rejected',
      receiptNumber,
    });
    if (approve) {
      const stRef = doc(db, 'portalUnitStatuses', `${p.campaignId}_${p.unitId}`);
      const stSnap = await getDoc(stRef);
      if (stSnap.exists()) {
        const st = stSnap.data();
        const paid = Number(st.amountPaid || 0) + Number(p.amount || 0);
        const due = Number(st.amountDue || p.amount || 0);
        await updateDoc(stRef, {
          amountPaid: paid,
          status: computeStatus(paid, due, ''),
          lastPaymentDate: String(p.paymentDate || todayIso()),
          updatedAt: serverTimestamp(),
        });
      }
      await addAudit('validate_payment', 'payment', paymentId, `Validation Lot #${p.lotNumber}`, Number(p.amount || 0));
    } else {
      await addAudit('reject_payment', 'payment', paymentId, `Refus déclaration Lot #${p.lotNumber}`, Number(p.amount || 0));
    }
    return { ...(p as PortalPayment), status: approve ? 'validated' : 'rejected', receiptNumber, createdAt: tsToIso(p.createdAt) };
  },

  createExpense: async (payload: Partial<PortalExpense>) => {
    const expenseId = createId('exp');
    const kind: ExpenseKind = payload.kind === 'planned' ? 'planned' : 'completed';
    const plannedStatus: PlannedStatus =
      kind === 'completed' ? 'completed' : payload.plannedStatus || 'planned';
    const data = {
      expenseId,
      kind,
      plannedStatus,
      title: String(payload.title || 'Dépense').trim().slice(0, 180),
      description: String(payload.description || '').trim().slice(0, 1200),
      amount: Math.max(0.01, Number(payload.amount) || 0.01),
      expenseDate: String(payload.expenseDate || todayIso()),
      category: (payload.category || 'autre') as ExpenseCategory,
      vendor: String(payload.vendor || '').trim().slice(0, 140),
      receiptRef: String(payload.receiptRef || '').trim().slice(0, 100),
      receiptUrl: safeHttpsUrl(payload.receiptUrl),
      priority: (payload.priority || 'medium') as 'low' | 'medium' | 'high',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'portalExpenses', expenseId), data);
    await addAudit('create_expense', 'expense', expenseId, `${kind === 'planned' ? 'Prévu' : 'Accompli'} : ${data.title}`, data.amount);
    const iso = new Date().toISOString();
    return { ...data, createdAt: iso, updatedAt: iso } as PortalExpense;
  },

  updateExpense: async (expenseId: string, patch: Partial<PortalExpense>) => {
    const ref = doc(db, 'portalExpenses', expenseId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Introuvable.');
    const curr = snap.data();
    const plannedStatus = (patch.plannedStatus ?? curr.plannedStatus ?? 'completed') as PlannedStatus;
    const kind: ExpenseKind = plannedStatus === 'completed' ? 'completed' : ((patch.kind ?? curr.kind ?? 'completed') as ExpenseKind);
    const next = {
      expenseId,
      kind,
      plannedStatus,
      title: String(patch.title ?? curr.title).trim().slice(0, 180),
      description: String(patch.description ?? curr.description ?? '').trim().slice(0, 1200),
      amount: Math.max(0.01, Number(patch.amount ?? curr.amount ?? 1)),
      expenseDate: String(patch.expenseDate ?? curr.expenseDate ?? todayIso()),
      category: (patch.category ?? curr.category ?? 'autre') as ExpenseCategory,
      vendor: String(patch.vendor ?? curr.vendor ?? '').trim().slice(0, 140),
      receiptRef: String(patch.receiptRef ?? curr.receiptRef ?? '').trim().slice(0, 100),
      receiptUrl: patch.receiptUrl !== undefined ? safeHttpsUrl(patch.receiptUrl) : String(curr.receiptUrl || ''),
      priority: (patch.priority ?? curr.priority ?? 'medium') as 'low' | 'medium' | 'high',
      createdAt: curr.createdAt,
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, next);
    await addAudit('update_expense', 'expense', expenseId, `Mise à jour : ${next.title}`, next.amount);
    return { ...next, createdAt: tsToIso(curr.createdAt), updatedAt: new Date().toISOString() } as PortalExpense;
  },

  deleteExpense: async (expenseId: string) => {
    await deleteDoc(doc(db, 'portalExpenses', expenseId));
    await addAudit('delete_expense', 'expense', expenseId, 'Suppression d’une dépense');
    return { ok: true };
  },

  createAnnouncement: async (payload: Partial<PortalAnnouncement>) => {
    if (!activePortalUser) throw new Error('Non authentifié.');
    const isAdmin = activePortalUser.role === 'admin';
    const allowedCategories: AnnouncementCategory[] = ['travaux', 'reunion', 'securite', 'entretien', 'information'];
    const rawContent = String(payload.content || '').trim().slice(0, 2000);
    const rawTitle = String(payload.title || '').trim().slice(0, 180);
    const imageUrl = sanitizePostImageUrl(payload.imageUrl);
    const content = rawContent || (imageUrl ? 'Photo partagée' : '');
    const title = rawTitle || (content ? content.slice(0, 80) : '');
    if (!title || !content) throw new Error('Texte ou photo requis.');
    const category = allowedCategories.includes(payload.category as AnnouncementCategory)
      ? (payload.category as AnnouncementCategory)
      : 'information';
    const announcementId = createId('ann');
    const nowIso = new Date().toISOString();
    const expiresAt = computePostExpiresAt(nowIso);
    const data = {
      announcementId,
      title,
      content,
      category,
      pinned: isAdmin ? Boolean(payload.pinned) : false,
      linkUrl: safeHttpsUrl(payload.linkUrl),
      imageUrl,
      authorName: String(activePortalUser.name || (isAdmin ? 'Administration' : `Voisin Lot #${activePortalUser.lotNumber}`)).slice(0, 120),
      authorId: activePortalUser.id,
      authorRole: activePortalUser.role,
      lotNumber: isAdmin ? 0 : Number(activePortalUser.lotNumber || 0),
      hidden: false,
      expiresAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'portalAnnouncements', announcementId), data);
    if (isAdmin) {
      await addAudit('create_announcement', 'announcement', announcementId, `Publication : ${data.title}`);
    }
    return { ...data, createdAt: nowIso, updatedAt: nowIso } as PortalAnnouncement;
  },

  updateAnnouncement: async (id: string, patch: Partial<PortalAnnouncement>) => {
    const allowedCategories: AnnouncementCategory[] = ['travaux', 'reunion', 'securite', 'entretien', 'information'];
    const ref = doc(db, 'portalAnnouncements', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Annonce introuvable.');
    const curr = snap.data();
    const title = String(patch.title !== undefined ? patch.title : curr.title).trim().slice(0, 180);
    const content = String(patch.content !== undefined ? patch.content : curr.content).trim().slice(0, 2000);
    if (!title || !content) throw new Error('Titre et contenu requis.');
    const candidateCategory = (patch.category ?? curr.category ?? 'information') as AnnouncementCategory;
    const category = allowedCategories.includes(candidateCategory) ? candidateCategory : 'information';
    const next: Record<string, unknown> = {
      announcementId: id,
      title,
      content,
      category,
      pinned: patch.pinned !== undefined ? Boolean(patch.pinned) : Boolean(curr.pinned),
      linkUrl: patch.linkUrl !== undefined ? safeHttpsUrl(patch.linkUrl) : String(curr.linkUrl || ''),
      imageUrl: patch.imageUrl !== undefined ? sanitizePostImageUrl(patch.imageUrl) : String(curr.imageUrl || ''),
      authorName: String(curr.authorName || 'Administration').slice(0, 120),
      hidden: patch.hidden !== undefined ? Boolean(patch.hidden) : Boolean(curr.hidden),
      expiresAt: curr.expiresAt ? String(curr.expiresAt) : computePostExpiresAt(tsToIso(curr.createdAt)),
      createdAt: curr.createdAt,
      updatedAt: serverTimestamp(),
    };
    if (curr.authorId) next.authorId = String(curr.authorId);
    if (curr.authorRole === 'admin' || curr.authorRole === 'tenant') next.authorRole = curr.authorRole;
    if (curr.lotNumber !== undefined) next.lotNumber = Number(curr.lotNumber);
    await setDoc(ref, next);
    await addAudit(
      patch.hidden !== undefined ? (next.hidden ? 'hide_announcement' : 'show_announcement') : 'update_announcement',
      'announcement',
      id,
      `${patch.hidden !== undefined ? (next.hidden ? 'Publication masquée' : 'Publication réaffichée') : 'Annonce modifiée'} : ${next.title}`
    );
    return { ...next, createdAt: tsToIso(curr.createdAt), updatedAt: new Date().toISOString() } as PortalAnnouncement;
  },

  deleteAnnouncement: async (id: string) => {
    const isAdmin = activePortalUser?.role === 'admin';
    const ref = doc(db, 'portalAnnouncements', id);
    const snap = await getDoc(ref);
    const title = snap.exists() ? String(snap.data().title || id) : id;
    await deleteDoc(ref);
    if (isAdmin) {
      await addAudit('delete_announcement', 'announcement', id, `Publication supprimée : ${title}`);
    }
    return { ok: true };
  },

  getSocial: async (): Promise<{ reactions: PortalReaction[]; comments: PortalComment[] }> => {
    const [reactSnap, cmtSnap] = await Promise.all([
      getDocs(query(collection(db, 'portalReactions'), limit(500))),
      getDocs(query(collection(db, 'portalComments'), orderBy('createdAt', 'asc'), limit(500))),
    ]);
    const reactions: PortalReaction[] = reactSnap.docs.map((d) => {
      const x = d.data();
      return {
        reactionId: String(x.reactionId),
        announcementId: String(x.announcementId),
        actorId: String(x.actorId),
        actorName: String(x.actorName || ''),
        lotNumber: Number(x.lotNumber || 0),
        type: (x.type as ReactionType) || 'like',
        updatedAt: tsToIso(x.updatedAt),
      };
    });
    const comments: PortalComment[] = cmtSnap.docs.map((d) => {
      const x = d.data();
      return {
        commentId: String(x.commentId),
        announcementId: String(x.announcementId),
        authorId: String(x.authorId),
        authorName: String(x.authorName || ''),
        authorRole: x.authorRole === 'admin' ? 'admin' : 'tenant',
        lotNumber: Number(x.lotNumber || 0),
        text: String(x.text || ''),
        createdAt: tsToIso(x.createdAt),
      };
    });
    return { reactions, comments };
  },

  setReaction: async (announcementId: string, type: ReactionType | null): Promise<{ reaction: PortalReaction | null }> => {
    if (!activePortalUser) throw new Error('Non authentifié.');
    const actorId = activePortalUser.id;
    const reactionId = `${announcementId}__${actorId}`;
    const ref = doc(db, 'portalReactions', reactionId);
    const snap = await getDoc(ref);
    if (!type || (snap.exists() && snap.data().type === type)) {
      if (snap.exists()) await deleteDoc(ref);
      return { reaction: null };
    }
    const payload = {
      reactionId,
      announcementId,
      actorId,
      actorName: String(activePortalUser.name || 'Voisin').slice(0, 120),
      lotNumber: Number(activePortalUser.lotNumber || 0),
      type,
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      reaction: {
        ...payload,
        updatedAt: new Date().toISOString(),
      },
    };
  },

  addComment: async (announcementId: string, text: string): Promise<PortalComment> => {
    if (!activePortalUser) throw new Error('Non authentifié.');
    const clean = text.trim().slice(0, 1000);
    if (!clean) throw new Error('Le commentaire ne peut pas être vide.');
    const commentId = createId('cmt');
    const payload = {
      commentId,
      announcementId,
      authorId: activePortalUser.id,
      authorName: String(activePortalUser.name || 'Voisin').slice(0, 120),
      authorRole: activePortalUser.role,
      lotNumber: Number(activePortalUser.lotNumber || 0),
      text: clean,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'portalComments', commentId), payload);
    return {
      ...payload,
      createdAt: new Date().toISOString(),
    };
  },

  deleteComment: async (commentId: string): Promise<{ ok: boolean }> => {
    await deleteDoc(doc(db, 'portalComments', commentId));
    return { ok: true };
  },

  sendReminders: async (lotNumbers: number[], title: string, message: string) => {
    if (!activePortalUser) throw new Error('Non authentifié.');
    const batch = writeBatch(db);
    let count = 0;
    for (const lot of lotNumbers) {
      const recipientId = unitIdFromLot(lot);
      const messageId = createId('inb');
      batch.set(doc(db, 'portalInbox', messageId), {
        messageId,
        senderId: 'admin',
        senderName: activePortalUser.name || 'Administration',
        senderRole: 'admin',
        senderLot: 0,
        recipientId,
        text: `${title}\n${message}`.slice(0, 1500),
        attachment: null,
        read: false,
        createdAt: serverTimestamp(),
      });
      count++;
    }
    await batch.commit();
    await addAudit('send_reminders', 'notification', 'reminders', `Rappel envoyé à ${count} voisin(s).`);
    return { ok: true, count };
  },

  getChat: async () => {
    const [chatSnap, presenceSnap] = await Promise.all([
      getDocs(query(collection(db, 'portalChat'), orderBy('createdAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'portalPresence'), limit(50))).catch(() => null),
    ]);
    const messages: PortalChatMessage[] = chatSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          messageId: String(x.messageId),
          senderId: String(x.senderId),
          senderName: String(x.senderName),
          senderRole: x.senderRole === 'admin' ? ('admin' as const) : ('tenant' as const),
          lotNumber: Number(x.lotNumber || 0),
          text: String(x.text || ''),
          attachment: (x.attachment as ChatAttachment | null) || null,
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const online: OnlineUser[] = presenceSnap
      ? parsePresenceOnline(presenceSnap.docs, activePortalUser)
      : activePortalUser
      ? [{ id: activePortalUser.id, name: activePortalUser.name, role: activePortalUser.role, lotNumber: activePortalUser.lotNumber }]
      : [];
    return { messages, online };
  },

  sendChat: async (text: string, attachment?: ChatAttachment | null) => {
    if (!activePortalUser) throw new Error('Non authentifié.');
    const safeAtt = sanitizeAttachment(attachment);
    const cleanText = text.trim().slice(0, 1500);
    if (!cleanText && !safeAtt) {
      throw new Error('Message vide ou lien invalide (utilisez https://).');
    }
    const messageId = createId('chat');
    const docData = {
      messageId,
      senderId: activePortalUser.id,
      senderName: activePortalUser.name,
      senderRole: activePortalUser.role,
      lotNumber: activePortalUser.lotNumber,
      text: cleanText,
      attachment: safeAtt,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'portalChat', messageId), docData);
    return { ...docData, createdAt: new Date().toISOString() } as PortalChatMessage;
  },

  deleteChat: async (messageId: string) => {
    await deleteDoc(doc(db, 'portalChat', messageId));
    return { ok: true };
  },

  getInbox: async () => {
    if (!activePortalUser) throw new Error('Non authentifié.');
    const myId = activePortalUser.id;
    const [sentSnap, recvSnap] = await Promise.all([
      getDocs(query(collection(db, 'portalInbox'), where('senderId', '==', myId), limit(300))),
      getDocs(query(collection(db, 'portalInbox'), where('recipientId', '==', myId), limit(300))),
    ]);

    const merged = new Map<string, PortalInboxMessage>();
    for (const d of [...sentSnap.docs, ...recvSnap.docs]) {
      const x = d.data();
      merged.set(String(x.messageId), {
        messageId: String(x.messageId),
        senderId: String(x.senderId),
        senderName: String(x.senderName),
        senderRole: x.senderRole === 'admin' ? 'admin' : 'tenant',
        senderLot: Number(x.senderLot || 0),
        recipientId: String(x.recipientId),
        text: String(x.text || ''),
        attachment: (x.attachment as ChatAttachment | null) || null,
        read: Boolean(x.read),
        createdAt: tsToIso(x.createdAt),
      });
    }

    const messages = Array.from(merged.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const contacts: InboxContact[] =
      activePortalUser.role === 'admin'
        ? Array.from({ length: 40 }, (_, i) => ({
            id: unitIdFromLot(i + 1),
            label: `Lot #${i + 1}`,
            lotNumber: i + 1,
            role: 'tenant' as const,
          }))
        : [
            { id: 'admin', label: 'Administration', lotNumber: 0, role: 'admin' as const },
            ...Array.from({ length: 40 }, (_, i) => i + 1)
              .filter((n) => n !== activePortalUser!.lotNumber)
              .map((n) => ({
                id: unitIdFromLot(n),
                label: `Voisin #${n}`,
                lotNumber: n,
                role: 'tenant' as const,
              })),
          ];

    return { messages, contacts };
  },

  sendInbox: async (recipientId: string, text: string, attachment?: ChatAttachment | null) => {
    if (!activePortalUser) throw new Error('Non authentifié.');
    const safeAtt = sanitizeAttachment(attachment);
    const cleanText = text.trim().slice(0, 1500);
    if (!cleanText && !safeAtt) {
      throw new Error('Message vide ou lien invalide (utilisez https://).');
    }
    const messageId = createId('inb');
    const docData = {
      messageId,
      senderId: activePortalUser.id,
      senderName: activePortalUser.name,
      senderRole: activePortalUser.role,
      senderLot: activePortalUser.lotNumber,
      recipientId,
      text: cleanText,
      attachment: safeAtt,
      read: false,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'portalInbox', messageId), docData);
    return { ...docData, createdAt: new Date().toISOString() } as PortalInboxMessage;
  },

  markInboxRead: async (partnerId: string) => {
    if (!activePortalUser) return { ok: true };
    const snap = await getDocs(
      query(
        collection(db, 'portalInbox'),
        where('recipientId', '==', activePortalUser.id),
        limit(300)
      )
    );
    const batch = writeBatch(db);
    let count = 0;
    for (const d of snap.docs) {
      if (count >= 450) break;
      const x = d.data();
      if (x.senderId === partnerId && !x.read) {
        batch.update(d.ref, { read: true });
        count += 1;
      }
    }
    if (count > 0) await batch.commit();
    return { ok: true };
  },

  subscribeRealtime: (handlers: {
    onChatCreated?: (msg: PortalChatMessage, meta?: { silent?: boolean }) => void;
    onChatDeleted?: (messageId: string) => void;
    onInboxCreated?: (msg: PortalInboxMessage, meta?: { silent?: boolean }) => void;
    onInboxUpdated?: (msg: PortalInboxMessage) => void;
    onPresence?: (online: OnlineUser[]) => void;
    onAnnouncement?: (ann: PortalAnnouncement) => void;
    onCondoUpdated?: () => void;
    onSocialUpdated?: () => void;
  }) => {
    if (!activePortalUser) return () => {};
    const currentUser = activePortalUser;
    const myId = currentUser.id;
    const seenChat = new Set<string>();
    let chatReady = false;
    const unsubChat = onSnapshot(
      query(collection(db, 'portalChat'), orderBy('createdAt', 'desc'), limit(150)),
      (snap) => {
        const ready = chatReady;
        for (const change of snap.docChanges()) {
          const x = change.doc.data();
          const msg: PortalChatMessage = {
            messageId: String(x.messageId),
            senderId: String(x.senderId),
            senderName: String(x.senderName),
            senderRole: x.senderRole === 'admin' ? 'admin' : 'tenant',
            lotNumber: Number(x.lotNumber || 0),
            text: String(x.text || ''),
            attachment: (x.attachment as ChatAttachment | null) || null,
            createdAt: tsToIso(x.createdAt),
          };
          if (change.type === 'added' || change.type === 'modified') {
            const alreadySeen = seenChat.has(msg.messageId);
            seenChat.add(msg.messageId);
            handlers.onChatCreated?.(msg, {
              silent: !ready || alreadySeen || change.type === 'modified',
            });
          } else if (change.type === 'removed') {
            seenChat.delete(msg.messageId);
            handlers.onChatDeleted?.(msg.messageId);
          }
        }
        chatReady = true;
      },
      (err) => {
        console.warn('Realtime chat listener error:', err);
      }
    );

    let lastPresenceDocs: Array<{ data: () => DocumentData }> = [];
    const emitPresence = () => {
      handlers.onPresence?.(parsePresenceOnline(lastPresenceDocs, activePortalUser));
    };
    void touchPresence(currentUser);
    const heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void touchPresence(currentUser);
      }
      emitPresence();
    }, PRESENCE_HEARTBEAT_MS);
    const unsubPresence = onSnapshot(
      query(collection(db, 'portalPresence'), limit(50)),
      (snap) => {
        lastPresenceDocs = snap.docs;
        emitPresence();
      },
      (err) => {
        console.warn('Realtime presence listener error:', err);
      }
    );

    let inboxRecvReady = false;
    let inboxSentReady = false;
    const seenInbox = new Set<string>();
    const toInboxMsg = (x: DocumentData): PortalInboxMessage => ({
      messageId: String(x.messageId),
      senderId: String(x.senderId),
      senderName: String(x.senderName),
      senderRole: x.senderRole === 'admin' ? 'admin' : 'tenant',
      senderLot: Number(x.senderLot || 0),
      recipientId: String(x.recipientId),
      text: String(x.text || ''),
      attachment: (x.attachment as ChatAttachment | null) || null,
      read: Boolean(x.read),
      createdAt: tsToIso(x.createdAt),
    });

    const handleInboxSnap = (snap: QuerySnapshot<DocumentData>, isRecv: boolean) => {
      const ready = isRecv ? inboxRecvReady : inboxSentReady;
      for (const change of snap.docChanges()) {
        const x = change.doc.data();
        const msgId = String(x.messageId);
        if (change.type === 'added') {
          const msg = toInboxMsg(x);
          const alreadySeen = seenInbox.has(msgId);
          seenInbox.add(msgId);
          handlers.onInboxCreated?.(msg, { silent: !ready || alreadySeen });
        } else if (change.type === 'modified') {
          seenInbox.add(msgId);
          handlers.onInboxUpdated?.(toInboxMsg(x));
        }
      }
      if (isRecv) inboxRecvReady = true;
      else inboxSentReady = true;
    };

    const unsubInboxRecv = onSnapshot(
      query(collection(db, 'portalInbox'), where('recipientId', '==', myId), limit(300)),
      (snap) => handleInboxSnap(snap, true),
      (err) => {
        console.warn('Realtime inbox received listener error:', err);
      }
    );
    const unsubInboxSent = onSnapshot(
      query(collection(db, 'portalInbox'), where('senderId', '==', myId), limit(300)),
      (snap) => handleInboxSnap(snap, false),
      (err) => {
        console.warn('Realtime inbox sent listener error:', err);
      }
    );

    let annReady = false;
    const unsubAnn = onSnapshot(
      query(collection(db, 'portalAnnouncements'), orderBy('createdAt', 'desc'), limit(20)),
      (snap) => {
        if (!annReady) {
          annReady = true;
          return;
        }
        for (const change of snap.docChanges()) {
          if (change.type === 'added') {
            const x = change.doc.data();
            const createdAt = tsToIso(x.createdAt);
            const ann: PortalAnnouncement = {
              announcementId: String(x.announcementId),
              title: String(x.title),
              content: String(x.content || ''),
              category: (x.category as AnnouncementCategory) || 'information',
              pinned: Boolean(x.pinned),
              linkUrl: String(x.linkUrl || ''),
              imageUrl: String(x.imageUrl || ''),
              authorName: String(x.authorName || 'Administration'),
              authorId: x.authorId ? String(x.authorId) : undefined,
              authorRole: x.authorRole === 'tenant' ? 'tenant' : x.authorRole === 'admin' ? 'admin' : undefined,
              lotNumber: x.lotNumber !== undefined ? Number(x.lotNumber) : undefined,
              hidden: Boolean(x.hidden),
              expiresAt: x.expiresAt ? String(x.expiresAt) : computePostExpiresAt(createdAt),
              createdAt,
              updatedAt: tsToIso(x.updatedAt),
            };
            if (getPostExpiryInfo(ann).expired) continue;
            if (currentUser.role !== 'admin' && ann.hidden) continue;
            handlers.onAnnouncement?.(ann);
          } else {
            handlers.onCondoUpdated?.();
          }
        }
      },
      (err) => {
        console.warn('Realtime announcements listener error:', err);
      }
    );

    let reactReady = false;
    const unsubReact = onSnapshot(
      query(collection(db, 'portalReactions'), limit(500)),
      () => {
        if (!reactReady) {
          reactReady = true;
          return;
        }
        handlers.onSocialUpdated?.();
      },
      (err) => {
        console.warn('Realtime reactions listener error:', err);
      }
    );

    let cmtReady = false;
    const unsubCmt = onSnapshot(
      query(collection(db, 'portalComments'), orderBy('createdAt', 'asc'), limit(500)),
      () => {
        if (!cmtReady) {
          cmtReady = true;
          return;
        }
        handlers.onSocialUpdated?.();
      },
      (err) => {
        console.warn('Realtime comments listener error:', err);
      }
    );

    return () => {
      window.clearInterval(heartbeatTimer);
      unsubChat();
      unsubPresence();
      unsubInboxRecv();
      unsubInboxSent();
      unsubAnn();
      unsubReact();
      unsubCmt();
    };
  },
};
