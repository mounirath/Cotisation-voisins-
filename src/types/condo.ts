import type { Timestamp } from 'firebase/firestore';

export type CurrencyCode = 'DA' | 'EUR' | 'MAD' | 'TND' | 'USD';
export type UserRole = 'syndic' | 'voisin';
export type LangCode = 'fr' | 'ar';
export type PaymentUnitStatus = 'paid' | 'partial' | 'pending' | 'overdue';
export type PaymentMethod = 'cash' | 'transfer' | 'check';
export type PaymentRecordStatus = 'pending_validation' | 'validated' | 'rejected';
export type CampaignStatus = 'active' | 'closed' | 'draft';
export type ExpenseCategory =
  | 'ascenseur'
  | 'eclairage'
  | 'entretien'
  | 'plomberie'
  | 'securite'
  | 'jardinage'
  | 'administratif'
  | 'autre';
export type NotificationType =
  | 'campaign'
  | 'payment_confirmed'
  | 'payment_rejected'
  | 'reminder'
  | 'expense';
export type AuditEntityType =
  | 'campaign'
  | 'unit'
  | 'payment'
  | 'expense'
  | 'notification'
  | 'settings'
  | 'lotClaim';
export type LotClaimStatus = 'pending' | 'approved' | 'rejected';

// Validation constants synchronized with firebase-blueprint.json & firestore.rules
export const LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  HTTPS_URL_PATTERN: /^https:\/\/.+/,
  NAME_MAX: 120,
  ADDRESS_MAX: 240,
  EMAIL_MAX: 180,
  PHONE_MAX: 40,
  TITLE_MAX: 160,
  EXPENSE_TITLE_MAX: 180,
  DESC_MAX: 1000,
  EXPENSE_DESC_MAX: 1200,
  REF_MAX: 100,
  URL_MAX: 500,
  NOTES_MAX: 600,
  VENDOR_MAX: 140,
  TOTAL_UNITS: 40,
} as const;

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'ascenseur',
  'eclairage',
  'entretien',
  'plomberie',
  'securite',
  'jardinage',
  'administratif',
  'autre',
];

export const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'transfer', 'check'];
export const CURRENCIES: CurrencyCode[] = ['DA', 'EUR', 'MAD', 'TND', 'USD'];

export interface CondoSettings {
  name: string;
  address?: string;
  currency: CurrencyCode;
  totalUnits: number;
  syndicName?: string;
  bankName?: string;
  iban?: string;
  defaultAmount?: number;
  initialized: boolean;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  role: UserRole;
  lotNumber: number; // 0 if unassigned, 1..40 otherwise
  preferredLang: LangCode;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Unit {
  unitId: string; // unit_01 .. unit_40
  lotNumber: number; // 1 .. 40
  ownerName: string;
  email: string;
  phone: string;
  building: string;
  floor: string;
  surfaceM2?: number;
  ownerUid: string; // '' if not yet linked to a Google account
  updatedAt?: Timestamp;
}

export interface Campaign {
  campaignId: string;
  title: string;
  description: string;
  amountPerUnit: number;
  dueDate: string; // YYYY-MM-DD
  status: CampaignStatus;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UnitStatus {
  statusId: string; // `${campaignId}_${unitId}`
  campaignId: string;
  unitId: string;
  lotNumber: number;
  ownerUid: string;
  amountDue: number;
  amountPaid: number;
  status: PaymentUnitStatus;
  lastPaymentDate: string;
  reminderCount: number;
  lastReminderAt: string;
  updatedAt?: Timestamp;
}

export interface Payment {
  paymentId: string;
  campaignId: string;
  unitId: string;
  lotNumber: number;
  payerUid: string;
  payerName: string;
  amount: number;
  paymentDate: string; // YYYY-MM-DD
  method: PaymentMethod;
  reference: string;
  proofUrl: string;
  status: PaymentRecordStatus;
  receiptNumber: string;
  notes: string;
  createdBy: string;
  validatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Expense {
  expenseId: string;
  title: string;
  description: string;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  category: ExpenseCategory;
  vendor: string;
  receiptRef: string;
  receiptUrl: string;
  visibility: 'public';
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TreasurySummary {
  totalCollected: number;
  totalSpent: number;
  netBalance: number;
  totalExpected: number;
  paidCount: number;
  partialCount: number;
  pendingCount: number;
  overdueCount: number;
  totalUnits: number;
  activeCampaignId: string;
  activeCampaignTitle: string;
  activeCampaignDueDate: string;
  activeCampaignAmount: number;
  updatedAt?: Timestamp;
}

export interface NotificationItem {
  notificationId: string;
  targetUid: string; // 'all' or specific uid
  targetLot: number; // 0 for all, 1..40 otherwise
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface AuditLog {
  logId: string;
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  actorUid: string;
  actorEmail: string;
  summary: string;
  amount: number;
  createdAt?: Timestamp;
}

export interface LotClaim {
  claimId: string;
  uid: string;
  email: string;
  displayName: string;
  phone: string;
  requestedLotNumber: number;
  unitId: string;
  note: string;
  status: LotClaimStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EnrichedUnit {
  unit: Unit;
  status: UnitStatus;
}

export function unitIdFromNumber(lotNumber: number): string {
  const padded = String(Math.max(1, Math.min(40, Math.floor(lotNumber)))).padStart(2, '0');
  return `unit_${padded}`;
}

export function clampString(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function safeHttpsUrl(raw: string): string {
  const trimmed = raw.trim().slice(0, LIMITS.URL_MAX);
  if (!trimmed) return '';
  return LIMITS.HTTPS_URL_PATTERN.test(trimmed) ? trimmed : '';
}

export function isValidId(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && LIMITS.ID_PATTERN.test(id);
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeUnitPaymentStatus(
  amountPaid: number,
  amountDue: number,
  dueDate: string
): PaymentUnitStatus {
  if (amountDue <= 0) return 'paid';
  if (amountPaid >= amountDue - 0.01) return 'paid';
  if (amountPaid > 0) return 'partial';
  if (dueDate && dueDate < todayIsoDate()) return 'overdue';
  return 'pending';
}
