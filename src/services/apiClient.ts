import { firebasePortalApi } from './firebasePortalClient';
import type {
  ChatAttachment,
  GeneratedAccessKey,
  GeneratedNeighborPassword,
  InboxContact,
  OnlineUser,
  PortalAnnouncement,
  PortalChatMessage,
  PortalComment,
  PortalExpense,
  PortalInboxMessage,
  PortalPayment,
  PortalReaction,
  PortalSettings,
  PortalStateResponse,
  PortalUser,
  ReactionType,
  TenantPasswordResult,
} from '../types/portal';

// Token lives strictly in JS memory (never localStorage or sessionStorage)
let authToken: string | null = null;
let backendMode: 'node' | 'firebase' = 'node';

export function getBackendMode(): 'node' | 'firebase' {
  return backendMode;
}

export function setSessionToken(token: string | null) {
  authToken = token;
}

export function getSessionToken(): string | null {
  return authToken;
}

export async function logoutSession() {
  authToken = null;
  if (backendMode === 'firebase') {
    await firebasePortalApi.logout();
  }
}

export class ApiError extends Error {
  status: number;
  isBackendMissing: boolean;

  constructor(message: string, status: number, isBackendMissing = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isBackendMissing = isBackendMissing;
  }
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  if (!(options.body instanceof FormData) && options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    const serverError = (data as { error?: string }).error;
    const isBackendMissing =
      !isJson && (res.status === 404 || res.status === 405 || res.status === 502 || res.status === 503);
    if (isBackendMissing) {
      throw new ApiError(
        'Le serveur backend (/api) n’est pas actif sur cet hébergement.',
        res.status,
        true
      );
    }
    throw new ApiError(serverError || `HTTP ${res.status}`, res.status, false);
  }
  if (!isJson) {
    throw new ApiError('Réponse serveur inattendue.', res.status, true);
  }
  return data as T;
}

export const api = {
  authStatus: async () => {
    try {
      const res = await apiRequest<{
        adminSetupRequired: boolean;
        envOverrideActive: boolean;
        condoName: string;
        heroImageUrl?: string;
      }>('/api/auth/status');
      backendMode = 'node';
      return res;
    } catch (err) {
      if (err instanceof ApiError && !err.isBackendMissing) {
        throw err;
      }
      // Automatically switch to Firebase Firestore + Auth on static hosts (e.g. Vercel)
      backendMode = 'firebase';
      return firebasePortalApi.authStatus();
    }
  },

  adminSetup: (username: string, password: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.adminSetup(username, password)
      : apiRequest<{ token: string; user: PortalUser }>('/api/auth/admin/setup', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        }),

  adminLogin: (username: string, password: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.adminLogin(username, password)
      : apiRequest<{ token: string; user: PortalUser }>('/api/auth/admin/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        }),

  updateAdminCredentials: (currentPassword: string, newUsername: string, newPassword: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.updateAdminCredentials(currentPassword, newUsername, newPassword)
      : apiRequest<{ ok: boolean; username: string }>('/api/auth/admin/credentials', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newUsername, newPassword }),
        }),

  tenantRegister: (payload: {
    lotNumber: number;
    fullName: string;
    phone: string;
    password: string;
    accessKey: string;
  }) =>
    backendMode === 'firebase'
      ? firebasePortalApi.tenantRegister(payload)
      : apiRequest<{ token: string; user: PortalUser }>('/api/auth/tenant/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  tenantLogin: (lotNumber: number, password: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.tenantLogin(lotNumber, password)
      : apiRequest<{ token: string; user: PortalUser }>('/api/auth/tenant/login', {
          method: 'POST',
          body: JSON.stringify({ lotNumber, password }),
        }),

  requestPasswordReset: (payload: { lotNumber: number; contact: string; note?: string }) =>
    backendMode === 'firebase'
      ? firebasePortalApi.requestPasswordReset(payload)
      : apiRequest<{ ok: boolean }>('/api/auth/tenant/forgot-password', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  getState: () =>
    backendMode === 'firebase'
      ? firebasePortalApi.getState()
      : apiRequest<PortalStateResponse>('/api/condo/state'),

  uploadImage: (file: File) => {
    if (backendMode === 'firebase') return firebasePortalApi.uploadImage(file);
    const fd = new FormData();
    fd.append('file', file);
    return apiRequest<{ url: string; mime: string }>('/api/uploads', {
      method: 'POST',
      body: fd,
    });
  },

  updateSettings: (patch: Partial<PortalSettings>) =>
    backendMode === 'firebase'
      ? firebasePortalApi.updateSettings(patch)
      : apiRequest<PortalSettings>('/api/condo/settings', {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  updateUnit: (
    lotNumber: number,
    patch: { ownerName?: string; email?: string; phone?: string; building?: string; floor?: string; surfaceM2?: number }
  ) =>
    backendMode === 'firebase'
      ? firebasePortalApi.updateUnit(lotNumber, patch)
      : apiRequest(`/api/condo/units/${lotNumber}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  resetTenantPassword: (
    lotNumber: number,
    newPassword: string,
    autoGenerate = false,
    options?: { passwordLength?: number; includeSymbols?: boolean }
  ) =>
    backendMode === 'firebase'
      ? firebasePortalApi.resetTenantPassword(lotNumber, newPassword, autoGenerate, options)
      : apiRequest<TenantPasswordResult>(`/api/condo/units/${lotNumber}/reset-password`, {
          method: 'POST',
          body: JSON.stringify({
            newPassword,
            autoGenerate,
            passwordLength: options?.passwordLength,
            includeSymbols: options?.includeSymbols,
          }),
        }),

  generatePasswordsBatch: (
    forceAll = false,
    options?: { passwordLength?: number; includeSymbols?: boolean }
  ) =>
    backendMode === 'firebase'
      ? firebasePortalApi.generatePasswordsBatch(forceAll, options)
      : apiRequest<{ passwords: GeneratedNeighborPassword[]; skipped: number[] }>(
          '/api/condo/passwords/generate-batch',
          {
            method: 'POST',
            body: JSON.stringify({
              forceAll,
              passwordLength: options?.passwordLength,
              includeSymbols: options?.includeSymbols,
            }),
          }
        ),

  dismissPasswordReset: (lotNumber: number) =>
    backendMode === 'firebase'
      ? firebasePortalApi.dismissPasswordReset(lotNumber)
      : apiRequest<{ ok: boolean }>(`/api/condo/password-resets/${lotNumber}`, {
          method: 'DELETE',
        }),

  generateAccessKey: (lotNumber: number) =>
    backendMode === 'firebase'
      ? firebasePortalApi.generateAccessKey(lotNumber)
      : apiRequest<GeneratedAccessKey>(`/api/condo/units/${lotNumber}/access-key`, {
          method: 'POST',
        }),

  revokeAccessKey: (lotNumber: number) =>
    backendMode === 'firebase'
      ? firebasePortalApi.revokeAccessKey(lotNumber)
      : apiRequest<{ ok: boolean }>(`/api/condo/units/${lotNumber}/access-key`, {
          method: 'DELETE',
        }),

  generateAccessKeysBatch: (forceAll = false) =>
    backendMode === 'firebase'
      ? firebasePortalApi.generateAccessKeysBatch(forceAll)
      : apiRequest<{ keys: GeneratedAccessKey[] }>('/api/condo/access-keys/generate-batch', {
          method: 'POST',
          body: JSON.stringify({ forceAll }),
        }),

  createCampaign: (payload: {
    title: string;
    description: string;
    amountPerUnit: number;
    dueDate: string;
    makeActive: boolean;
  }) =>
    backendMode === 'firebase'
      ? firebasePortalApi.createCampaign(payload)
      : apiRequest('/api/condo/campaigns', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateCampaign: (
    campaignId: string,
    patch: {
      title?: string;
      description?: string;
      amountPerUnit?: number;
      dueDate?: string;
      status?: 'active' | 'closed' | 'draft';
    }
  ) =>
    backendMode === 'firebase'
      ? firebasePortalApi.updateCampaign(campaignId, patch)
      : apiRequest(`/api/condo/campaigns/${campaignId}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  deleteCampaign: (campaignId: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.deleteCampaign(campaignId)
      : apiRequest<{ ok: boolean }>(`/api/condo/campaigns/${campaignId}`, {
          method: 'DELETE',
        }),

  createPayment: (payload: {
    lotNumber?: number;
    campaignId: string;
    amount: number;
    paymentDate: string;
    method: 'cash' | 'transfer' | 'check';
    reference: string;
    proofUrl?: string;
    notes: string;
  }) =>
    backendMode === 'firebase'
      ? firebasePortalApi.createPayment(payload)
      : apiRequest<PortalPayment>('/api/condo/payments', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  reviewPayment: (paymentId: string, approve: boolean) =>
    backendMode === 'firebase'
      ? firebasePortalApi.reviewPayment(paymentId, approve)
      : apiRequest<PortalPayment>(`/api/condo/payments/${paymentId}/review`, {
          method: 'POST',
          body: JSON.stringify({ approve }),
        }),

  createExpense: (payload: Partial<PortalExpense>) =>
    backendMode === 'firebase'
      ? firebasePortalApi.createExpense(payload)
      : apiRequest<PortalExpense>('/api/condo/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateExpense: (expenseId: string, patch: Partial<PortalExpense>) =>
    backendMode === 'firebase'
      ? firebasePortalApi.updateExpense(expenseId, patch)
      : apiRequest<PortalExpense>(`/api/condo/expenses/${expenseId}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  deleteExpense: (expenseId: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.deleteExpense(expenseId)
      : apiRequest<{ ok: boolean }>(`/api/condo/expenses/${expenseId}`, {
          method: 'DELETE',
        }),

  createAnnouncement: (payload: Partial<PortalAnnouncement>) =>
    backendMode === 'firebase'
      ? firebasePortalApi.createAnnouncement(payload)
      : apiRequest<PortalAnnouncement>('/api/condo/announcements', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),

  updateAnnouncement: (id: string, patch: Partial<PortalAnnouncement>) =>
    backendMode === 'firebase'
      ? firebasePortalApi.updateAnnouncement(id, patch)
      : apiRequest<PortalAnnouncement>(`/api/condo/announcements/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),

  deleteAnnouncement: (id: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.deleteAnnouncement(id)
      : apiRequest<{ ok: boolean }>(`/api/condo/announcements/${id}`, {
          method: 'DELETE',
        }),

  getSocial: () =>
    backendMode === 'firebase'
      ? firebasePortalApi.getSocial()
      : apiRequest<{ reactions: PortalReaction[]; comments: PortalComment[] }>('/api/condo/social'),

  setReaction: (announcementId: string, type: ReactionType | null) =>
    backendMode === 'firebase'
      ? firebasePortalApi.setReaction(announcementId, type)
      : apiRequest<{ reaction: PortalReaction | null }>(
          `/api/condo/announcements/${announcementId}/reactions`,
          {
            method: 'POST',
            body: JSON.stringify({ type }),
          }
        ),

  addComment: (announcementId: string, text: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.addComment(announcementId, text)
      : apiRequest<PortalComment>(`/api/condo/announcements/${announcementId}/comments`, {
          method: 'POST',
          body: JSON.stringify({ text }),
        }),

  deleteComment: (commentId: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.deleteComment(commentId)
      : apiRequest<{ ok: boolean }>(`/api/condo/comments/${commentId}`, {
          method: 'DELETE',
        }),

  sendReminders: (lotNumbers: number[], title: string, message: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.sendReminders(lotNumbers, title, message)
      : apiRequest<{ ok: boolean; count: number }>('/api/condo/reminders', {
          method: 'POST',
          body: JSON.stringify({ lotNumbers, title, message }),
        }),

  getChat: () =>
    backendMode === 'firebase'
      ? firebasePortalApi.getChat()
      : apiRequest<{ messages: PortalChatMessage[]; online: OnlineUser[] }>('/api/chat/messages'),

  sendChat: (text: string, attachment?: ChatAttachment | null) =>
    backendMode === 'firebase'
      ? firebasePortalApi.sendChat(text, attachment)
      : apiRequest<PortalChatMessage>('/api/chat/messages', {
          method: 'POST',
          body: JSON.stringify({ text, attachment }),
        }),

  deleteChat: (messageId: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.deleteChat(messageId)
      : apiRequest<{ ok: boolean }>(`/api/chat/messages/${messageId}`, {
          method: 'DELETE',
        }),

  getInbox: () =>
    backendMode === 'firebase'
      ? firebasePortalApi.getInbox()
      : apiRequest<{ messages: PortalInboxMessage[]; contacts: InboxContact[] }>('/api/inbox/messages'),

  sendInbox: (recipientId: string, text: string, attachment?: ChatAttachment | null) =>
    backendMode === 'firebase'
      ? firebasePortalApi.sendInbox(recipientId, text, attachment)
      : apiRequest<PortalInboxMessage>('/api/inbox/messages', {
          method: 'POST',
          body: JSON.stringify({ recipientId, text, attachment }),
        }),

  markInboxRead: (partnerId: string) =>
    backendMode === 'firebase'
      ? firebasePortalApi.markInboxRead(partnerId)
      : apiRequest<{ ok: boolean }>('/api/inbox/read', {
          method: 'POST',
          body: JSON.stringify({ partnerId }),
        }),
};

export interface WsEventHandlers {
  onChatCreated?: (msg: PortalChatMessage, meta?: { silent?: boolean }) => void;
  onChatDeleted?: (messageId: string) => void;
  onInboxCreated?: (msg: PortalInboxMessage, meta?: { silent?: boolean }) => void;
  onInboxUpdated?: (msg: PortalInboxMessage) => void;
  onPresence?: (online: OnlineUser[]) => void;
  onAnnouncement?: (ann: PortalAnnouncement) => void;
  onCondoUpdated?: () => void;
  onSocialUpdated?: () => void;
}

export function createRealtimeSocket(token: string, handlers: WsEventHandlers) {
  if (backendMode === 'firebase') {
    return firebasePortalApi.subscribeRealtime(handlers);
  }

  let ws: WebSocket | null = null;
  let closedByUser = false;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closedByUser) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${window.location.host}/ws`);

    ws.onopen = () => {
      ws?.send(JSON.stringify({ type: 'auth', token }));
    };

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(String(ev.data)) as {
          type?: string;
          message?: unknown;
          messageId?: string;
          online?: OnlineUser[];
          announcement?: PortalAnnouncement;
        };
        if (data.type === 'chat:created' && data.message) {
          handlers.onChatCreated?.(data.message as PortalChatMessage, { silent: false });
        } else if (data.type === 'chat:deleted' && data.messageId) {
          handlers.onChatDeleted?.(data.messageId);
        } else if (data.type === 'inbox:created' && data.message) {
          handlers.onInboxCreated?.(data.message as PortalInboxMessage, { silent: false });
        } else if ((data.type === 'presence:update' || data.type === 'auth:ok') && Array.isArray(data.online)) {
          handlers.onPresence?.(data.online);
        } else if (data.type === 'announcement:created' && data.announcement) {
          handlers.onAnnouncement?.(data.announcement);
        } else if (data.type === 'condo:updated') {
          handlers.onCondoUpdated?.();
        } else if (data.type === 'social:updated') {
          handlers.onSocialUpdated?.();
        }
      } catch {
        // Ignore malformed event
      }
    };

    ws.onclose = () => {
      if (!closedByUser) {
        reconnectTimer = window.setTimeout(connect, 2500);
      }
    };
  };

  connect();

  return () => {
    closedByUser = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    ws?.close();
  };
}
