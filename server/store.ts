import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface PasswordHash {
  salt: string;
  hash: string;
}

export interface ServerAdminCredentials {
  username: string;
  password: PasswordHash;
  updatedAt: string;
}

export interface ServerUnit {
  unitId: string;
  lotNumber: number;
  ownerName: string;
  email: string;
  phone: string;
  building: string;
  floor: string;
  surfaceM2: number;
  tenantPasswordHash?: PasswordHash | null;
  accessKeyHash?: string | null;
  accessKeyHint?: string;
  accessKeyStatus?: 'none' | 'active' | 'used' | 'revoked';
  accessKeyCreatedAt?: string;
  accessKeyUsedAt?: string;
  updatedAt: string;
}

export interface ServerCampaign {
  campaignId: string;
  title: string;
  description: string;
  amountPerUnit: number;
  dueDate: string;
  status: 'active' | 'closed' | 'draft';
  createdAt: string;
}

export interface ServerUnitStatus {
  statusId: string;
  campaignId: string;
  unitId: string;
  lotNumber: number;
  amountDue: number;
  amountPaid: number;
  status: 'paid' | 'partial' | 'pending' | 'overdue';
  lastPaymentDate: string;
  reminderCount: number;
  lastReminderAt: string;
}

export interface ServerPayment {
  paymentId: string;
  campaignId: string;
  unitId: string;
  lotNumber: number;
  payerName: string;
  amount: number;
  paymentDate: string;
  method: 'cash' | 'transfer' | 'check';
  reference: string;
  proofUrl: string;
  status: 'pending_validation' | 'validated' | 'rejected';
  receiptNumber: string;
  notes: string;
  createdAt: string;
}

export type ExpenseKind = 'completed' | 'planned';
export type PlannedStatus = 'planned' | 'approved' | 'in_progress' | 'completed';
export type ExpenseCategory =
  | 'ascenseur'
  | 'eclairage'
  | 'entretien'
  | 'plomberie'
  | 'securite'
  | 'jardinage'
  | 'administratif'
  | 'autre';

export interface ServerExpense {
  expenseId: string;
  kind: ExpenseKind; // 'completed' = travaux accomplis, 'planned' = futurs travaux prévus
  plannedStatus: PlannedStatus;
  title: string;
  description: string;
  amount: number;
  expenseDate: string; // date réalisée ou date prévue
  category: ExpenseCategory;
  vendor: string;
  receiptRef: string;
  receiptUrl: string;
  priority: 'low' | 'medium' | 'high';
  createdAt: string;
  updatedAt: string;
}

export type AnnouncementCategory =
  | 'travaux'
  | 'reunion'
  | 'securite'
  | 'entretien'
  | 'information';

export interface ServerAnnouncement {
  announcementId: string;
  title: string;
  content: string;
  category: AnnouncementCategory;
  pinned: boolean;
  linkUrl: string;
  imageUrl: string;
  authorName: string;
  authorId?: string;
  authorRole?: 'admin' | 'tenant';
  lotNumber?: number;
  hidden?: boolean;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatAttachment {
  type: 'image' | 'link';
  url: string;
  label?: string;
}

export interface ServerChatMessage {
  messageId: string;
  senderId: string; // 'admin' or 'lot_01'..'lot_40'
  senderName: string;
  senderRole: 'admin' | 'tenant';
  lotNumber: number; // 0 for admin
  text: string;
  attachment?: ChatAttachment | null;
  createdAt: string;
}

export interface ServerInboxMessage {
  messageId: string;
  senderId: string; // 'admin' or 'lot_01'..'lot_40'
  senderName: string;
  senderRole: 'admin' | 'tenant';
  senderLot: number;
  recipientId: string; // 'admin' or 'lot_01'..'lot_40'
  text: string;
  attachment?: ChatAttachment | null;
  read: boolean;
  createdAt: string;
}

export interface ServerAuditLog {
  logId: string;
  action: string;
  entityType: string;
  entityId: string;
  actor: string;
  summary: string;
  amount: number;
  createdAt: string;
}

export interface ServerSettings {
  name: string;
  address: string;
  currency: 'DA' | 'EUR' | 'MAD' | 'TND' | 'USD';
  totalUnits: number;
  syndicName: string;
  bankName: string;
  iban: string;
  defaultAmount: number;
  heroImageUrl?: string;
  updatedAt: string;
}

export interface ServerPasswordResetRequest {
  unitId: string;
  lotNumber: number;
  contact: string;
  note: string;
  status: 'pending';
  createdAt: string;
}

export type ServerReactionType = 'like' | 'love' | 'care' | 'haha' | 'wow' | 'sad';

export interface ServerReaction {
  reactionId: string;
  announcementId: string;
  actorId: string;
  actorName: string;
  lotNumber: number;
  type: ServerReactionType;
  updatedAt: string;
}

export interface ServerComment {
  commentId: string;
  announcementId: string;
  authorId: string;
  authorName: string;
  authorRole: 'admin' | 'tenant';
  lotNumber: number;
  text: string;
  createdAt: string;
}

export interface ServerDatabase {
  adminCredentials: ServerAdminCredentials | null;
  settings: ServerSettings;
  units: ServerUnit[];
  campaigns: ServerCampaign[];
  unitStatuses: ServerUnitStatus[];
  payments: ServerPayment[];
  expenses: ServerExpense[];
  announcements: ServerAnnouncement[];
  reactions: ServerReaction[];
  comments: ServerComment[];
  chatMessages: ServerChatMessage[];
  inboxMessages: ServerInboxMessage[];
  auditLogs: ServerAuditLog[];
  passwordResetRequests: ServerPasswordResetRequest[];
}

export const DATA_DIR = path.resolve(process.cwd(), '.data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

export function ensureDirectories() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function hashPassword(password: string): PasswordHash {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, stored: PasswordHash): boolean {
  const derived = crypto.scryptSync(password, stored.salt, 64);
  const expected = Buffer.from(stored.hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function safeEqualStrings(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function safeExternalUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 600);
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/uploads/') && /^\/api\/uploads\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif)$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function unitIdFromLot(lot: number): string {
  return `lot_${String(Math.max(1, Math.min(40, Math.floor(lot)))).padStart(2, '0')}`;
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const SAMPLE_NAMES = [
  'Karim Benali', 'Amina Boudiaf', 'Youssef Mansouri', 'Nadia Haddad', 'Sofiane Khelifi',
  'Salima Merabet', 'Rachid Toumi', 'Meriem Zerrouki', 'Mourad Saidi', 'Fatima Chergui',
  'Tarek Rahmani', 'Houda Benmoussa', 'Kamel Belkacem', 'Lina Ferhat', 'Bilal Djebbar',
  'Kenza Amrani', 'Nabil Hamidi', 'Sabrina Meziane', 'Omar Larbi', 'Imane Bouaziz',
  'Hicham Guendouz', 'Djamila Slimani', 'Farid Bendaho', 'Rania Tahri', 'Walid Khalfallah',
  'Samia Ouali', 'Adel Boukhelifa', 'Yasmine Kaci', 'Mehdi Sellami', 'Asma Rezzoug',
  'Zaki Boukhalfa', 'Siham Chikhi', 'Riyad Bencherif', 'Nawel Madani', 'Amine Mokhtari',
  'Chaima Brahimi', 'Hakim Aouad', 'Soraya Benyahia', 'Reda Khettab', 'Malika Seddiki',
];

function createInitialDatabase(): ServerDatabase {
  const now = new Date().toISOString();
  const defaultAmount = 5000;
  const campaignId = 'camp_2026_t4';
  const dueDate = '2026-12-31';

  const units: ServerUnit[] = [];
  const unitStatuses: ServerUnitStatus[] = [];
  const payments: ServerPayment[] = [];

  for (let i = 1; i <= 40; i++) {
    const unitId = unitIdFromLot(i);
    const building = i <= 20 ? 'Bloc A' : 'Bloc B';
    const floorNum = Math.floor(((i - 1) % 20) / 4);
    const floor = floorNum === 0 ? 'RDC' : `${floorNum}e étage`;
    const ownerName = SAMPLE_NAMES[i - 1];

    units.push({
      unitId,
      lotNumber: i,
      ownerName,
      email: `lot${String(i).padStart(2, '0')}@batiment54.dz`,
      phone: `0550 ${String(10 + i).padStart(2, '0')} ${String(20 + (i % 70)).padStart(2, '0')} ${String(30 + ((i * 3) % 60)).padStart(2, '0')}`,
      building,
      floor,
      surfaceM2: 85 + (i % 4) * 15,
      tenantPasswordHash: null,
      updatedAt: now,
    });

    let paid = 0;
    let status: ServerUnitStatus['status'] = 'pending';
    let lastDate = '';
    const method: ServerPayment['method'] = i % 3 === 0 ? 'transfer' : i % 5 === 0 ? 'check' : 'cash';

    if (i <= 26) {
      paid = defaultAmount;
      status = 'paid';
      lastDate = `2026-12-${String(1 + ((i * 2) % 26)).padStart(2, '0')}`;
    } else if (i <= 32) {
      paid = i % 2 === 0 ? 2500 : 3000;
      status = 'partial';
      lastDate = `2026-12-${String(10 + (i % 15)).padStart(2, '0')}`;
    } else if (i <= 36) {
      paid = 0;
      status = 'pending';
    } else {
      paid = 0;
      status = 'overdue';
    }

    unitStatuses.push({
      statusId: `${campaignId}_${unitId}`,
      campaignId,
      unitId,
      lotNumber: i,
      amountDue: defaultAmount,
      amountPaid: paid,
      status,
      lastPaymentDate: lastDate,
      reminderCount: status === 'overdue' ? 1 : 0,
      lastReminderAt: status === 'overdue' ? '2026-12-20' : '',
    });

    if (paid > 0) {
      payments.push({
        paymentId: `pay_init_${String(i).padStart(2, '0')}`,
        campaignId,
        unitId,
        lotNumber: i,
        payerName: ownerName,
        amount: paid,
        paymentDate: lastDate,
        method,
        reference: method === 'transfer' ? `VIR-2026-${1000 + i}` : method === 'check' ? `CHQ-${4400 + i}` : '',
        proofUrl: '',
        status: 'validated',
        receiptNumber: `REC-2026-${String(i).padStart(4, '0')}`,
        notes: paid === defaultAmount ? 'Cotisation T4 2026 réglée.' : 'Versement partiel T4 2026.',
        createdAt: now,
      });
    }
  }

  const expenses: ServerExpense[] = [
    {
      expenseId: 'exp_done_01',
      kind: 'completed',
      plannedStatus: 'completed',
      title: 'Révision & maintenance ascenseur Bloc A',
      description: 'Contrôle des câbles, remplacement des capteurs de porte et graissage trimestriel.',
      amount: 24500,
      expenseDate: '2026-12-04',
      category: 'ascenseur',
      vendor: 'SARL LiftTech Maintenance',
      receiptRef: 'FAC-2026-081',
      receiptUrl: '',
      priority: 'high',
      createdAt: now,
      updatedAt: now,
    },
    {
      expenseId: 'exp_done_02',
      kind: 'completed',
      plannedStatus: 'completed',
      title: 'Éclairage hall et détecteurs LED paliers',
      description: 'Remplacement de 14 ampoules LED et installation de 3 détecteurs de mouvement.',
      amount: 9800,
      expenseDate: '2026-12-09',
      category: 'eclairage',
      vendor: 'Électro Lumière',
      receiptRef: 'FAC-2026-089',
      receiptUrl: '',
      priority: 'medium',
      createdAt: now,
      updatedAt: now,
    },
    {
      expenseId: 'exp_done_03',
      kind: 'completed',
      plannedStatus: 'completed',
      title: "Produits d'entretien & nettoyage commun",
      description: 'Désinfectants, détergents sols et prestation de ménage mensuelle.',
      amount: 14200,
      expenseDate: '2026-12-12',
      category: 'entretien',
      vendor: 'Hygiène Pro Services',
      receiptRef: 'FAC-2026-094',
      receiptUrl: '',
      priority: 'medium',
      createdAt: now,
      updatedAt: now,
    },
    {
      expenseId: 'exp_done_04',
      kind: 'completed',
      plannedStatus: 'completed',
      title: 'Réparation fuite colonne eau sous-sol',
      description: "Intervention urgente plomberie : joint haute pression et vanne d'arrêt générale.",
      amount: 16500,
      expenseDate: '2026-12-18',
      category: 'plomberie',
      vendor: 'Eurl PlombExpress',
      receiptRef: 'FAC-2026-102',
      receiptUrl: '',
      priority: 'high',
      createdAt: now,
      updatedAt: now,
    },
    {
      expenseId: 'exp_plan_01',
      kind: 'planned',
      plannedStatus: 'approved',
      title: 'Rénovation interphones & digicode entrée principale',
      description: 'Installation de 2 platines de rue avec badges magnétiques pour sécuriser le bâtiment 54.',
      amount: 38000,
      expenseDate: '2027-01-20',
      category: 'securite',
      vendor: 'SecurAccess DZ (Devis #412)',
      receiptRef: 'DEV-2027-011',
      receiptUrl: '',
      priority: 'high',
      createdAt: now,
      updatedAt: now,
    },
    {
      expenseId: 'exp_plan_02',
      kind: 'planned',
      plannedStatus: 'planned',
      title: 'Peinture cage d’escalier Bloc A & B',
      description: 'Rafraîchissement des murs et garde-corps du RDC jusqu’au 4e étage.',
      amount: 55000,
      expenseDate: '2027-02-15',
      category: 'entretien',
      vendor: 'Devis en cours',
      receiptRef: 'PREV-2027-02',
      receiptUrl: '',
      priority: 'medium',
      createdAt: now,
      updatedAt: now,
    },
    {
      expenseId: 'exp_plan_03',
      kind: 'planned',
      plannedStatus: 'in_progress',
      title: 'Étanchéité terrasse et évacuations pluviales',
      description: 'Vérification des siphons de toit et pose de bande d’étanchéité préventive.',
      amount: 29000,
      expenseDate: '2027-01-12',
      category: 'plomberie',
      vendor: 'Batipro Étanchéité',
      receiptRef: 'DEV-2026-308',
      receiptUrl: '',
      priority: 'high',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const announcements: ServerAnnouncement[] = [
    {
      announcementId: 'ann_01',
      title: 'Coupure d’eau programmée — Maintenance colonne principale',
      content:
        'Chers voisins du bâtiment 54, une coupure d’eau préventive aura lieu jeudi de 09h00 à 12h00 afin de vérifier le réducteur de pression au sous-sol. Merci de prévoir vos réserves.',
      category: 'travaux',
      pinned: true,
      linkUrl: '',
      imageUrl: '',
      authorName: 'Administration Bâtiment 54',
      createdAt: now,
      updatedAt: now,
    },
    {
      announcementId: 'ann_02',
      title: 'Assemblée générale des 40 voisins — Janvier 2027',
      content:
        'Ordre du jour : bilan des dépenses 2026, validation du devis interphones/digicode et calendrier de peinture des cages d’escalier. Votre présence est vivement souhaitée.',
      category: 'reunion',
      pinned: true,
      linkUrl: '',
      imageUrl: '',
      authorName: 'Administration Bâtiment 54',
      createdAt: now,
      updatedAt: now,
    },
    {
      announcementId: 'ann_03',
      title: 'Propreté des parties communes et horaires des déchets',
      content:
        'Pour le bien-être de tous les habitants, merci de ne laisser aucun carton ou sac dans les paliers et de sortir les ordures entre 19h00 et 22h00.',
      category: 'entretien',
      pinned: false,
      linkUrl: '',
      imageUrl: '',
      authorName: 'Administration Bâtiment 54',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const chatMessages: ServerChatMessage[] = [
    {
      messageId: 'msg_welcome_01',
      senderId: 'admin',
      senderName: 'Administration',
      senderRole: 'admin',
      lotNumber: 0,
      text: 'Bienvenue dans l’espace de discussion en direct du Bâtiment 54 ! Vous pouvez échanger entre voisins, partager des photos et des liens utiles.',
      attachment: null,
      createdAt: now,
    },
  ];

  return {
    adminCredentials: null,
    settings: {
      name: 'Résidence Bâtiment 54',
      address: 'Bâtiment 54 — 40 logements',
      currency: 'DA',
      totalUnits: 40,
      syndicName: 'Administration Bâtiment 54',
      bankName: 'BNA Agence Centrale',
      iban: '001 00412 0300048192 45',
      defaultAmount,
      heroImageUrl: '',
      updatedAt: now,
    },
    units,
    campaigns: [
      {
        campaignId,
        title: 'Cotisation Trimestrielle — T4 2026',
        description: 'Entretien ascenseurs, éclairage paliers, nettoyage et réserve travaux.',
        amountPerUnit: defaultAmount,
        dueDate,
        status: 'active',
        createdAt: now,
      },
    ],
    unitStatuses,
    payments,
    expenses,
    announcements,
    reactions: [],
    comments: [],
    chatMessages,
    inboxMessages: [],
    auditLogs: [
      {
        logId: 'log_init_01',
        action: 'init',
        entityType: 'settings',
        entityId: 'condo',
        actor: 'system',
        summary: 'Initialisation du registre du Bâtiment 54 (40 logements).',
        amount: 0,
        createdAt: now,
      },
    ],
    passwordResetRequests: [],
  };
}

let dbCache: ServerDatabase | null = null;

export function getDb(): ServerDatabase {
  ensureDirectories();
  if (dbCache) return dbCache;
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerDatabase>;
      dbCache = {
        ...(parsed as ServerDatabase),
        reactions: Array.isArray(parsed.reactions) ? parsed.reactions : [],
        comments: Array.isArray(parsed.comments) ? parsed.comments : [],
        passwordResetRequests: Array.isArray(parsed.passwordResetRequests)
          ? parsed.passwordResetRequests
          : [],
      };
      return dbCache;
    } catch {
      // Fallback to fresh store if corrupted
    }
  }
  dbCache = createInitialDatabase();
  saveDb(dbCache);
  return dbCache;
}

export function saveDb(db: ServerDatabase): void {
  ensureDirectories();
  const tmp = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, STORE_PATH);
}

export function addAudit(
  db: ServerDatabase,
  actor: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  amount = 0
): void {
  db.auditLogs.unshift({
    logId: createId('log'),
    action,
    entityType,
    entityId,
    actor,
    summary: summary.slice(0, 400),
    amount: Math.max(0, Number(amount) || 0),
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
}

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeAccessKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function generateAccessKey(lotNumber: number): { plainKey: string; keyHash: string; keyHint: string } {
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  }
  const lotStr = String(lotNumber).padStart(2, '0');
  const plainKey = `B54-${lotStr}-${code}`;
  return {
    plainKey,
    keyHash: hashAccessKey(plainKey),
    keyHint: `••••${code.slice(-4)}`,
  };
}

export function hashAccessKey(rawKey: string): string {
  return crypto.createHash('sha256').update(normalizeAccessKey(rawKey)).digest('hex');
}

export function verifyAccessKey(rawKey: string, storedHash?: string | null): boolean {
  if (!rawKey || !storedHash) return false;
  const computed = Buffer.from(hashAccessKey(rawKey), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const PASSWORD_SYMBOLS = '!@#$%&*?';

export function generateTenantPassword(length = 10, includeSymbols = false): string {
  const safeLen = Math.max(8, Math.min(24, Math.floor(length)));
  const alphabet = includeSymbols ? PASSWORD_ALPHABET + PASSWORD_SYMBOLS : PASSWORD_ALPHABET;
  const bytes = crypto.randomBytes(safeLen);
  let pwd = '';
  for (let i = 0; i < safeLen; i++) {
    pwd += alphabet[bytes[i] % alphabet.length];
  }
  return pwd;
}

export function sanitizeUnitForTenant(unit: ServerUnit, isSelf: boolean, isAdmin = false) {
  const base = {
    unitId: unit.unitId,
    lotNumber: unit.lotNumber,
    building: unit.building,
    floor: unit.floor,
    ownerName: isSelf ? unit.ownerName : `Voisin Lot #${unit.lotNumber}`,
    email: isSelf ? unit.email : '',
    phone: isSelf ? unit.phone : '',
    surfaceM2: isSelf ? unit.surfaceM2 : 0,
    hasPassword: Boolean(unit.tenantPasswordHash),
  };
  if (isAdmin) {
    return {
      ...base,
      accessKeyHint: unit.accessKeyHint || '',
      accessKeyStatus: unit.accessKeyStatus || (unit.accessKeyHash ? 'active' : 'none'),
      accessKeyCreatedAt: unit.accessKeyCreatedAt || '',
      accessKeyUsedAt: unit.accessKeyUsedAt || '',
    };
  }
  return base;
}

export function computeUnitStatus(
  paid: number,
  due: number,
  dueDate: string
): ServerUnitStatus['status'] {
  if (due <= 0) return 'paid';
  if (paid >= due - 0.01) return 'paid';
  if (paid > 0) return 'partial';
  if (dueDate && dueDate < todayIso()) return 'overdue';
  return 'pending';
}
