import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Newspaper,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { DICTIONARY, formatDate, formatMoney } from './i18n/translations';
import {
  api,
  createRealtimeSocket,
  getSessionToken,
  logoutSession,
  setSessionToken,
} from './services/apiClient';
import {
  CURRENCIES,
  type CurrencyCode,
  type EnrichedUnit,
  type LangCode,
  type PaymentMethod,
} from './types/condo';
import {
  type GeneratedNeighborPassword,
  type InboxContact,
  type OnlineUser,
  type PasswordResetRequest,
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
  type PortalSummary,
  type PortalUnit,
  type PortalUnitStatus,
  type PortalUser,
  type ReactionType,
} from './types/portal';
import { copyToClipboard } from './utils/clipboard';
import { PortalAuthScreen } from './components/PortalAuthScreen';
import { WorksAndExpensesView } from './components/WorksAndExpensesView';
import { AnnouncementsView } from './components/AnnouncementsView';
import { ChatAndInboxView } from './components/ChatAndInboxView';
import { CommunityFeedView } from './components/CommunityFeedView';
import { FloatingMessengerBubble } from './components/FloatingMessengerBubble';
import { NotificationsBell } from './components/NotificationsBell';
import { useNotifications, type AppNotification } from './hooks/useNotifications';
import { AdminCredentialsCard } from './components/AdminCredentialsCard';
import { HeroPhotoCard } from './components/HeroPhotoCard';
import { AccessKeysModal } from './components/AccessKeysModal';
import { NeighborPasswordsView } from './components/NeighborPasswordsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { TranslatedText } from './components/TranslatedText';
import { PaymentStatusIndicator, UnitStatusIndicator, unitTileClasses } from './components/StatusLabel';
import {
  BulkReminderModal,
  CampaignModal,
  DeclarePaymentModal,
} from './components/Modals';
import {
  downloadReceiptPdf,
  exportNeighborsExcel,
  exportNeighborsPdf,
  exportRegisteredPasswordsPdf,
} from './utils/exports';

type NavTab =
  | 'dashboard'
  | 'feed'
  | 'neighbors'
  | 'passwords'
  | 'campaigns'
  | 'payments'
  | 'works'
  | 'announcements'
  | 'chat'
  | 'inbox'
  | 'settings';

export default function App() {
  const [lang, setLang] = useState<LangCode>(() => {
    try {
      return localStorage.getItem('copro54_lang') === 'ar' ? 'ar' : 'fr';
    } catch {
      return 'fr';
    }
  });
  const langRef = useRef<LangCode>(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const [booting, setBooting] = useState(true);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [condoName, setCondoName] = useState('Résidence Bâtiment 54');
  const [heroImageUrl, setHeroImageUrl] = useState('');
  const [user, setUser] = useState<PortalUser | null>(null);
  const [adminUsername, setAdminUsername] = useState('admin54');
  const [envOverrideActive, setEnvOverrideActive] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('feed');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [messengerOpen, setMessengerOpen] = useState(false);
  const [messengerTab, setMessengerTab] = useState<'messages' | 'online'>('messages');
  const [authChatHintOpen, setAuthChatHintOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const activeTabRef = useRef<NavTab>(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  const messengerOpenRef = useRef<boolean>(messengerOpen);
  useEffect(() => {
    messengerOpenRef.current = messengerOpen;
  }, [messengerOpen]);
  const messengerTabRef = useRef<'messages' | 'online'>(messengerTab);
  useEffect(() => {
    messengerTabRef.current = messengerTab;
  }, [messengerTab]);

  const {
    notifications,
    unreadCount: unreadNotificationsCount,
    permission: notificationPermission,
    soundEnabled: notificationSoundEnabled,
    requestPermission: requestNotificationPermission,
    toggleSound: toggleNotificationSound,
    pushNotification,
    markRead: markNotificationRead,
    markAllRead: markAllNotificationsRead,
    markKindRead: markNotificationKindRead,
    clearAll: clearAllNotifications,
  } = useNotifications(user?.id);

  const handleSelectNotification = useCallback(
    (n: AppNotification) => {
      markNotificationRead(n.id);
      if (n.kind === 'chat') {
        if (activeTabRef.current !== 'chat') {
          setMessengerTab('messages');
          setMessengerOpen(true);
        }
      } else if (n.kind === 'inbox') {
        setActiveTab('inbox');
      } else if (n.kind === 'announcement' || n.kind === 'social') {
        setActiveTab('feed');
      } else if (n.kind === 'cotisation') {
        setActiveTab(user?.role === 'admin' ? 'payments' : 'dashboard');
      }
    },
    [markNotificationRead, user?.role]
  );

  // Clear relevant unread notifications when opening chat or inbox
  useEffect(() => {
    if (activeTab === 'chat' || (messengerOpen && messengerTab === 'messages')) {
      markNotificationKindRead('chat');
    }
    if (activeTab === 'inbox') {
      markNotificationKindRead('inbox');
    }
  }, [activeTab, messengerOpen, messengerTab, markNotificationKindRead]);

  // Listen for native Android floating bubble taps (Capacitor APK)
  useEffect(() => {
    const onOpenChat = () => {
      if (activeTabRef.current !== 'chat') {
        setMessengerTab('messages');
        setMessengerOpen(true);
      }
    };
    window.addEventListener('residence:open-chat', onOpenChat);
    return () => window.removeEventListener('residence:open-chat', onOpenChat);
  }, []);

  // Show unread badge count in browser tab title
  useEffect(() => {
    const base = condoName || 'Résidence Bâtiment 54';
    document.title =
      unreadNotificationsCount > 0
        ? `(${unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}) ${base}`
        : base;
  }, [unreadNotificationsCount, condoName]);

  // Condo state
  const [settings, setSettings] = useState<PortalSettings | null>(null);
  const [units, setUnits] = useState<PortalUnit[]>([]);
  const [myUnit, setMyUnit] = useState<PortalUnit | null>(null);
  const [campaigns, setCampaigns] = useState<PortalCampaign[]>([]);
  const [unitStatuses, setUnitStatuses] = useState<PortalUnitStatus[]>([]);
  const [payments, setPayments] = useState<PortalPayment[]>([]);
  const [expenses, setExpenses] = useState<PortalExpense[]>([]);
  const [announcements, setAnnouncements] = useState<PortalAnnouncement[]>([]);
  const [reactions, setReactions] = useState<PortalReaction[]>([]);
  const [comments, setComments] = useState<PortalComment[]>([]);
  const [auditLogs, setAuditLogs] = useState<PortalAuditLog[]>([]);
  const [passwordResetRequests, setPasswordResetRequests] = useState<PasswordResetRequest[]>([]);
  const [summary, setSummary] = useState<PortalSummary>({
    totalCollected: 0,
    totalSpent: 0,
    totalPlanned: 0,
    netBalance: 0,
    paidCount: 0,
  });

  // Real-time chat & inbox
  const [chatMessages, setChatMessages] = useState<PortalChatMessage[]>([]);
  const [inboxMessages, setInboxMessages] = useState<PortalInboxMessage[]>([]);
  const [contacts, setContacts] = useState<InboxContact[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);

  // Modals & filters
  const [neighborSearch, setNeighborSearch] = useState('');
  const [neighborFilter, setNeighborFilter] = useState<'all' | 'paid' | 'partial' | 'pending' | 'overdue'>('all');
  const [selectedLot, setSelectedLot] = useState<PortalUnit | null>(null);
  const [accessKeysModalOpen, setAccessKeysModalOpen] = useState(false);
  const [freshUnitKey, setFreshUnitKey] = useState<string | null>(null);
  const [copiedUnitKey, setCopiedUnitKey] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [freshUnitPwd, setFreshUnitPwd] = useState<string | null>(null);
  const [copiedUnitPwd, setCopiedUnitPwd] = useState(false);
  const [copiedTableLot, setCopiedTableLot] = useState<number | null>(null);
  const [sessionPasswords, setSessionPasswords] = useState<Record<number, GeneratedNeighborPassword>>(() => {
    try {
      const raw = sessionStorage.getItem('copro54_admin_session_passwords');
      return raw ? (JSON.parse(raw) as Record<number, GeneratedNeighborPassword>) : {};
    } catch {
      return {};
    }
  });
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<PortalCampaign | null>(null);
  const [confirmDeleteCampaignId, setConfirmDeleteCampaignId] = useState<string | null>(null);
  const [campaignBusyId, setCampaignBusyId] = useState<string | null>(null);
  const [campaignError, setCampaignError] = useState<string | null>(null);
  const [bulkReminderOpen, setBulkReminderOpen] = useState(false);
  const [declareOpen, setDeclareOpen] = useState(false);

  // Unit Drawer form state
  const [editOwner, setEditOwner] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [resetPwd, setResetPwd] = useState('');

  // Settings form state
  const [sName, setSName] = useState('');
  const [sAddress, setSAddress] = useState('');
  const [sCurrency, setSCurrency] = useState<CurrencyCode>('DA');
  const [sSyndic, setSSyndic] = useState('');
  const [sBank, setSBank] = useState('');
  const [sIban, setSIban] = useState('');
  const [sDefault, setSDefault] = useState('5000');

  const t = DICTIONARY[lang];
  const currency = settings?.currency || 'DA';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  }, []);

  const recordSessionPasswords = useCallback((items: GeneratedNeighborPassword[]) => {
    setSessionPasswords((prev) => {
      const next = { ...prev };
      for (const item of items) {
        next[item.lotNumber] = item;
      }
      try {
        sessionStorage.setItem('copro54_admin_session_passwords', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const clearSessionPasswordForLot = useCallback((lotNumber: number) => {
    setSessionPasswords((prev) => {
      const next = { ...prev };
      delete next[lotNumber];
      try {
        sessionStorage.setItem('copro54_admin_session_passwords', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const clearAllSessionPasswords = useCallback(() => {
    setSessionPasswords({});
    try {
      sessionStorage.removeItem('copro54_admin_session_passwords');
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('copro54_lang', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    api
      .authStatus()
      .then((res) => {
        setAdminSetupRequired(res.adminSetupRequired);
        setCondoName(res.condoName || 'Résidence Bâtiment 54');
        setHeroImageUrl(res.heroImageUrl || '');
      })
      .catch(() => {})
      .finally(() => setBooting(false));
  }, []);

  const refreshState = useCallback(async () => {
    if (!getSessionToken()) return;
    setLoadingData(true);
    try {
      const [state, chatRes, inboxRes, socialRes] = await Promise.all([
        api.getState(),
        api.getChat(),
        api.getInbox(),
        api.getSocial().catch(() => ({ reactions: [], comments: [] })),
      ]);
      setSettings(state.settings);
      setCondoName(state.settings.name);
      setHeroImageUrl(state.settings.heroImageUrl || '');
      setSName(state.settings.name);
      setSAddress(state.settings.address);
      setSCurrency(state.settings.currency);
      setSSyndic(state.settings.syndicName);
      setSBank(state.settings.bankName);
      setSIban(state.settings.iban);
      setSDefault(String(state.settings.defaultAmount || 5000));

      setCampaigns(state.campaigns);
      setExpenses(state.expenses);
      setAnnouncements(state.announcements);
      setSummary(state.summary);

      if (state.role === 'admin') {
        setAdminUsername(state.adminUsername || 'admin54');
        setEnvOverrideActive(Boolean(state.envOverrideActive));
        setUnits(state.units || []);
        setUnitStatuses(state.unitStatuses || []);
        setPayments(state.payments || []);
        setAuditLogs(state.auditLogs || []);
        setPasswordResetRequests(state.passwordResetRequests || []);
      } else {
        setMyUnit(state.myUnit || null);
        setUnitStatuses(state.myStatuses || []);
        setPayments(state.myPayments || []);
      }

      setChatMessages(chatRes.messages);
      setOnlineUsers(chatRes.online);
      setInboxMessages(inboxRes.messages);
      setContacts(inboxRes.contacts);
      setReactions(socialRes.reactions);
      setComments(socialRes.comments);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur de chargement');
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  // Real-time WebSocket connection (idempotent message handling)
  useEffect(() => {
    const token = getSessionToken();
    if (!user || !token) return;
    void refreshState();

    const disconnect = createRealtimeSocket(token, {
      onChatCreated: (msg, meta) => {
        setChatMessages((prev) => {
          const idx = prev.findIndex((m) => m.messageId === msg.messageId);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = msg;
            return next.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
          }
          return [...prev, msg].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
        });
        const viewingChat =
          document.visibilityState === 'visible' &&
          (activeTabRef.current === 'chat' ||
            (messengerOpenRef.current && messengerTabRef.current === 'messages'));
        if (!meta?.silent && msg.senderId !== user.id && !viewingChat) {
          const isFr = langRef.current === 'fr';
          const body =
            msg.text || (isFr ? 'Photo partagée dans la discussion' : 'صورة في المحادثة');
          pushNotification({
            id: `chat-${msg.messageId}`,
            kind: 'chat',
            title: isFr
              ? `${msg.senderName} · Discussion`
              : `${msg.senderName} · المحادثة`,
            body,
            createdAt: msg.createdAt,
            senderName: msg.senderName,
            targetId: msg.messageId,
          });
        }
      },
      onChatDeleted: (id) => {
        setChatMessages((prev) => prev.filter((m) => m.messageId !== id));
      },
      onInboxCreated: (msg, meta) => {
        setInboxMessages((prev) => {
          const idx = prev.findIndex((m) => m.messageId === msg.messageId);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...prev[idx], ...msg, read: prev[idx].read || msg.read };
            return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          }
          return [...prev, msg].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        });
        if (!meta?.silent && msg.recipientId === user.id) {
          const isFr = langRef.current === 'fr';
          showToast(
            isFr
              ? `Nouveau message privé de ${msg.senderName}`
              : `رسالة خاصة جديدة من ${msg.senderName}`
          );
          pushNotification({
            id: `inbox-${msg.messageId}`,
            kind: 'inbox',
            title: isFr
              ? `Message privé de ${msg.senderName}`
              : `رسالة خاصة من ${msg.senderName}`,
            body: msg.text || (isFr ? 'Nouveau message' : 'رسالة جديدة'),
            createdAt: msg.createdAt,
            senderName: msg.senderName,
            targetId: msg.messageId,
          });
        }
      },
      onInboxUpdated: (msg) => {
        setInboxMessages((prev) => {
          const idx = prev.findIndex((m) => m.messageId === msg.messageId);
          if (idx < 0) return prev;
          const next = [...prev];
          next[idx] = msg;
          return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        });
      },
      onPresence: (online) => setOnlineUsers(online),
      onAnnouncement: (ann) => {
        setAnnouncements((prev) =>
          prev.some((a) => a.announcementId === ann.announcementId) ? prev : [ann, ...prev]
        );
        const isFr = langRef.current === 'fr';
        if (ann.authorId !== user.id) {
          showToast(
            isFr ? `Nouvelle annonce : ${ann.title}` : `إعلان جديد: ${ann.title}`
          );
          pushNotification({
            id: `ann-${ann.announcementId}`,
            kind: 'announcement',
            title: isFr ? `Nouvelle publication · ${ann.authorName}` : `منشور جديد · ${ann.authorName}`,
            body: ann.title || ann.content,
            createdAt: ann.createdAt,
            senderName: ann.authorName,
            targetId: ann.announcementId,
          });
        }
      },
      onCondoUpdated: () => {
        void refreshState();
      },
      onSocialUpdated: () => {
        void api
          .getSocial()
          .then((res) => {
            setReactions(res.reactions);
            setComments(res.comments);
          })
          .catch(() => {});
      },
    });

    return disconnect;
  }, [user, refreshState, showToast, pushNotification]);

  const activeCampaign = useMemo(
    () => campaigns.find((c) => c.status === 'active') || campaigns[0] || null,
    [campaigns]
  );

  const enrichedUnits: EnrichedUnit[] = useMemo(() => {
    return units.map((u) => {
      const st = unitStatuses.find(
        (s) => s.campaignId === activeCampaign?.campaignId && s.unitId === u.unitId
      );
      return {
        unit: {
          unitId: u.unitId,
          lotNumber: u.lotNumber,
          ownerName: u.ownerName,
          email: u.email,
          phone: u.phone,
          building: u.building,
          floor: u.floor,
          surfaceM2: u.surfaceM2,
          ownerUid: '',
        },
        status: st
          ? { ...st, ownerUid: '' }
          : {
              statusId: `${activeCampaign?.campaignId || 'x'}_${u.unitId}`,
              campaignId: activeCampaign?.campaignId || '',
              unitId: u.unitId,
              lotNumber: u.lotNumber,
              ownerUid: '',
              amountDue: activeCampaign?.amountPerUnit || 0,
              amountPaid: 0,
              status: 'pending',
              lastPaymentDate: '',
              reminderCount: 0,
              lastReminderAt: '',
            },
      };
    });
  }, [units, unitStatuses, activeCampaign]);

  const filteredUnits = useMemo(() => {
    const q = neighborSearch.trim().toLowerCase();
    return enrichedUnits.filter((item) => {
      if (neighborFilter !== 'all' && item.status.status !== neighborFilter) return false;
      if (!q) return true;
      return (
        String(item.unit.lotNumber).includes(q.replace('#', '')) ||
        item.unit.ownerName.toLowerCase().includes(q) ||
        item.unit.phone.toLowerCase().includes(q)
      );
    });
  }, [enrichedUnits, neighborSearch, neighborFilter]);

  const unpaidLots = useMemo(
    () => enrichedUnits.filter((i) => i.status.status !== 'paid').map((i) => i.unit.lotNumber),
    [enrichedUnits]
  );

  const unreadInboxCount = useMemo(
    () => (user ? inboxMessages.filter((m) => m.recipientId === user.id && !m.read).length : 0),
    [inboxMessages, user]
  );

  const pendingPaymentsCount = useMemo(
    () => payments.filter((p) => p.status === 'pending_validation').length,
    [payments]
  );

  const onlineNeighborsCount = useMemo(
    () => onlineUsers.filter((u) => u.role === 'tenant').length,
    [onlineUsers]
  );

  const latestChatMessages = useMemo(
    () => [...chatMessages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-3),
    [chatMessages]
  );

  const handleAuthenticated = (token: string, nextUser: PortalUser) => {
    if (nextUser.role !== 'admin') {
      clearAllSessionPasswords();
    }
    setSessionToken(token);
    setAdminSetupRequired(false);
    setUser(nextUser);
    setActiveTab('feed');
  };

  const handleLogout = () => {
    void logoutSession();
    clearAllSessionPasswords();
    setUser(null);
    setChatMessages([]);
    setInboxMessages([]);
    setOnlineUsers([]);
    setReactions([]);
    setComments([]);
    setPasswordResetRequests([]);
    setMessengerOpen(false);
    setActiveTab('feed');
  };

  const openUnitDrawer = (u: PortalUnit) => {
    setSelectedLot(u);
    setFreshUnitKey(null);
    setCopiedUnitKey(false);
    setFreshUnitPwd(sessionPasswords[u.lotNumber]?.password ?? null);
    setCopiedUnitPwd(false);
    setShowResetPwd(false);
    setPwdError(null);
    setEditOwner(u.ownerName);
    setEditPhone(u.phone);
    setEditEmail(u.email);
    const st = unitStatuses.find(
      (s) => s.campaignId === activeCampaign?.campaignId && s.unitId === u.unitId
    );
    const rest = st ? Math.max(0, st.amountDue - st.amountPaid) : activeCampaign?.amountPerUnit || 0;
    setPayAmount(String(rest > 0 ? rest : 5000));
    setResetPwd('');
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center">
        <p className="text-sm text-slate-600">{t.loading}</p>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <PortalAuthScreen
          lang={lang}
          condoName={condoName}
          heroImageUrl={heroImageUrl}
          adminSetupRequired={adminSetupRequired}
          onToggleLang={() => setLang((prev) => (prev === 'fr' ? 'ar' : 'fr'))}
          onAuthenticated={handleAuthenticated}
        />
        <OfflineIndicator lang={lang} />
        {typeof document !== 'undefined' &&
          createPortal(
            <div className="floating-chat-anchor no-print">
              {authChatHintOpen && (
                <div className="w-[290px] max-w-[calc(100vw-2.5rem)] bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900">
                      {lang === 'fr' ? 'Discussion des voisins' : 'محادثة الجيران'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setAuthChatHintOpen(false)}
                      aria-label={lang === 'fr' ? 'Fermer' : 'إغلاق'}
                      className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {lang === 'fr'
                      ? 'Connectez-vous avec votre numéro de lot ou votre compte administrateur pour ouvrir la discussion en direct, voir les voisins en ligne et recevoir les notifications.'
                      : 'سجّل الدخول برقم الشقة أو بحساب الإدارة لفتح المحادثة المباشرة ومشاهدة الجيران المتصلين وتلقي الإشعارات.'}
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={() => setAuthChatHintOpen((v) => !v)}
                aria-label={lang === 'fr' ? 'Discussion des voisins' : 'محادثة الجيران'}
                className="relative h-14 min-w-[56px] px-4 sm:px-5 rounded-full bg-[#0F766E] hover:bg-[#0D625B] text-white shadow-xl ring-2 ring-white flex items-center justify-center gap-2 transition-transform duration-150 hover:scale-105 cursor-pointer"
              >
                {authChatHintOpen ? (
                  <X className="w-6 h-6 shrink-0" />
                ) : (
                  <MessageSquare className="w-6 h-6 shrink-0" />
                )}
                {!authChatHintOpen && (
                  <span className="hidden sm:inline text-sm font-semibold whitespace-nowrap">
                    {lang === 'fr' ? 'Discussion' : 'المحادثة'}
                  </span>
                )}
              </button>
            </div>,
            document.body
          )}
      </>
    );
  }

  const isAdmin = user.role === 'admin';

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard; count?: number }> = isAdmin
    ? [
        { id: 'feed', label: lang === 'fr' ? 'Fil & Cotisations' : 'آخر المستجدات', icon: Newspaper },
        { id: 'dashboard', label: t.navDashboard, icon: LayoutDashboard },
        { id: 'neighbors', label: t.navNeighbors, icon: Users },
        {
          id: 'passwords',
          label: lang === 'fr' ? 'Mots de passe' : 'كلمات المرور',
          icon: LockKeyhole,
          count: passwordResetRequests.length || undefined,
        },
        { id: 'campaigns', label: t.navCampaigns, icon: Wallet },
        { id: 'payments', label: t.navPayments, icon: Wallet, count: pendingPaymentsCount || undefined },
        { id: 'works', label: lang === 'fr' ? 'Dépenses & Travaux' : 'المصاريف والأشغال', icon: Wrench },
        { id: 'announcements', label: lang === 'fr' ? 'Annonces' : 'الإعلانات', icon: Megaphone },
        { id: 'chat', label: lang === 'fr' ? 'Discussion voisins' : 'محادثة الجيران', icon: MessageSquare, count: onlineNeighborsCount || undefined },
        { id: 'inbox', label: lang === 'fr' ? 'Boîte de réception' : 'الرسائل', icon: Inbox, count: unreadInboxCount || undefined },
        { id: 'settings', label: lang === 'fr' ? 'Audit & Réglages' : 'الإعدادات والسجل', icon: Settings },
      ]
    : [
        { id: 'feed', label: lang === 'fr' ? 'Fil & Cotisations' : 'آخر المستجدات', icon: Newspaper },
        { id: 'dashboard', label: lang === 'fr' ? 'Mon espace' : 'حسابي', icon: LayoutDashboard },
        { id: 'works', label: lang === 'fr' ? 'Dépenses & Travaux' : 'المصاريف والأشغال', icon: Wrench },
        { id: 'announcements', label: lang === 'fr' ? 'Annonces' : 'الإعلانات', icon: Megaphone },
        { id: 'chat', label: lang === 'fr' ? 'Discussion voisins' : 'محادثة الجيران', icon: MessageSquare, count: onlineNeighborsCount || undefined },
        { id: 'inbox', label: lang === 'fr' ? 'Boîte de réception' : 'صندوق الرسائل', icon: Inbox, count: unreadInboxCount || undefined },
      ];

  const myStatus = !isAdmin && myUnit
    ? unitStatuses.find((s) => s.campaignId === activeCampaign?.campaignId && s.unitId === myUnit.unitId)
    : undefined;
  const myBalance = myStatus ? Math.max(0, myStatus.amountDue - myStatus.amountPaid) : 0;

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-white border-e border-slate-200 flex-col justify-between sticky top-0 h-screen z-30">
        <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/aistudio/1798732418279_74a01c28.png"
              alt={condoName}
              className="w-9 h-9 object-contain shrink-0"
            />
            <span className="text-base font-bold tracking-tight text-slate-900 truncate">
              {condoName}
            </span>
          </div>
          <NotificationsBell
            lang={lang}
            notifications={notifications}
            unreadCount={unreadNotificationsCount}
            permission={notificationPermission}
            soundEnabled={notificationSoundEnabled}
            align="start"
            onRequestPermission={requestNotificationPermission}
            onToggleSound={toggleNotificationSound}
            onSelect={handleSelectNotification}
            onMarkAllRead={markAllNotificationsRead}
            onClearAll={clearAllNotifications}
          />
        </div>

        <div className="flex-1 overflow-y-auto clean-scroll">
          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    active ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="text-xs font-semibold tabular-nums text-white bg-amber-600 rounded-full px-1.5 py-0.5 leading-none">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 truncate">{user.name}</p>
            <p className="text-slate-500">
              {isAdmin
                ? lang === 'fr' ? `Administration (${adminUsername})` : `الإدارة (${adminUsername})`
                : lang === 'fr' ? `Locataire · Lot #${user.lotNumber}` : `ساكن · شقة #${user.lotNumber}`}
            </p>
          </div>
          <PWAInstallButton lang={lang} fullWidth />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang((p) => (p === 'fr' ? 'ar' : 'fr'))}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'العربية' : 'FR'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label={t.logout}
              className="inline-flex items-center justify-center px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Header */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-3 sticky top-0 z-30 lg:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Menu"
              className="p-2 -ms-2 text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img
              src="/assets/aistudio/1798732418279_74a01c28.png"
              alt={condoName}
              className="w-8 h-8 object-contain shrink-0"
            />
            <span className="text-sm font-bold text-slate-900 truncate">{condoName}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <NotificationsBell
              lang={lang}
              notifications={notifications}
              unreadCount={unreadNotificationsCount}
              permission={notificationPermission}
              soundEnabled={notificationSoundEnabled}
              align="end"
              onRequestPermission={requestNotificationPermission}
              onToggleSound={toggleNotificationSound}
              onSelect={handleSelectNotification}
              onMarkAllRead={markAllNotificationsRead}
              onClearAll={clearAllNotifications}
            />
            <PWAInstallButton lang={lang} compact />
            <button
              type="button"
              onClick={() => setLang((p) => (p === 'fr' ? 'ar' : 'fr'))}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 rounded-lg cursor-pointer"
            >
              {lang === 'fr' ? 'ع' : 'FR'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label={t.logout}
              className="p-2 text-slate-600 hover:text-red-700 rounded-lg cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/40 lg:hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileMenuOpen(false);
            }}
          >
            <div className="w-72 h-full bg-white border-e border-slate-200 flex flex-col justify-between p-4">
              <div>
                <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src="/assets/aistudio/1798732418279_74a01c28.png"
                      alt={condoName}
                      className="w-8 h-8 object-contain shrink-0"
                    />
                    <span className="font-bold text-slate-900 truncate">{condoName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <nav className="space-y-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                          activeTab === item.id ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4" />
                          {item.label}
                        </span>
                        {item.count !== undefined && (
                          <span className="text-xs font-semibold text-white bg-amber-600 rounded-full px-1.5 py-0.5 leading-none tabular-nums">
                            {item.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
              <p className="text-xs text-slate-500 truncate">{user.name}</p>
            </div>
          </div>
        )}

        {/* Toast (offset above Messenger bubble) */}
        {toast && (
          <div className="floating-toast-anchor bg-slate-900 text-white text-sm font-medium px-4 py-2.5 rounded-lg shadow-lg">
            {toast}
          </div>
        )}
        <OfflineIndicator lang={lang} />

        <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {loadingData && units.length === 0 && !myUnit ? (
            <div className="text-sm text-slate-500 py-12 text-center">{t.loading}</div>
          ) : (
            <>
              {/* FACEBOOK-STYLE COMMUNITY FEED + COTISATIONS */}
              {activeTab === 'feed' && (
                <CommunityFeedView
                  currentUser={user}
                  lang={lang}
                  currency={currency}
                  condoName={condoName}
                  announcements={announcements}
                  reactions={reactions}
                  comments={comments}
                  chatMessages={chatMessages}
                  onlineUsers={onlineUsers}
                  unreadInboxCount={unreadInboxCount}
                  activeCampaign={activeCampaign}
                  summary={summary}
                  myUnit={myUnit}
                  myStatus={myStatus}
                  myBalance={myBalance}
                  pendingPaymentsCount={pendingPaymentsCount}
                  onCreatePost={async (payload) => {
                    await api.createAnnouncement(payload);
                    await refreshState();
                    showToast(lang === 'fr' ? 'Publication ajoutée.' : 'تم نشر المنشور.');
                  }}
                  onUpdatePost={async (id, payload) => {
                    await api.updateAnnouncement(id, payload);
                    await refreshState();
                    showToast(lang === 'fr' ? 'Publication mise à jour.' : 'تم تحديث المنشور.');
                  }}
                  onTogglePinPost={async (ann) => {
                    await api.updateAnnouncement(ann.announcementId, { pinned: !ann.pinned });
                    await refreshState();
                  }}
                  onToggleHidePost={async (ann) => {
                    const nextHidden = !ann.hidden;
                    await api.updateAnnouncement(ann.announcementId, { hidden: nextHidden });
                    await refreshState();
                    showToast(
                      nextHidden
                        ? lang === 'fr'
                          ? 'Publication masquée aux voisins.'
                          : 'تم إخفاء المنشور عن الجيران.'
                        : lang === 'fr'
                        ? 'Publication réaffichée aux voisins.'
                        : 'تم إظهار المنشور للجيران.'
                    );
                  }}
                  onDeletePost={async (id) => {
                    await api.deleteAnnouncement(id);
                    await refreshState();
                    showToast(lang === 'fr' ? 'Publication supprimée.' : 'تم حذف المنشور.');
                  }}
                  onReact={async (announcementId: string, type: ReactionType | null) => {
                    try {
                      const res = await api.setReaction(announcementId, type);
                      const reactionId = `${announcementId}__${user.id}`;
                      setReactions((prev) => {
                        const without = prev.filter((r) => r.reactionId !== reactionId);
                        return res.reaction ? [...without, res.reaction] : without;
                      });
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Erreur réaction');
                    }
                  }}
                  onAddComment={async (announcementId: string, text: string) => {
                    const created = await api.addComment(announcementId, text);
                    setComments((prev) =>
                      prev.some((c) => c.commentId === created.commentId) ? prev : [...prev, created]
                    );
                  }}
                  onDeleteComment={async (commentId: string) => {
                    await api.deleteComment(commentId);
                    setComments((prev) => prev.filter((c) => c.commentId !== commentId));
                  }}
                  onOpenMessenger={(tab = 'messages') => {
                    setMessengerTab(tab);
                    setMessengerOpen(true);
                  }}
                  onOpenDeclarePayment={() => setDeclareOpen(true)}
                  onOpenCampaigns={() => setActiveTab('campaigns')}
                  onOpenPayments={() => setActiveTab('payments')}
                  onOpenWorks={() => setActiveTab('works')}
                  onOpenAnnouncements={() => setActiveTab('announcements')}
                  onOpenInbox={() => setActiveTab('inbox')}
                  onOpenFullChat={() => setActiveTab('chat')}
                  onNotify={(msg) => showToast(msg)}
                />
              )}

              {/* DASHBOARD */}
              {activeTab === 'dashboard' && isAdmin && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">
                        {activeCampaign ? (
                          <>
                            <TranslatedText text={activeCampaign.title} lang={lang} /> ·{' '}
                            {formatDate(activeCampaign.dueDate, lang)}
                          </>
                        ) : (
                          condoName
                        )}
                      </p>
                      <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t.navDashboard}</h1>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('passwords')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F766E] bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg cursor-pointer"
                      >
                        <LockKeyhole className="w-3.5 h-3.5" />
                        {lang === 'fr' ? 'Générer mots de passe' : 'توليد كلمات المرور'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkReminderOpen(true)}
                        className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        {t.sendBulkReminder}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCampaignModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {t.createCampaign}
                      </button>
                    </div>
                  </div>

                  {passwordResetRequests.length > 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs sm:text-sm font-medium text-amber-950">
                        {lang === 'fr'
                          ? `${passwordResetRequests.length} voisin(s) ont demandé la récupération de leur mot de passe (Lot ${passwordResetRequests
                              .map((r) => `#${r.lotNumber}`)
                              .join(', ')}).`
                          : `${passwordResetRequests.length} طلب(ات) لاستعادة كلمة المرور قيد الانتظار.`}
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('passwords')}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
                      >
                        {lang === 'fr' ? 'Traiter maintenant' : 'معالجة الآن'}
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <p className="text-xs text-slate-500 mb-1">{t.kpiCollected}</p>
                      <p className="text-2xl font-bold text-slate-900 tabular-nums">
                        {formatMoney(summary.totalCollected, currency, lang)}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <p className="text-xs text-slate-500 mb-1">{t.kpiPaidUnits}</p>
                      <p className="text-2xl font-bold text-slate-900 tabular-nums">
                        {summary.paidCount} <span className="text-base text-slate-400">/ 40</span>
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <p className="text-xs text-slate-500 mb-1">{lang === 'fr' ? 'Travaux accomplis' : 'الأشغال المنجزة'}</p>
                      <p className="text-2xl font-bold text-red-700 tabular-nums">
                        {formatMoney(summary.totalSpent, currency, lang)}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <p className="text-xs text-slate-500 mb-1">{t.kpiNetBalance}</p>
                      <p className={`text-2xl font-bold tabular-nums ${summary.netBalance >= 0 ? 'text-[#0F766E]' : 'text-red-700'}`}>
                        {formatMoney(summary.netBalance, currency, lang)}
                      </p>
                      <p className="text-[11px] text-amber-700 mt-1 tabular-nums">
                        {lang === 'fr' ? 'Budget futur prévu' : 'ميزانية مستقبلية'}: {formatMoney(summary.totalPlanned, currency, lang)}
                      </p>
                    </div>
                  </div>

                  {/* 40 Neighbor Grid */}
                  <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <h2 className="text-base font-semibold text-slate-900">{t.gridTitle}</h2>
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <UnitStatusIndicator status="paid" lang={lang} />
                        <UnitStatusIndicator status="partial" lang={lang} />
                        <UnitStatusIndicator status="pending" lang={lang} />
                        <UnitStatusIndicator status="overdue" lang={lang} />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-8 gap-2.5">
                      {enrichedUnits.map((item) => (
                        <button
                          key={item.unit.unitId}
                          type="button"
                          onClick={() => openUnitDrawer(units.find((u) => u.lotNumber === item.unit.lotNumber)!)}
                          className={`border rounded-lg p-2.5 text-start transition-colors cursor-pointer min-h-[76px] flex flex-col justify-between ${unitTileClasses(
                            item.status.status
                          )}`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-semibold tabular-nums">#{item.unit.lotNumber}</span>
                            <span className="text-[11px] opacity-70">{item.unit.building.replace('Bloc ', '')}</span>
                          </div>
                          <p className="text-xs font-medium truncate w-full my-0.5">{item.unit.ownerName}</p>
                          <span className="text-[11px] font-semibold tabular-nums">
                            {formatMoney(item.status.amountPaid, currency, lang)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Live Presence & Instant Chat Preview */}
                  <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-sm font-semibold text-slate-900">
                          {lang === 'fr' ? 'Discussion instantanée' : 'المحادثة الفورية'}
                        </h2>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5 tabular-nums">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          {lang === 'fr'
                            ? `${onlineNeighborsCount} voisin${onlineNeighborsCount > 1 ? 's' : ''} connecté${onlineNeighborsCount > 1 ? 's' : ''}`
                            : `${onlineNeighborsCount} جار متصل`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('chat')}
                        className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                      >
                        {lang === 'fr' ? 'Ouvrir la discussion' : 'فتح المحادثة'}
                      </button>
                    </div>
                    {latestChatMessages.length === 0 ? (
                      <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                        {lang === 'fr' ? 'Aucun message pour le moment.' : 'لا توجد رسائل بعد.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {latestChatMessages.map((m) => (
                          <div key={m.messageId} className="pt-2.5 pb-1 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-slate-800">
                                {m.senderRole === 'admin'
                                  ? lang === 'fr' ? 'Administration' : 'الإدارة'
                                  : m.senderName}
                              </span>
                              <p className="text-xs text-slate-600 mt-0.5 line-clamp-2 break-words">
                                {m.text.trim() ? (
                                  <TranslatedText text={m.text} lang={lang} />
                                ) : m.attachment?.type === 'image' ? (
                                  lang === 'fr' ? 'Photo partagée' : 'صورة'
                                ) : (
                                  m.attachment?.label || m.attachment?.url || ''
                                )}
                              </p>
                            </div>
                            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                              {new Date(m.createdAt).toLocaleTimeString('fr-FR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* TENANT DASHBOARD */}
              {activeTab === 'dashboard' && !isAdmin && (
                <div className="space-y-6">
                  <div>
                    <p className="text-xs text-slate-500 mb-1">
                      {condoName} · {t.lotPrefix} #{user.lotNumber}
                    </p>
                    <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                      {lang === 'fr' ? 'Mon espace locataire' : 'فضاء الساكن'}
                    </h1>
                  </div>

                  {/* Personal Lot Status */}
                  <section className="bg-white border border-slate-200 rounded-xl p-6">
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-4 border-b border-slate-100">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900">
                          {t.lotPrefix} #{user.lotNumber} — {myUnit?.ownerName || user.name}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {myUnit?.building} · {myUnit?.floor}
                          {activeCampaign ? (
                            <>
                              {' · '}
                              <TranslatedText text={activeCampaign.title} lang={lang} />
                            </>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <UnitStatusIndicator status={myStatus?.status || 'pending'} lang={lang} />
                        {activeCampaign && (
                          <button
                            type="button"
                            onClick={() => setDeclareOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {t.declarePayment}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <div>
                        <p className="text-xs text-slate-500 mb-1">{t.amountDue}</p>
                        <p className="text-lg font-bold tabular-nums">{formatMoney(myStatus?.amountDue || 0, currency, lang)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 mb-1">{t.amountPaid}</p>
                        <p className="text-lg font-bold text-emerald-700 tabular-nums">{formatMoney(myStatus?.amountPaid || 0, currency, lang)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 mb-1">{t.balance}</p>
                        <p className="text-lg font-bold tabular-nums">{formatMoney(myBalance, currency, lang)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 mb-1">{lang === 'fr' ? 'Futurs travaux prévus' : 'أشغال مستقبلية'}</p>
                        <p className="text-lg font-bold text-amber-700 tabular-nums">{formatMoney(summary.totalPlanned, currency, lang)}</p>
                      </div>
                    </div>
                  </section>

                  {/* Building Treasury */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <p className="text-xs text-slate-500 mb-1">{t.kpiCollected}</p>
                      <p className="text-xl font-bold tabular-nums">{formatMoney(summary.totalCollected, currency, lang)}</p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <p className="text-xs text-slate-500 mb-1">{lang === 'fr' ? 'Travaux accomplis' : 'الأشغال المنجزة'}</p>
                      <p className="text-xl font-bold text-red-700 tabular-nums">{formatMoney(summary.totalSpent, currency, lang)}</p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <p className="text-xs text-slate-500 mb-1">{t.kpiNetBalance}</p>
                      <p className="text-xl font-bold text-[#0F766E] tabular-nums">{formatMoney(summary.netBalance, currency, lang)}</p>
                    </div>
                  </div>

                  {/* Quick Pinned Announcements */}
                  <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-900">
                        {lang === 'fr' ? 'Dernières annonces aux habitants' : 'آخر الإعلانات للسكان'}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('announcements')}
                        className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                      >
                        {lang === 'fr' ? 'Tout voir' : 'عرض الكل'}
                      </button>
                    </div>
                    {announcements.slice(0, 2).map((a) => (
                      <div key={a.announcementId} className="pt-3 border-t border-slate-100">
                        <p className="text-sm font-semibold text-slate-900">
                          <TranslatedText text={a.title} lang={lang} />
                        </p>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          <TranslatedText text={a.content} lang={lang} />
                        </p>
                      </div>
                    ))}
                  </section>

                  {/* Live Presence & Instant Chat Preview */}
                  <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="text-sm font-semibold text-slate-900">
                          {lang === 'fr' ? 'Discussion instantanée' : 'المحادثة الفورية'}
                        </h2>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5 tabular-nums">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          {lang === 'fr'
                            ? `${onlineNeighborsCount} voisin${onlineNeighborsCount > 1 ? 's' : ''} connecté${onlineNeighborsCount > 1 ? 's' : ''}`
                            : `${onlineNeighborsCount} جار متصل`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('chat')}
                        className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
                      >
                        {lang === 'fr' ? 'Ouvrir la discussion' : 'فتح المحادثة'}
                      </button>
                    </div>
                    {latestChatMessages.length === 0 ? (
                      <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                        {lang === 'fr' ? 'Aucun message pour le moment.' : 'لا توجد رسائل بعد.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {latestChatMessages.map((m) => (
                          <div key={m.messageId} className="pt-2.5 pb-1 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-slate-800">
                                {m.senderRole === 'admin'
                                  ? lang === 'fr' ? 'Administration' : 'الإدارة'
                                  : m.senderName}
                              </span>
                              <p className="text-xs text-slate-600 mt-0.5 line-clamp-2 break-words">
                                {m.text.trim() ? (
                                  <TranslatedText text={m.text} lang={lang} />
                                ) : m.attachment?.type === 'image' ? (
                                  lang === 'fr' ? 'Photo partagée' : 'صورة'
                                ) : (
                                  m.attachment?.label || m.attachment?.url || ''
                                )}
                              </p>
                            </div>
                            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                              {new Date(m.createdAt).toLocaleTimeString('fr-FR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* My Receipts */}
                  <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200">
                      <h2 className="text-sm font-semibold text-slate-900">
                        {lang === 'fr' ? 'Mes paiements & reçus PDF' : 'مدفوعاتي والوصولات'}
                      </h2>
                    </div>
                    {payments.length === 0 ? (
                      <p className="py-8 text-center text-sm text-slate-500">{t.noData}</p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {payments.map((p) => (
                          <div key={p.paymentId} className="px-5 py-3 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold tabular-nums">{formatMoney(p.amount, currency, lang)}</p>
                              <p className="text-xs text-slate-500 flex items-center gap-2">
                                <span>{formatDate(p.paymentDate, lang)}</span>
                                <PaymentStatusIndicator status={p.status} lang={lang} />
                              </p>
                            </div>
                            {p.status === 'validated' && (
                              <button
                                type="button"
                                onClick={() =>
                                  downloadReceiptPdf(
                                    { ...p, payerUid: '', createdBy: '', validatedBy: '' },
                                    settings ? { ...settings, initialized: true } : null,
                                    activeCampaign?.title || '',
                                    lang
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                PDF
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* 40 NEIGHBORS (ADMIN) */}
              {activeTab === 'neighbors' && isAdmin && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <h1 className="text-2xl font-bold text-slate-900">{t.gridTitle}</h1>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('passwords')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
                      >
                        <LockKeyhole className="w-3.5 h-3.5" /> {lang === 'fr' ? 'Mots de passe' : 'كلمات المرور'}
                      </button>
                      {units.some((u) => u.hasPassword || Boolean(sessionPasswords[u.lotNumber])) && (
                        <button
                          type="button"
                          onClick={() => {
                            const count = units.filter(
                              (u) => u.hasPassword || Boolean(sessionPasswords[u.lotNumber])
                            ).length;
                            exportRegisteredPasswordsPdf(units, sessionPasswords, condoName);
                            showToast(
                              lang === 'fr'
                                ? `PDF des mots de passe enregistrés téléchargé (${count} lot(s)).`
                                : `تم تحميل ملف PDF للحسابات المسجّلة (${count}).`
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {lang === 'fr'
                            ? `MDP enregistrés (${units.filter((u) => u.hasPassword || Boolean(sessionPasswords[u.lotNumber])).length})`
                            : `كلمات المرور المسجّلة (${units.filter((u) => u.hasPassword || Boolean(sessionPasswords[u.lotNumber])).length})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAccessKeysModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F766E] bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" /> {lang === 'fr' ? 'Clés d’accès' : 'مفاتيح الدخول'}
                      </button>
                      <button
                        type="button"
                        onClick={() => exportNeighborsExcel(filteredUnits, activeCampaign ? { ...activeCampaign, createdBy: '' } : null)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> Excel
                      </button>
                      <button
                        type="button"
                        onClick={() => exportNeighborsPdf(filteredUnits, settings ? { ...settings, initialized: true } : null, activeCampaign ? { ...activeCampaign, createdBy: '' } : null)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> PDF
                      </button>
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3">
                    <input
                      value={neighborSearch}
                      onChange={(e) => setNeighborSearch(e.target.value)}
                      placeholder={t.searchNeighbors}
                      className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <select
                      value={neighborFilter}
                      onChange={(e) => setNeighborFilter(e.target.value as typeof neighborFilter)}
                      className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="all">{t.filterAll}</option>
                      <option value="paid">Payé</option>
                      <option value="partial">Partiel</option>
                      <option value="pending">En attente</option>
                      <option value="overdue">En retard</option>
                    </select>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4 text-start">#</th>
                          <th className="py-3 px-4 text-start">Voisin</th>
                          <th className="py-3 px-4 text-start">Téléphone</th>
                          <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Clé d’accès' : 'مفتاح الدخول'}</th>
                          <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Mot de passe' : 'كلمة المرور'}</th>
                          <th className="py-3 px-4 text-start">Statut</th>
                          <th className="py-3 px-4 text-end">Versé</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredUnits.map((item) => {
                          const rawUnit = units.find((u) => u.lotNumber === item.unit.lotNumber);
                          const sessionPwd = sessionPasswords[item.unit.lotNumber]?.password;
                          const kStatus = rawUnit?.hasPassword
                            ? 'used'
                            : rawUnit?.accessKeyStatus || 'none';
                          return (
                            <tr
                              key={item.unit.unitId}
                              onClick={() => rawUnit && openUnitDrawer(rawUnit)}
                              className="hover:bg-slate-50 cursor-pointer"
                            >
                              <td className="py-3 px-4 font-mono font-semibold tabular-nums">#{item.unit.lotNumber}</td>
                              <td className="py-3 px-4 font-medium">{item.unit.ownerName}</td>
                              <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">{item.unit.phone || '—'}</td>
                              <td className="py-3 px-4 text-xs">
                                {kStatus === 'used' ? (
                                  <span className="text-emerald-700 font-medium">{lang === 'fr' ? 'Activé' : 'مفعّل'}</span>
                                ) : kStatus === 'active' ? (
                                  <span className="font-mono text-[#0F766E] font-medium">{rawUnit?.accessKeyHint || 'Active'}</span>
                                ) : kStatus === 'revoked' ? (
                                  <span className="text-red-700 font-medium">{lang === 'fr' ? 'Révoquée' : 'ملغى'}</span>
                                ) : (
                                  <span className="text-slate-400">{lang === 'fr' ? 'Aucune' : 'لا يوجد'}</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-xs whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                {sessionPwd ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const ok = await copyToClipboard(sessionPwd);
                                      if (ok) {
                                        setCopiedTableLot(item.unit.lotNumber);
                                        window.setTimeout(
                                          () =>
                                            setCopiedTableLot((curr) =>
                                              curr === item.unit.lotNumber ? null : curr
                                            ),
                                          2000
                                        );
                                        showToast(
                                          lang === 'fr'
                                            ? `Mot de passe du Lot #${item.unit.lotNumber} copié.`
                                            : `تم نسخ كلمة مرور الشقة #${item.unit.lotNumber}.`
                                        );
                                      } else {
                                        showToast(
                                          lang === 'fr'
                                            ? 'Copie impossible : ouvrez la fiche du voisin.'
                                            : 'تعذر النسخ تلقائياً.'
                                        );
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded cursor-pointer"
                                  >
                                    {copiedTableLot === item.unit.lotNumber ? (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-700" />
                                        <span className="text-emerald-700">
                                          {lang === 'fr' ? 'Copié' : 'تم النسخ'}
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        <span>{lang === 'fr' ? 'Copier' : 'نسخ'}</span>
                                      </>
                                    )}
                                  </button>
                                ) : rawUnit?.hasPassword ? (
                                  <span className="text-slate-400">
                                    {lang === 'fr' ? 'Défini' : 'مفعّل'}
                                  </span>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                              <td className="py-3 px-4"><UnitStatusIndicator status={item.status.status} lang={lang} /></td>
                              <td className="py-3 px-4 text-end font-semibold tabular-nums">{formatMoney(item.status.amountPaid, currency, lang)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* PASSWORD GENERATOR (ADMIN) */}
              {activeTab === 'passwords' && isAdmin && (
                <NeighborPasswordsView
                  units={units}
                  resetRequests={passwordResetRequests}
                  condoName={condoName}
                  lang={lang}
                  generatedMap={sessionPasswords}
                  onRecordPasswords={recordSessionPasswords}
                  onChanged={refreshState}
                  onToast={showToast}
                />
              )}

              {/* CAMPAIGNS (ADMIN) */}
              {activeTab === 'campaigns' && isAdmin && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 mb-1">
                        {lang === 'fr'
                          ? 'Créez, modifiez, activez, clôturez ou supprimez les appels de fonds'
                          : 'إنشاء وتعديل وتفعيل وإغلاق وحذف طلبات المساهمة'}
                      </p>
                      <h1 className="text-2xl font-bold text-slate-900">{t.navCampaigns}</h1>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCampaign(null);
                        setCampaignError(null);
                        setCampaignModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> {t.createCampaign}
                    </button>
                  </div>

                  {campaignError && (
                    <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                      {campaignError}
                    </div>
                  )}

                  {campaigns.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                      <p className="text-sm text-slate-500">
                        {lang === 'fr'
                          ? 'Aucun appel de fonds enregistré pour le moment.'
                          : 'لا توجد طلبات مساهمة حالياً.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCampaign(null);
                          setCampaignError(null);
                          setCampaignModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
                      >
                        <Plus className="w-4 h-4" /> {t.createCampaign}
                      </button>
                    </div>
                  ) : (
                    <div className="grid md:grid-cols-2 gap-4">
                      {campaigns.map((c) => {
                        const isBusy = campaignBusyId === c.campaignId;
                        const isConfirming = confirmDeleteCampaignId === c.campaignId;
                        const payCount = payments.filter((p) => p.campaignId === c.campaignId).length;
                        const statusLabel =
                          c.status === 'active'
                            ? lang === 'fr' ? 'Active' : 'نشطة'
                            : c.status === 'closed'
                            ? lang === 'fr' ? 'Clôturée' : 'مغلقة'
                            : lang === 'fr' ? 'Brouillon' : 'مسودة';
                        const statusClass =
                          c.status === 'active'
                            ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                            : c.status === 'closed'
                            ? 'text-amber-800 bg-amber-50 border-amber-200'
                            : 'text-slate-700 bg-slate-100 border-slate-200';
                        return (
                          <div
                            key={c.campaignId}
                            className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                              c.status === 'active' ? 'border-teal-300' : 'border-slate-200'
                            }`}
                          >
                            <div>
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold border rounded-full ${statusClass}`}
                                >
                                  {statusLabel}
                                </span>
                                <span className="text-[11px] text-slate-500 tabular-nums">
                                  {payCount}{' '}
                                  {lang === 'fr'
                                    ? `paiement${payCount > 1 ? 's' : ''}`
                                    : 'دفعة'}
                                </span>
                              </div>
                              <h3 className="text-base font-semibold text-slate-900">
                                <TranslatedText text={c.title} lang={lang} />
                              </h3>
                              {c.description && (
                                <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">
                                  <TranslatedText text={c.description} lang={lang} />
                                </p>
                              )}
                              <p className="text-sm font-bold mt-3 tabular-nums text-slate-900">
                                {formatMoney(c.amountPerUnit, currency, lang)} / {lang === 'fr' ? 'lot' : 'شقة'} ·{' '}
                                {formatDate(c.dueDate, lang)}
                              </p>
                            </div>

                            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {c.status !== 'active' ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      setCampaignBusyId(c.campaignId);
                                      setCampaignError(null);
                                      try {
                                        await api.updateCampaign(c.campaignId, { status: 'active' });
                                        await refreshState();
                                        showToast(lang === 'fr' ? 'Appel de fonds activé.' : 'تم تفعيل طلب المساهمة.');
                                      } catch (err) {
                                        setCampaignError(
                                          err instanceof Error ? err.message : 'Erreur lors de la mise à jour.'
                                        );
                                      } finally {
                                        setCampaignBusyId(null);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 text-xs font-semibold text-[#0F766E] bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-50 rounded-lg cursor-pointer"
                                  >
                                    {lang === 'fr' ? 'Activer' : 'تفعيل'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      setCampaignBusyId(c.campaignId);
                                      setCampaignError(null);
                                      try {
                                        await api.updateCampaign(c.campaignId, { status: 'closed' });
                                        await refreshState();
                                        showToast(lang === 'fr' ? 'Appel de fonds clôturé.' : 'تم إغلاق طلب المساهمة.');
                                      } catch (err) {
                                        setCampaignError(
                                          err instanceof Error ? err.message : 'Erreur lors de la mise à jour.'
                                        );
                                      } finally {
                                        setCampaignBusyId(null);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 disabled:opacity-50 rounded-lg cursor-pointer"
                                  >
                                    {lang === 'fr' ? 'Clôturer' : 'إغلاق'}
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setCampaignError(null);
                                    setEditingCampaign(c);
                                    setCampaignModalOpen(true);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>{t.edit}</span>
                                </button>
                              </div>

                              {isConfirming ? (
                                <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                                  <span className="text-[11px] font-medium text-red-800">
                                    {lang === 'fr' ? 'Confirmer ?' : 'تأكيد الحذف؟'}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      setCampaignBusyId(c.campaignId);
                                      setCampaignError(null);
                                      try {
                                        await api.deleteCampaign(c.campaignId);
                                        setConfirmDeleteCampaignId(null);
                                        await refreshState();
                                        showToast(lang === 'fr' ? 'Appel de fonds supprimé.' : 'تم حذف طلب المساهمة.');
                                      } catch (err) {
                                        setCampaignError(
                                          err instanceof Error
                                            ? err.message
                                            : lang === 'fr'
                                            ? 'Impossible de supprimer cet appel de fonds.'
                                            : 'تعذر حذف طلب المساهمة.'
                                        );
                                        setConfirmDeleteCampaignId(null);
                                      } finally {
                                        setCampaignBusyId(null);
                                      }
                                    }}
                                    className="px-2 py-0.5 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded cursor-pointer"
                                  >
                                    {isBusy ? '...' : lang === 'fr' ? 'Oui' : 'نعم'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmDeleteCampaignId(null)}
                                    className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded cursor-pointer"
                                  >
                                    {lang === 'fr' ? 'Non' : 'لا'}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteCampaignId(c.campaignId)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-50 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{t.delete}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* PAYMENTS (ADMIN) */}
              {activeTab === 'payments' && isAdmin && (
                <div className="space-y-5">
                  <h1 className="text-2xl font-bold text-slate-900">{t.navPayments}</h1>
                  <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4 text-start">#</th>
                          <th className="py-3 px-4 text-start">Voisin</th>
                          <th className="py-3 px-4 text-start">Date</th>
                          <th className="py-3 px-4 text-start">Statut</th>
                          <th className="py-3 px-4 text-end">Montant</th>
                          <th className="py-3 px-4 text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payments.map((p) => (
                          <tr key={p.paymentId} className="hover:bg-slate-50">
                            <td className="py-3 px-4 font-mono font-semibold tabular-nums">#{p.lotNumber}</td>
                            <td className="py-3 px-4">{p.payerName}</td>
                            <td className="py-3 px-4 text-xs tabular-nums">{formatDate(p.paymentDate, lang)}</td>
                            <td className="py-3 px-4"><PaymentStatusIndicator status={p.status} lang={lang} /></td>
                            <td className="py-3 px-4 text-end font-semibold tabular-nums">{formatMoney(p.amount, currency, lang)}</td>
                            <td className="py-3 px-4 text-end whitespace-nowrap space-x-1">
                              {p.status === 'pending_validation' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await api.reviewPayment(p.paymentId, true);
                                      await refreshState();
                                      showToast('Paiement validé.');
                                    }}
                                    className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 rounded cursor-pointer"
                                  >
                                    Valider
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await api.reviewPayment(p.paymentId, false);
                                      await refreshState();
                                      showToast('Déclaration refusée.');
                                    }}
                                    className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 rounded cursor-pointer"
                                  >
                                    Refuser
                                  </button>
                                </>
                              )}
                              {p.status === 'validated' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadReceiptPdf(
                                      { ...p, payerUid: '', createdBy: '', validatedBy: '' },
                                      settings ? { ...settings, initialized: true } : null,
                                      activeCampaign?.title || '',
                                      lang
                                    )
                                  }
                                  className="px-2.5 py-1 text-xs font-medium bg-slate-100 rounded cursor-pointer"
                                >
                                  Reçu PDF
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* WORKS & EXPENSES (ADMIN + TENANT) */}
              {activeTab === 'works' && (
                <WorksAndExpensesView
                  expenses={expenses}
                  totalCollected={summary.totalCollected}
                  currency={currency}
                  lang={lang}
                  canManage={isAdmin}
                  onCreate={async (payload) => {
                    await api.createExpense(payload);
                    await refreshState();
                    showToast(lang === 'fr' ? 'Enregistré.' : 'تم الحفظ.');
                  }}
                  onUpdate={async (id, patch) => {
                    await api.updateExpense(id, patch);
                    await refreshState();
                    showToast(lang === 'fr' ? 'Mis à jour.' : 'تم التحديث.');
                  }}
                  onDelete={async (id) => {
                    await api.deleteExpense(id);
                    await refreshState();
                    showToast(lang === 'fr' ? 'Supprimé.' : 'تم الحذف.');
                  }}
                />
              )}

              {/* ANNOUNCEMENTS (ADMIN + TENANT) */}
              {activeTab === 'announcements' && (
                <AnnouncementsView
                  announcements={announcements}
                  lang={lang}
                  canManage={isAdmin}
                  onCreate={async (payload) => {
                    await api.createAnnouncement(payload);
                    await refreshState();
                    showToast(lang === 'fr' ? 'Annonce publiée.' : 'تم نشر الإعلان.');
                  }}
                  onUpdate={async (id, payload) => {
                    await api.updateAnnouncement(id, payload);
                    await refreshState();
                    showToast(lang === 'fr' ? 'Annonce mise à jour.' : 'تم تحديث الإعلان.');
                  }}
                  onTogglePin={async (ann) => {
                    await api.updateAnnouncement(ann.announcementId, { pinned: !ann.pinned });
                    await refreshState();
                  }}
                  onDelete={async (id) => {
                    await api.deleteAnnouncement(id);
                    await refreshState();
                    showToast(lang === 'fr' ? 'Annonce supprimée.' : 'تم حذف الإعلان.');
                  }}
                />
              )}

              {/* REAL-TIME GROUP CHAT & PRIVATE INBOX */}
              {(activeTab === 'chat' || activeTab === 'inbox') && (
                <ChatAndInboxView
                  currentUser={user}
                  lang={lang}
                  mode={activeTab}
                  chatMessages={chatMessages}
                  inboxMessages={inboxMessages}
                  contacts={contacts}
                  onlineUsers={onlineUsers}
                  onChatSent={(msg) =>
                    setChatMessages((prev) =>
                      prev.some((m) => m.messageId === msg.messageId)
                        ? prev
                        : [...prev, msg].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
                    )
                  }
                  onChatDeleted={(id) =>
                    setChatMessages((prev) => prev.filter((m) => m.messageId !== id))
                  }
                  onInboxSent={(msg) =>
                    setInboxMessages((prev) =>
                      prev.some((m) => m.messageId === msg.messageId)
                        ? prev
                        : [...prev, msg].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
                    )
                  }
                  onInboxMarkedRead={(partnerId) =>
                    setInboxMessages((prev) =>
                      prev.map((m) =>
                        m.senderId === partnerId && m.recipientId === user.id
                          ? { ...m, read: true }
                          : m
                      )
                    )
                  }
                  onOpenFloatingBubble={() => {
                    setActiveTab('feed');
                    setMessengerTab('messages');
                    setMessengerOpen(true);
                  }}
                  onRefreshInbox={async () => {
                    const res = await api.getInbox();
                    setInboxMessages(res.messages);
                    setContacts(res.contacts);
                  }}
                  onRefreshChat={async () => {
                    const res = await api.getChat();
                    setChatMessages(res.messages);
                    setOnlineUsers(res.online);
                  }}
                />
              )}

              {/* ADMIN SETTINGS, CREDENTIALS & AUDIT */}
              {activeTab === 'settings' && isAdmin && (
                <div className="space-y-6">
                  <h1 className="text-2xl font-bold text-slate-900">{t.navAudit}</h1>

                  <AdminCredentialsCard
                    currentUsername={adminUsername}
                    envOverrideActive={envOverrideActive}
                    lang={lang}
                    onUpdated={(nextU) => {
                      setAdminUsername(nextU);
                      showToast(lang === 'fr' ? 'Identifiants mis à jour.' : 'تم التحديث.');
                    }}
                  />

                  <HeroPhotoCard
                    currentUrl={heroImageUrl}
                    lang={lang}
                    onSaved={(nextUrl) => {
                      setHeroImageUrl(nextUrl);
                      setSettings((prev) => (prev ? { ...prev, heroImageUrl: nextUrl } : prev));
                      showToast(
                        nextUrl
                          ? lang === 'fr'
                            ? 'Photo de la page mise à jour.'
                            : 'تم تحديث صورة الصفحة.'
                          : lang === 'fr'
                          ? 'Photo par défaut restaurée.'
                          : 'تم استعادة الصورة الافتراضية.'
                      );
                    }}
                  />

                  <section className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="text-base font-semibold text-slate-900 mb-4">{t.settingsTitle}</h2>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await api.updateSettings({
                          name: sName,
                          address: sAddress,
                          currency: sCurrency,
                          syndicName: sSyndic,
                          bankName: sBank,
                          iban: sIban,
                          defaultAmount: Number(sDefault) || 5000,
                        });
                        await refreshState();
                        showToast(lang === 'fr' ? 'Paramètres sauvegardés.' : 'تم الحفظ.');
                      }}
                      className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
                    >
                      <label className="block text-xs font-medium text-slate-700">
                        {t.condoName}
                        <input value={sName} onChange={(e) => setSName(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        {t.condoAddress}
                        <input value={sAddress} onChange={(e) => setSAddress(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        {t.currency}
                        <select value={sCurrency} onChange={(e) => setSCurrency(e.target.value as CurrencyCode)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                          {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        {t.syndicName}
                        <input value={sSyndic} onChange={(e) => setSSyndic(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        {t.bankName}
                        <input value={sBank} onChange={(e) => setSBank(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                      </label>
                      <label className="block text-xs font-medium text-slate-700">
                        {t.ibanLabel}
                        <input value={sIban} onChange={(e) => setSIban(e.target.value)} className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
                      </label>
                      <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                        <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] rounded-lg cursor-pointer">
                          {t.saveSettings}
                        </button>
                      </div>
                    </form>
                  </section>

                  <section className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                    <div className="px-6 py-4 border-b border-slate-200">
                      <h2 className="text-base font-semibold text-slate-900">{t.auditTitle}</h2>
                    </div>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-slate-100">
                        {auditLogs.slice(0, 60).map((log) => (
                          <tr key={log.logId}>
                            <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                              {new Date(log.createdAt).toLocaleString('fr-FR')}
                            </td>
                            <td className="py-2.5 px-4 text-slate-900">{log.summary}</td>
                            <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{log.actor}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Unit Drawer (Admin edit, deposit, reset tenant password) */}
      {selectedLot && isAdmin && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedLot(null);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Lot #{selectedLot.lotNumber} — {selectedLot.ownerName}</h3>
              <button type="button" onClick={() => setSelectedLot(null)} className="p-1 text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await api.updateUnit(selectedLot.lotNumber, { ownerName: editOwner, phone: editPhone, email: editEmail });
                await refreshState();
                setSelectedLot(null);
                showToast(`Lot #${selectedLot.lotNumber} mis à jour.`);
              }}
              className="space-y-3 border-b border-slate-100 pb-4"
            >
              <p className="text-xs font-semibold text-slate-700">Fiche voisin</p>
              <input value={editOwner} onChange={(e) => setEditOwner(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" placeholder="Nom" />
              <div className="grid grid-cols-2 gap-2">
                <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" placeholder="Téléphone" />
                <input value={editEmail} onChange={(e) => setEditEmail(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" placeholder="Email" />
              </div>
              <button type="submit" className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">Enregistrer la fiche</button>
            </form>

            {activeCampaign && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api.createPayment({
                    lotNumber: selectedLot.lotNumber,
                    campaignId: activeCampaign.campaignId,
                    amount: Number(payAmount),
                    paymentDate: new Date().toISOString().slice(0, 10),
                    method: payMethod,
                    reference: '',
                    notes: 'Dépôt enregistré par l’administration.',
                  });
                  await refreshState();
                  setSelectedLot(null);
                  showToast(`Dépôt validé pour Lot #${selectedLot.lotNumber}.`);
                }}
                className="space-y-3 border-b border-slate-100 pb-4"
              >
                <p className="text-xs font-semibold text-slate-700">Enregistrer un dépôt</p>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" min={1} required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="cash">Espèces</option>
                    <option value="transfer">Virement</option>
                    <option value="check">Chèque</option>
                  </select>
                </div>
                <button type="submit" className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F766E] rounded-lg cursor-pointer">Valider le dépôt</button>
              </form>
            )}

            <div className="space-y-3 border-b border-slate-100 pb-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#0F766E]" />
                  {lang === 'fr' ? 'Clé d’accès locataire' : 'مفتاح الدخول للساكن'}
                </p>
                <span className="text-[11px] font-medium text-slate-500">
                  {selectedLot.hasPassword
                    ? lang === 'fr' ? 'Compte déjà activé' : 'الحساب مفعّل'
                    : selectedLot.accessKeyStatus === 'active'
                    ? `${lang === 'fr' ? 'Active' : 'نشط'} ${selectedLot.accessKeyHint || ''}`
                    : selectedLot.accessKeyStatus === 'revoked'
                    ? lang === 'fr' ? 'Révoquée' : 'ملغى'
                    : lang === 'fr' ? 'Aucune clé' : 'لا يوجد مفتاح'}
                </span>
              </div>

              {freshUnitKey && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-teal-50 border border-teal-200 rounded-lg">
                  <code className="font-mono text-sm font-bold text-[#0F766E] tracking-wider">
                    {freshUnitKey}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(freshUnitKey);
                      if (ok) {
                        setCopiedUnitKey(true);
                        window.setTimeout(() => setCopiedUnitKey(false), 2000);
                        showToast(lang === 'fr' ? 'Clé copiée.' : 'تم نسخ المفتاح.');
                      } else {
                        showToast(
                          lang === 'fr'
                            ? 'Copie impossible : sélectionnez la clé manuellement.'
                            : 'تعذر النسخ تلقائياً.'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F766E] bg-white border border-teal-200 rounded cursor-pointer"
                  >
                    {copiedUnitKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedUnitKey ? (lang === 'fr' ? 'Copiée' : 'تم النسخ') : (lang === 'fr' ? 'Copier' : 'نسخ')}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={keyBusy}
                  onClick={async () => {
                    setKeyBusy(true);
                    try {
                      const res = await api.generateAccessKey(selectedLot.lotNumber);
                      setFreshUnitKey(res.accessKey);
                      setCopiedUnitKey(false);
                      setSelectedLot({ ...selectedLot, accessKeyHint: res.keyHint, accessKeyStatus: 'active' });
                      await refreshState();
                      showToast(`Clé générée pour Lot #${selectedLot.lotNumber}.`);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Erreur génération clé.');
                    } finally {
                      setKeyBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {selectedLot.accessKeyStatus === 'active'
                    ? lang === 'fr' ? 'Régénérer la clé' : 'تجديد المفتاح'
                    : lang === 'fr' ? 'Générer une clé d’accès' : 'إنشاء مفتاح دخول'}
                </button>
                {selectedLot.accessKeyStatus === 'active' && (
                  <button
                    type="button"
                    disabled={keyBusy}
                    onClick={async () => {
                      setKeyBusy(true);
                      try {
                        await api.revokeAccessKey(selectedLot.lotNumber);
                        setFreshUnitKey(null);
                        setSelectedLot({ ...selectedLot, accessKeyStatus: 'revoked' });
                        await refreshState();
                        showToast(`Clé révoquée pour Lot #${selectedLot.lotNumber}.`);
                      } finally {
                        setKeyBusy(false);
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                  >
                    {lang === 'fr' ? 'Révoquer' : 'إلغاء'}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                {lang === 'fr'
                  ? 'Remettez cette clé à usage unique au locataire pour qu’il puisse activer son compte.'
                  : 'أعطِ هذا المفتاح للساكن لتفعيل حسابه لمرة واحدة فقط.'}
              </p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPwdError(null);
                setPwdBusy(true);
                try {
                  const res = await api.resetTenantPassword(selectedLot.lotNumber, resetPwd, false);
                  const savedPwd = resetPwd.trim();
                  if (res.hasPassword && savedPwd) {
                    setFreshUnitPwd(savedPwd);
                    recordSessionPasswords([
                      {
                        unitId: selectedLot.unitId,
                        lotNumber: selectedLot.lotNumber,
                        ownerName: selectedLot.ownerName,
                        password: savedPwd,
                        createdAt: new Date().toISOString(),
                      },
                    ]);
                  } else if (!res.hasPassword) {
                    setFreshUnitPwd(null);
                    clearSessionPasswordForLot(selectedLot.lotNumber);
                  }
                  setCopiedUnitPwd(false);
                  setSelectedLot({ ...selectedLot, hasPassword: res.hasPassword });
                  setResetPwd('');
                  await refreshState();
                  showToast(
                    res.hasPassword
                      ? lang === 'fr'
                        ? `Mot de passe défini pour Lot #${selectedLot.lotNumber}.`
                        : `تم تعيين كلمة مرور الشقة #${selectedLot.lotNumber}.`
                      : lang === 'fr'
                      ? `Accès locataire réinitialisé pour Lot #${selectedLot.lotNumber}.`
                      : `تم إعادة تعيين دخول الشقة #${selectedLot.lotNumber}.`
                  );
                } catch (err) {
                  setPwdError(
                    err instanceof Error ? err.message : 'Erreur lors de la mise à jour du mot de passe.'
                  );
                } finally {
                  setPwdBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <LockKeyhole className="w-3.5 h-3.5 text-[#0F766E]" />
                  {lang === 'fr' ? 'Créer / modifier le mot de passe voisin' : 'إنشاء / تعديل كلمة مرور الجار'}
                </p>
                <span className={`text-[11px] font-medium ${selectedLot.hasPassword ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {selectedLot.hasPassword
                    ? lang === 'fr' ? 'Actif' : 'مفعّل'
                    : lang === 'fr' ? 'Aucun mot de passe' : 'بدون كلمة مرور'}
                </span>
              </div>

              {pwdError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 leading-relaxed">
                  {pwdError}
                </p>
              )}

              {freshUnitPwd && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-teal-50 border border-teal-200 rounded-lg">
                  <code className="font-mono text-sm font-bold text-[#0F766E] tracking-wider select-all">
                    {freshUnitPwd}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(freshUnitPwd);
                      if (ok) {
                        setCopiedUnitPwd(true);
                        window.setTimeout(() => setCopiedUnitPwd(false), 2000);
                        showToast(
                          lang === 'fr'
                            ? `Mot de passe du Lot #${selectedLot.lotNumber} copié.`
                            : `تم نسخ كلمة مرور الشقة #${selectedLot.lotNumber}.`
                        );
                      } else {
                        showToast(
                          lang === 'fr'
                            ? 'Copie impossible : sélectionnez le mot de passe manuellement.'
                            : 'تعذر النسخ تلقائياً.'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F766E] bg-white border border-teal-200 rounded cursor-pointer"
                  >
                    {copiedUnitPwd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedUnitPwd ? (lang === 'fr' ? 'Copié' : 'تم النسخ') : (lang === 'fr' ? 'Copier' : 'نسخ')}
                  </button>
                </div>
              )}

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type={showResetPwd ? 'text' : 'password'}
                    value={resetPwd}
                    onChange={(e) => setResetPwd(e.target.value)}
                    placeholder={
                      lang === 'fr'
                        ? 'Mot de passe (min. 6 car.)'
                        : 'كلمة المرور (6 أحرف على الأقل)'
                    }
                    className="w-full pe-8 ps-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPwd((v) => !v)}
                    aria-label="Afficher"
                    className="absolute inset-y-0 end-0 px-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showResetPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={pwdBusy}
                  className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {lang === 'fr' ? 'Définir' : 'حفظ'}
                </button>
                <button
                  type="button"
                  disabled={pwdBusy}
                  onClick={async () => {
                    setPwdError(null);
                    setPwdBusy(true);
                    try {
                      const res = await api.resetTenantPassword(selectedLot.lotNumber, '', true);
                      if (res.password) {
                        setFreshUnitPwd(res.password);
                        setCopiedUnitPwd(false);
                        recordSessionPasswords([
                          {
                            unitId: selectedLot.unitId,
                            lotNumber: selectedLot.lotNumber,
                            ownerName: selectedLot.ownerName,
                            password: res.password,
                            createdAt: res.createdAt || new Date().toISOString(),
                          },
                        ]);
                      }
                      setSelectedLot({ ...selectedLot, hasPassword: true });
                      await refreshState();
                      showToast(
                        lang === 'fr'
                          ? `Mot de passe généré pour Lot #${selectedLot.lotNumber}.`
                          : `تم توليد كلمة مرور للشقة #${selectedLot.lotNumber}.`
                      );
                    } catch (err) {
                      setPwdError(
                        err instanceof Error ? err.message : 'Erreur lors de la génération.'
                      );
                    } finally {
                      setPwdBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0F766E] bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {lang === 'fr' ? 'Auto' : 'تلقائي'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                {lang === 'fr'
                  ? 'Le mot de passe est chiffré immédiatement. Copiez-le pour le transmettre au voisin.'
                  : 'يتم تشفير كلمة المرور فوراً. انسخها لإعطائها للجار.'}
              </p>
            </form>
          </div>
        </div>
      )}

      {accessKeysModalOpen && isAdmin && (
        <AccessKeysModal
          units={units}
          lang={lang}
          onClose={() => setAccessKeysModalOpen(false)}
          onChanged={refreshState}
        />
      )}

      {campaignModalOpen && isAdmin && (
        <CampaignModal
          defaultAmount={settings?.defaultAmount || 5000}
          currency={currency}
          lang={lang}
          initialCampaign={editingCampaign}
          onClose={() => {
            setCampaignModalOpen(false);
            setEditingCampaign(null);
          }}
          onSubmit={async (payload) => {
            if (editingCampaign) {
              await api.updateCampaign(editingCampaign.campaignId, {
                title: payload.title,
                description: payload.description,
                amountPerUnit: payload.amountPerUnit,
                dueDate: payload.dueDate,
                status: payload.status,
              });
              await refreshState();
              showToast(lang === 'fr' ? 'Appel de fonds modifié.' : 'تم تعديل طلب المساهمة.');
            } else {
              await api.createCampaign(payload);
              await refreshState();
              showToast(lang === 'fr' ? 'Appel de fonds créé.' : 'تم إنشاء طلب المساهمة.');
            }
          }}
        />
      )}

      {bulkReminderOpen && isAdmin && (
        <BulkReminderModal
          count={unpaidLots.length}
          lang={lang}
          onClose={() => setBulkReminderOpen(false)}
          onSubmit={async (title, message) => {
            await api.sendReminders(unpaidLots, title, message);
            await refreshState();
            showToast(`Rappel envoyé dans la boîte de réception de ${unpaidLots.length} voisin(s).`);
          }}
        />
      )}

      {declareOpen && !isAdmin && activeCampaign && (
        <DeclarePaymentModal
          defaultAmount={myBalance > 0 ? myBalance : activeCampaign.amountPerUnit}
          currency={currency}
          lang={lang}
          onClose={() => setDeclareOpen(false)}
          onSubmit={async (payload) => {
            await api.createPayment({
              campaignId: activeCampaign.campaignId,
              ...payload,
            });
            await refreshState();
            showToast('Paiement déclaré, en attente de validation.');
          }}
        />
      )}

      {/* Floating Messenger-style neighbor chat bubble (hidden only on full-screen chat tab) */}
      {activeTab !== 'chat' && (
        <FloatingMessengerBubble
          currentUser={user}
          lang={lang}
          open={messengerOpen}
          initialTab={messengerTab}
          onToggleOpen={(next) => setMessengerOpen(next)}
          chatMessages={chatMessages}
          onlineUsers={onlineUsers}
          unreadInboxCount={unreadInboxCount}
          onChatSent={(msg) =>
            setChatMessages((prev) =>
              prev.some((m) => m.messageId === msg.messageId)
                ? prev
                : [...prev, msg].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
            )
          }
          onChatDeleted={(id) =>
            setChatMessages((prev) => prev.filter((m) => m.messageId !== id))
          }
          onRefreshChat={async () => {
            const res = await api.getChat();
            setChatMessages(res.messages);
            setOnlineUsers(res.online);
          }}
          onOpenFullChat={() => setActiveTab('chat')}
          onOpenInbox={() => setActiveTab('inbox')}
          notificationPermission={notificationPermission}
          soundEnabled={notificationSoundEnabled}
          onRequestNotifications={requestNotificationPermission}
          onToggleSound={toggleNotificationSound}
        />
      )}
    </div>
  );
}
