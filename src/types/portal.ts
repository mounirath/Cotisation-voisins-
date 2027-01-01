import type { ExpenseCategory, CurrencyCode, LangCode, PaymentMethod, PaymentRecordStatus, PaymentUnitStatus } from './condo';

export type ExpenseKind = 'completed' | 'planned';
export type PlannedStatus = 'planned' | 'approved' | 'in_progress' | 'completed';
export type AnnouncementCategory =
  | 'travaux'
  | 'reunion'
  | 'securite'
  | 'entretien'
  | 'information';

export interface PortalUser {
  id: string; // 'admin' or 'lot_01'..'lot_40'
  role: 'admin' | 'tenant';
  name: string;
  username?: string;
  lotNumber: number; // 0 for admin, 1..40 for tenant
}

export interface PortalSettings {
  name: string;
  address: string;
  currency: CurrencyCode;
  totalUnits: number;
  syndicName: string;
  bankName: string;
  iban: string;
  defaultAmount: number;
  heroImageUrl?: string;
  updatedAt: string;
}

export type AccessKeyStatus = 'none' | 'active' | 'used' | 'revoked';

export interface GeneratedAccessKey {
  unitId: string;
  lotNumber: number;
  ownerName?: string;
  accessKey: string;
  keyHint: string;
  status: AccessKeyStatus;
  createdAt: string;
}

export interface GeneratedNeighborPassword {
  unitId: string;
  lotNumber: number;
  ownerName?: string;
  password: string;
  createdAt: string;
}

export interface TenantPasswordResult {
  ok: boolean;
  hasPassword: boolean;
  unitId?: string;
  lotNumber?: number;
  ownerName?: string;
  password?: string;
  createdAt?: string;
}

export interface PasswordResetRequest {
  unitId: string;
  lotNumber: number;
  contact: string;
  note: string;
  status: 'pending';
  createdAt: string;
}

export interface PortalUnit {
  unitId: string;
  lotNumber: number;
  ownerName: string;
  email: string;
  phone: string;
  building: string;
  floor: string;
  surfaceM2: number;
  hasPassword?: boolean;
  accessKeyHint?: string;
  accessKeyStatus?: AccessKeyStatus;
  accessKeyCreatedAt?: string;
  accessKeyUsedAt?: string;
}

export interface PortalCampaign {
  campaignId: string;
  title: string;
  description: string;
  amountPerUnit: number;
  dueDate: string;
  status: 'active' | 'closed' | 'draft';
  createdAt: string;
}

export interface PortalUnitStatus {
  statusId: string;
  campaignId: string;
  unitId: string;
  lotNumber: number;
  amountDue: number;
  amountPaid: number;
  status: PaymentUnitStatus;
  lastPaymentDate: string;
  reminderCount: number;
  lastReminderAt: string;
}

export interface PortalPayment {
  paymentId: string;
  campaignId: string;
  unitId: string;
  lotNumber: number;
  payerName: string;
  amount: number;
  paymentDate: string;
  method: PaymentMethod;
  reference: string;
  proofUrl: string;
  status: PaymentRecordStatus;
  receiptNumber: string;
  notes: string;
  createdAt: string;
}

export interface PortalExpense {
  expenseId: string;
  kind: ExpenseKind;
  plannedStatus: PlannedStatus;
  title: string;
  description: string;
  amount: number;
  expenseDate: string;
  category: ExpenseCategory;
  vendor: string;
  receiptRef: string;
  receiptUrl: string;
  priority: 'low' | 'medium' | 'high';
  createdAt: string;
  updatedAt: string;
}

export type ReactionType = 'like' | 'love' | 'care' | 'haha' | 'wow' | 'sad';

export interface PortalReaction {
  reactionId: string;
  announcementId: string;
  actorId: string;
  actorName: string;
  lotNumber: number;
  type: ReactionType;
  updatedAt: string;
}

export interface PortalComment {
  commentId: string;
  announcementId: string;
  authorId: string;
  authorName: string;
  authorRole: 'admin' | 'tenant';
  lotNumber: number;
  text: string;
  createdAt: string;
}

export interface PortalAnnouncement {
  announcementId: string;
  title: string;
  content: string;
  category: AnnouncementCategory;
  pinned: boolean;
  linkUrl: string;
  imageUrl: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatAttachment {
  type: 'image' | 'link';
  url: string;
  label?: string;
}

export interface PortalChatMessage {
  messageId: string;
  senderId: string;
  senderName: string;
  senderRole: 'admin' | 'tenant';
  lotNumber: number;
  text: string;
  attachment?: ChatAttachment | null;
  createdAt: string;
}

export interface PortalInboxMessage {
  messageId: string;
  senderId: string;
  senderName: string;
  senderRole: 'admin' | 'tenant';
  senderLot: number;
  recipientId: string;
  text: string;
  attachment?: ChatAttachment | null;
  read: boolean;
  createdAt: string;
}

export interface InboxContact {
  id: string;
  label: string;
  lotNumber: number;
  role: 'admin' | 'tenant';
}

export interface OnlineUser {
  id: string;
  name: string;
  role: 'admin' | 'tenant';
  lotNumber: number;
}

export interface PortalAuditLog {
  logId: string;
  action: string;
  entityType: string;
  entityId: string;
  actor: string;
  summary: string;
  amount: number;
  createdAt: string;
}

export interface PortalSummary {
  totalCollected: number;
  totalSpent: number;
  totalPlanned: number;
  netBalance: number;
  paidCount: number;
}

export interface PortalStateResponse {
  role: 'admin' | 'tenant';
  adminUsername?: string;
  envOverrideActive?: boolean;
  settings: PortalSettings;
  units?: PortalUnit[];
  myUnit?: PortalUnit | null;
  neighborsDirectory?: { unitId: string; lotNumber: number; label: string }[];
  campaigns: PortalCampaign[];
  unitStatuses?: PortalUnitStatus[];
  myStatuses?: PortalUnitStatus[];
  payments?: PortalPayment[];
  myPayments?: PortalPayment[];
  expenses: PortalExpense[];
  announcements: PortalAnnouncement[];
  auditLogs?: PortalAuditLog[];
  passwordResetRequests?: PasswordResetRequest[];
  summary: PortalSummary;
  unreadInboxCount: number;
}

export const ANNOUNCEMENT_LABELS: Record<LangCode, Record<AnnouncementCategory, string>> = {
  fr: {
    travaux: 'Travaux',
    reunion: 'Réunion',
    securite: 'Sécurité',
    entretien: 'Entretien',
    information: 'Information',
  },
  ar: {
    travaux: 'أشغال',
    reunion: 'اجتماع',
    securite: 'أمن',
    entretien: 'صيانة',
    information: 'إعلان عام',
  },
};

export const PLANNED_STATUS_LABELS: Record<LangCode, Record<PlannedStatus, string>> = {
  fr: {
    planned: 'Prévu',
    approved: 'Approuvé',
    in_progress: 'En cours',
    completed: 'Accompli',
  },
  ar: {
    planned: 'مخطط',
    approved: 'معتمد',
    in_progress: 'قيد الإنجاز',
    completed: 'مكتمل',
  },
};

const SAFE_RASTER_DATA_URL = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export function safeRenderUrl(raw?: string | null): string {
  if (!raw) return '';
  const s = raw.trim();
  if (s.startsWith('/api/uploads/')) return s;
  if (s.length <= 260_000 && SAFE_RASTER_DATA_URL.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return '';
  } catch {
    return '';
  }
}
