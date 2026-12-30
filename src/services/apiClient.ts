import type {
  ChatAttachment,
  InboxContact,
  OnlineUser,
  PortalAnnouncement,
  PortalChatMessage,
  PortalExpense,
  PortalInboxMessage,
  PortalPayment,
  PortalSettings,
  PortalStateResponse,
  PortalUser,
} from '../types/portal';

// Token lives strictly in JS memory (never localStorage or sessionStorage)
let authToken: string | null = null;

export function setSessionToken(token: string | null) {
  authToken = token;
}

export function getSessionToken(): string | null {
  return authToken;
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
        'Le serveur backend (/api) n’est pas actif sur cet hébergement. Ouvrez l’application publiée ou un serveur Node.js (npm run start).',
        res.status,
        true
      );
    }
    throw new ApiError(serverError || `HTTP ${res.status}`, res.status, false);
  }
  if (!isJson) {
    throw new ApiError(
      'Réponse serveur inattendue (hébergement statique sans serveur Node.js).',
      res.status,
      true
    );
  }
  return data as T;
}

export const api = {
  authStatus: () =>
    apiRequest<{ adminSetupRequired: boolean; envOverrideActive: boolean; condoName: string }>(
      '/api/auth/status'
    ),

  adminSetup: (username: string, password: string) =>
    apiRequest<{ token: string; user: PortalUser }>('/api/auth/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  adminLogin: (username: string, password: string) =>
    apiRequest<{ token: string; user: PortalUser }>('/api/auth/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  updateAdminCredentials: (currentPassword: string, newUsername: string, newPassword: string) =>
    apiRequest<{ ok: boolean; username: string }>('/api/auth/admin/credentials', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newUsername, newPassword }),
    }),

  tenantRegister: (payload: { lotNumber: number; fullName: string; phone: string; password: string }) =>
    apiRequest<{ token: string; user: PortalUser }>('/api/auth/tenant/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  tenantLogin: (lotNumber: number, password: string) =>
    apiRequest<{ token: string; user: PortalUser }>('/api/auth/tenant/login', {
      method: 'POST',
      body: JSON.stringify({ lotNumber, password }),
    }),

  getState: () => apiRequest<PortalStateResponse>('/api/condo/state'),

  uploadImage: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiRequest<{ url: string; mime: string }>('/api/uploads', {
      method: 'POST',
      body: fd,
    });
  },

  updateSettings: (patch: Partial<PortalSettings>) =>
    apiRequest<PortalSettings>('/api/condo/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  updateUnit: (
    lotNumber: number,
    patch: { ownerName?: string; email?: string; phone?: string; building?: string; floor?: string; surfaceM2?: number }
  ) =>
    apiRequest(`/api/condo/units/${lotNumber}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  resetTenantPassword: (lotNumber: number, newPassword: string) =>
    apiRequest<{ ok: boolean }>(`/api/condo/units/${lotNumber}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),

  createCampaign: (payload: {
    title: string;
    description: string;
    amountPerUnit: number;
    dueDate: string;
    makeActive: boolean;
  }) =>
    apiRequest('/api/condo/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload),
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
    apiRequest<PortalPayment>('/api/condo/payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  reviewPayment: (paymentId: string, approve: boolean) =>
    apiRequest<PortalPayment>(`/api/condo/payments/${paymentId}/review`, {
      method: 'POST',
      body: JSON.stringify({ approve }),
    }),

  createExpense: (payload: Partial<PortalExpense>) =>
    apiRequest<PortalExpense>('/api/condo/expenses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateExpense: (expenseId: string, patch: Partial<PortalExpense>) =>
    apiRequest<PortalExpense>(`/api/condo/expenses/${expenseId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteExpense: (expenseId: string) =>
    apiRequest<{ ok: boolean }>(`/api/condo/expenses/${expenseId}`, {
      method: 'DELETE',
    }),

  createAnnouncement: (payload: Partial<PortalAnnouncement>) =>
    apiRequest<PortalAnnouncement>('/api/condo/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAnnouncement: (id: string, patch: Partial<PortalAnnouncement>) =>
    apiRequest<PortalAnnouncement>(`/api/condo/announcements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteAnnouncement: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/condo/announcements/${id}`, {
      method: 'DELETE',
    }),

  sendReminders: (lotNumbers: number[], title: string, message: string) =>
    apiRequest<{ ok: boolean; count: number }>('/api/condo/reminders', {
      method: 'POST',
      body: JSON.stringify({ lotNumbers, title, message }),
    }),

  getChat: () =>
    apiRequest<{ messages: PortalChatMessage[]; online: OnlineUser[] }>('/api/chat/messages'),

  sendChat: (text: string, attachment?: ChatAttachment | null) =>
    apiRequest<PortalChatMessage>('/api/chat/messages', {
      method: 'POST',
      body: JSON.stringify({ text, attachment }),
    }),

  deleteChat: (messageId: string) =>
    apiRequest<{ ok: boolean }>(`/api/chat/messages/${messageId}`, {
      method: 'DELETE',
    }),

  getInbox: () =>
    apiRequest<{ messages: PortalInboxMessage[]; contacts: InboxContact[] }>('/api/inbox/messages'),

  sendInbox: (recipientId: string, text: string, attachment?: ChatAttachment | null) =>
    apiRequest<PortalInboxMessage>('/api/inbox/messages', {
      method: 'POST',
      body: JSON.stringify({ recipientId, text, attachment }),
    }),

  markInboxRead: (partnerId: string) =>
    apiRequest<{ ok: boolean }>('/api/inbox/read', {
      method: 'POST',
      body: JSON.stringify({ partnerId }),
    }),
};

export interface WsEventHandlers {
  onChatCreated?: (msg: PortalChatMessage) => void;
  onChatDeleted?: (messageId: string) => void;
  onInboxCreated?: (msg: PortalInboxMessage) => void;
  onPresence?: (online: OnlineUser[]) => void;
  onAnnouncement?: (ann: PortalAnnouncement) => void;
  onCondoUpdated?: () => void;
}

export function createRealtimeSocket(token: string, handlers: WsEventHandlers) {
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
          handlers.onChatCreated?.(data.message as PortalChatMessage);
        } else if (data.type === 'chat:deleted' && data.messageId) {
          handlers.onChatDeleted?.(data.messageId);
        } else if (data.type === 'inbox:created' && data.message) {
          handlers.onInboxCreated?.(data.message as PortalInboxMessage);
        } else if ((data.type === 'presence:update' || data.type === 'auth:ok') && Array.isArray(data.online)) {
          handlers.onPresence?.(data.online);
        } else if (data.type === 'announcement:created' && data.announcement) {
          handlers.onAnnouncement?.(data.announcement);
        } else if (data.type === 'condo:updated') {
          handlers.onCondoUpdated?.();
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
