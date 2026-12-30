import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Building2,
  ClipboardList,
  Globe,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Receipt,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import { DICTIONARY } from './i18n/translations';
import {
  createCampaign,
  declareResidentPayment,
  ensureUserProfile,
  initializeCondo,
  loadResidentData,
  loadSyndicData,
  markNotificationRead,
  recordSyndicPayment,
  rejectResidentPayment,
  removeExpense,
  reviewLotClaim,
  saveExpense,
  saveSettings,
  sendReminders,
  setCampaignStatus,
  submitLotClaim,
  updateUnitInfo,
  updateUserLang,
  validateResidentPayment,
} from './services/condoService';
import type {
  AuditLog,
  Campaign,
  CondoSettings,
  EnrichedUnit,
  Expense,
  LangCode,
  LotClaim,
  NotificationItem,
  Payment,
  TreasurySummary,
  Unit,
  UnitStatus,
  UserProfile,
} from './types/condo';
import { AuthScreen } from './components/AuthScreen';
import { SyndicDashboard } from './components/SyndicDashboard';
import { NeighborsView } from './components/NeighborsView';
import { CampaignsView } from './components/CampaignsView';
import { PaymentsView } from './components/PaymentsView';
import { ExpensesView } from './components/ExpensesView';
import { AuditSettingsView } from './components/AuditSettingsView';
import { ResidentPortal } from './components/ResidentPortal';
import {
  BulkReminderModal,
  CampaignModal,
  ExpenseModal,
  UnitDrawer,
} from './components/Modals';

type SyndicTab = 'dashboard' | 'neighbors' | 'campaigns' | 'payments' | 'expenses' | 'audit';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [lang, setLang] = useState<LangCode>(() => {
    try {
      return localStorage.getItem('copro40_lang') === 'ar' ? 'ar' : 'fr';
    } catch {
      return 'fr';
    }
  });

  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Syndic navigation & mobile drawer
  const [activeTab, setActiveTab] = useState<SyndicTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Shared & Syndic data
  const [settings, setSettings] = useState<CondoSettings | null>(null);
  const [treasury, setTreasury] = useState<TreasurySummary | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [unitStatuses, setUnitStatuses] = useState<UnitStatus[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [lotClaims, setLotClaims] = useState<LotClaim[]>([]);

  // Resident data
  const [myUnit, setMyUnit] = useState<Unit | null>(null);

  // Modals
  const [selectedUnit, setSelectedUnit] = useState<EnrichedUnit | null>(null);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [bulkReminderOpen, setBulkReminderOpen] = useState(false);
  const [initializing, setInitializing] = useState(false);

  const t = DICTIONARY[lang];

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('copro40_lang', lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setAuthError(null);
      if (user) {
        try {
          const prof = await ensureUserProfile(
            user.uid,
            user.email || '',
            user.displayName || '',
            user.emailVerified
          );
          setProfile(prof);
          if (prof.preferredLang === 'ar' || prof.preferredLang === 'fr') {
            setLang(prof.preferredLang);
          }
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Erreur lors du chargement du profil.'
          );
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshData = useCallback(async () => {
    if (!fbUser || !profile) return;
    setDataLoading(true);
    setDataError(null);
    try {
      if (profile.role === 'syndic') {
        const res = await loadSyndicData();
        setSettings(res.settings);
        setTreasury(res.treasury);
        setUnits(res.units);
        setCampaigns(res.campaigns);
        setUnitStatuses(res.unitStatuses);
        setPayments(res.payments);
        setExpenses(res.expenses);
        setNotifications(res.notifications);
        setAuditLogs(res.auditLogs);
        setLotClaims(res.lotClaims);
      } else {
        const res = await loadResidentData(fbUser.uid);
        setSettings(res.settings);
        setTreasury(res.treasury);
        setMyUnit(res.myUnit);
        setCampaigns(res.campaigns);
        setUnitStatuses(res.myStatuses);
        setPayments(res.myPayments);
        setExpenses(res.expenses);
        setNotifications(res.notifications);
        setLotClaims(res.myClaims);
      }
    } catch {
      setDataError(
        lang === 'fr'
          ? 'Impossible de charger les données. Vérifiez votre connexion.'
          : 'تعذر تحميل البيانات. تحقق من اتصالك بالإنترنت.'
      );
    } finally {
      setDataLoading(false);
    }
  }, [fbUser, profile, lang]);

  useEffect(() => {
    if (authReady && fbUser && profile) {
      void refreshData();
    }
  }, [authReady, fbUser, profile, refreshData]);

  const handleToggleLang = useCallback(async () => {
    const next: LangCode = lang === 'fr' ? 'ar' : 'fr';
    setLang(next);
    if (fbUser && profile) {
      try {
        await updateUserLang(fbUser.uid, next);
      } catch {
        // non-blocking preference sync
      }
    }
  }, [lang, fbUser, profile]);

  const handleSignIn = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'La connexion Google a échoué.'
      );
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setUnits([]);
    setCampaigns([]);
    setUnitStatuses([]);
    setPayments([]);
    setExpenses([]);
    setNotifications([]);
    setAuditLogs([]);
    setLotClaims([]);
    setMyUnit(null);
  }, []);

  const activeCampaign = useMemo(
    () => campaigns.find((c) => c.status === 'active') || campaigns[0] || null,
    [campaigns]
  );

  const enrichedUnits: EnrichedUnit[] = useMemo(() => {
    return units.map((unit) => {
      const found = activeCampaign
        ? unitStatuses.find(
            (s) => s.campaignId === activeCampaign.campaignId && s.unitId === unit.unitId
          )
        : undefined;
      const status: UnitStatus = found ?? {
        statusId: `${activeCampaign?.campaignId || 'none'}_${unit.unitId}`,
        campaignId: activeCampaign?.campaignId || '',
        unitId: unit.unitId,
        lotNumber: unit.lotNumber,
        ownerUid: unit.ownerUid,
        amountDue: activeCampaign?.amountPerUnit || 0,
        amountPaid: 0,
        status: 'pending',
        lastPaymentDate: '',
        reminderCount: 0,
        lastReminderAt: '',
      };
      return { unit, status };
    });
  }, [units, unitStatuses, activeCampaign]);

  const unpaidUnits = useMemo(
    () => enrichedUnits.filter((item) => item.status.status !== 'paid'),
    [enrichedUnits]
  );

  const pendingClaims = useMemo(
    () => lotClaims.filter((c) => c.status === 'pending'),
    [lotClaims]
  );

  const pendingPaymentsCount = useMemo(
    () => payments.filter((p) => p.status === 'pending_validation').length,
    [payments]
  );

  const totalCollectedAll = useMemo(
    () =>
      payments
        .filter((p) => p.status === 'validated')
        .reduce((sum, p) => sum + p.amount, 0),
    [payments]
  );

  const actor = useMemo(
    () =>
      fbUser
        ? {
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || profile?.displayName || 'Syndic',
          }
        : null,
    [fbUser, profile]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center">
        <p className="text-sm text-slate-600">{t.loading}</p>
      </div>
    );
  }

  if (!fbUser || !profile) {
    return (
      <AuthScreen
        lang={lang}
        onToggleLang={handleToggleLang}
        onSignIn={handleSignIn}
        loading={signingIn}
        error={authError}
      />
    );
  }

  const navItems: Array<{ id: SyndicTab; label: string; icon: typeof LayoutDashboard; count?: number }> = [
    { id: 'dashboard', label: t.navDashboard, icon: LayoutDashboard },
    { id: 'neighbors', label: t.navNeighbors, icon: Users, count: pendingClaims.length || undefined },
    { id: 'campaigns', label: t.navCampaigns, icon: Megaphone },
    { id: 'payments', label: t.navPayments, icon: Wallet, count: pendingPaymentsCount || undefined },
    { id: 'expenses', label: t.navExpenses, icon: Receipt },
    { id: 'audit', label: t.navAudit, icon: Settings },
  ];

  // Syndic first-run setup card when 40 units have not been initialized yet
  const needsInit = profile.role === 'syndic' && !dataLoading && units.length === 0 && !dataError;

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      {profile.role === 'syndic' && (
        <aside className="hidden lg:flex w-60 shrink-0 bg-white border-e border-slate-200 flex-col justify-between sticky top-0 h-screen">
          <div>
            <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-[#0F766E] shrink-0" />
              <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
                {t.brand}
              </span>
            </div>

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
                      active
                        ? 'bg-teal-50 text-[#0F766E]'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="text-xs font-semibold tabular-nums text-amber-700">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="p-4 border-t border-slate-200 space-y-3">
            <div className="text-xs">
              <p className="font-semibold text-slate-900 truncate">{profile.displayName}</p>
              <p className="text-slate-500 truncate">{t.roleSyndic}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleLang}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                {lang === 'fr' ? 'العربية' : 'FR'}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                aria-label={t.logout}
                className="inline-flex items-center justify-center px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Mobile / Resident Header */}
      <div className="flex-1 flex flex-col min-w-0">
        <header
          className={`h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 ${
            profile.role === 'syndic' ? 'lg:hidden' : ''
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {profile.role === 'syndic' && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Menu"
                className="p-2 -ms-2 text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}
            <Building2 className="w-5 h-5 text-[#0F766E] shrink-0" />
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
              {t.brand}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleLang}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'العربية' : 'FR'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.logout}</span>
            </button>
          </div>
        </header>

        {/* Mobile Drawer for Syndic */}
        {profile.role === 'syndic' && mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/40 lg:hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileMenuOpen(false);
            }}
          >
            <div className="w-64 h-full bg-white border-e border-slate-200 flex flex-col justify-between p-4">
              <div>
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200">
                  <span className="font-bold text-slate-900">{t.brand}</span>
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
                          activeTab === item.id
                            ? 'bg-teal-50 text-[#0F766E]'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4" />
                          {item.label}
                        </span>
                        {item.count !== undefined && (
                          <span className="text-xs font-semibold tabular-nums text-amber-700">
                            {item.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
              <p className="text-xs text-slate-500 truncate">{profile.email}</p>
            </div>
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-5 end-5 z-50 bg-slate-900 text-white text-sm font-medium px-4 py-2.5 rounded-lg shadow-lg">
            {toast}
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {dataError && (
            <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-4">
              <span>{dataError}</span>
              <button
                type="button"
                onClick={refreshData}
                className="text-xs font-semibold underline cursor-pointer shrink-0"
              >
                {lang === 'fr' ? 'Réessayer' : 'إعادة المحاولة'}
              </button>
            </div>
          )}

          {dataLoading ? (
            <div className="space-y-4">
              <div className="h-8 w-56 bg-slate-200/70 rounded-lg animate-pulse" />
              <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : profile.role === 'syndic' ? (
            needsInit ? (
              <div className="max-w-xl mx-auto mt-10 bg-white border border-slate-200 rounded-2xl p-8 text-center">
                <div className="w-12 h-12 rounded-xl bg-teal-50 text-[#0F766E] flex items-center justify-center mx-auto mb-4">
                  <ClipboardList className="w-6 h-6" />
                </div>
                <h1 className="text-xl font-bold text-slate-900 mb-2">{t.setupTitle}</h1>
                <p className="text-sm text-slate-600 leading-relaxed mb-6">{t.setupBody}</p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={initializing}
                    onClick={async () => {
                      if (!actor) return;
                      setInitializing(true);
                      try {
                        await initializeCondo(actor, true);
                        await refreshData();
                        showToast(lang === 'fr' ? '40 lots initialisés avec données de démo.' : 'تمت التهيئة ببيانات تجريبية.');
                      } finally {
                        setInitializing(false);
                      }
                    }}
                    className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {initializing ? t.setupWorking : t.setupDemoBtn}
                  </button>
                  <button
                    type="button"
                    disabled={initializing}
                    onClick={async () => {
                      if (!actor) return;
                      setInitializing(true);
                      try {
                        await initializeCondo(actor, false);
                        await refreshData();
                        showToast(lang === 'fr' ? '40 lots vierges créés.' : 'تم إنشاء 40 شقة فارغة.');
                      } finally {
                        setInitializing(false);
                      }
                    }}
                    className="w-full sm:w-auto px-5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {t.setupBlankBtn}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {activeTab === 'dashboard' && (
                  <SyndicDashboard
                    settings={settings}
                    campaign={activeCampaign}
                    enrichedUnits={enrichedUnits}
                    payments={payments}
                    expenses={expenses}
                    pendingClaims={pendingClaims}
                    lang={lang}
                    onSelectUnit={(u) => setSelectedUnit(u)}
                    onOpenExpenseModal={() => {
                      setEditingExpense(null);
                      setExpenseModalOpen(true);
                    }}
                    onOpenCampaignModal={() => setCampaignModalOpen(true)}
                    onOpenBulkReminder={() => setBulkReminderOpen(true)}
                    onNavigate={(tab) => setActiveTab(tab)}
                  />
                )}

                {activeTab === 'neighbors' && (
                  <NeighborsView
                    settings={settings}
                    campaign={activeCampaign}
                    enrichedUnits={enrichedUnits}
                    lotClaims={lotClaims}
                    lang={lang}
                    onSelectUnit={(u) => setSelectedUnit(u)}
                    onOpenBulkReminder={() => setBulkReminderOpen(true)}
                    onReviewClaim={async (claim, approve) => {
                      if (!actor) return;
                      await reviewLotClaim(actor, claim, approve);
                      await refreshData();
                      showToast(
                        approve
                          ? lang === 'fr' ? `Lot #${claim.requestedLotNumber} associé.` : 'تم اعتماد الطلب.'
                          : lang === 'fr' ? 'Demande refusée.' : 'تم رفض الطلب.'
                      );
                    }}
                  />
                )}

                {activeTab === 'campaigns' && (
                  <CampaignsView
                    settings={settings}
                    campaigns={campaigns}
                    unitStatuses={unitStatuses}
                    lang={lang}
                    onCreate={() => setCampaignModalOpen(true)}
                    onSetStatus={async (id, st) => {
                      if (!actor) return;
                      await setCampaignStatus(actor, id, st, campaigns);
                      await refreshData();
                      showToast(lang === 'fr' ? 'Campagne mise à jour.' : 'تم تحديث الحملة.');
                    }}
                  />
                )}

                {activeTab === 'payments' && (
                  <PaymentsView
                    settings={settings}
                    campaigns={campaigns}
                    payments={payments}
                    lang={lang}
                    onValidate={async (p) => {
                      if (!actor) return;
                      const camp = campaigns.find((c) => c.campaignId === p.campaignId);
                      const st = unitStatuses.find(
                        (s) => s.campaignId === p.campaignId && s.unitId === p.unitId
                      );
                      if (!camp || !st) return;
                      await validateResidentPayment(actor, p, camp, st);
                      await refreshData();
                      showToast(lang === 'fr' ? `Paiement lot #${p.lotNumber} validé.` : 'تم تأكيد الدفعة.');
                    }}
                    onReject={async (p) => {
                      if (!actor) return;
                      await rejectResidentPayment(actor, p, 'Justificatif non conforme.');
                      await refreshData();
                      showToast(lang === 'fr' ? 'Déclaration refusée.' : 'تم رفض التصريح.');
                    }}
                  />
                )}

                {activeTab === 'expenses' && (
                  <ExpensesView
                    settings={settings}
                    expenses={expenses}
                    totalCollected={totalCollectedAll}
                    lang={lang}
                    canManage
                    onAdd={() => {
                      setEditingExpense(null);
                      setExpenseModalOpen(true);
                    }}
                    onEdit={(exp) => {
                      setEditingExpense(exp);
                      setExpenseModalOpen(true);
                    }}
                    onDelete={async (exp) => {
                      if (!actor) return;
                      await removeExpense(actor, exp);
                      await refreshData();
                      showToast(lang === 'fr' ? 'Dépense supprimée.' : 'تم حذف المصروف.');
                    }}
                  />
                )}

                {activeTab === 'audit' && (
                  <AuditSettingsView
                    settings={settings}
                    auditLogs={auditLogs}
                    lang={lang}
                    onSaveSettings={async (patch) => {
                      if (!actor) return;
                      await saveSettings(actor, patch);
                      await refreshData();
                      showToast(lang === 'fr' ? 'Paramètres sauvegardés.' : 'تم حفظ الإعدادات.');
                    }}
                  />
                )}
              </>
            )
          ) : (
            <ResidentPortal
              profile={profile}
              settings={settings}
              treasury={treasury}
              myUnit={myUnit}
              campaigns={campaigns}
              myStatuses={unitStatuses}
              myPayments={payments}
              expenses={expenses}
              notifications={notifications}
              myClaims={lotClaims}
              lang={lang}
              onSubmitClaim={async (lotNumber, phone, note) => {
                await submitLotClaim(
                  {
                    uid: fbUser.uid,
                    email: fbUser.email || '',
                    displayName: profile.displayName,
                  },
                  lotNumber,
                  phone,
                  note
                );
                await refreshData();
                showToast(
                  lang === 'fr' ? 'Demande envoyée au syndic.' : 'تم إرسال الطلب إلى المسير.'
                );
              }}
              onDeclarePayment={async (unit, campaignId, payload) => {
                await declareResidentPayment(
                  { uid: fbUser.uid, displayName: profile.displayName },
                  unit,
                  campaignId,
                  payload
                );
                await refreshData();
                showToast(
                  lang === 'fr' ? 'Paiement déclaré, en attente de validation.' : 'تم إرسال التصريح للمراجعة.'
                );
              }}
              onMarkNotifRead={async (id) => {
                await markNotificationRead(id);
                await refreshData();
              }}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {selectedUnit && profile.role === 'syndic' && (
        <UnitDrawer
          enriched={selectedUnit}
          payments={payments}
          campaign={activeCampaign}
          settings={settings}
          lang={lang}
          onClose={() => setSelectedUnit(null)}
          onSaveUnit={async (patch) => {
            if (!actor) return;
            await updateUnitInfo(actor, selectedUnit.unit, patch);
            await refreshData();
            showToast(lang === 'fr' ? `Fiche Lot #${selectedUnit.unit.lotNumber} mise à jour.` : 'تم تحديث بيانات الشقة.');
          }}
          onRecordPayment={async (payload) => {
            if (!actor || !activeCampaign) return;
            const created = await recordSyndicPayment(actor, {
              campaign: activeCampaign,
              unit: selectedUnit.unit,
              currentStatus: selectedUnit.status,
              ...payload,
            });
            await refreshData();
            showToast(
              lang === 'fr'
                ? `Dépôt validé · Reçu ${created.receiptNumber}`
                : `تم تأكيد الدفعة · ${created.receiptNumber}`
            );
          }}
          onSendReminder={async (message) => {
            if (!actor) return;
            await sendReminders(
              actor,
              [selectedUnit],
              `Rappel cotisation Lot #${selectedUnit.unit.lotNumber}`,
              message
            );
            await refreshData();
            showToast(lang === 'fr' ? 'Rappel envoyé.' : 'تم إرسال التذكير.');
          }}
        />
      )}

      {expenseModalOpen && profile.role === 'syndic' && (
        <ExpenseModal
          initial={editingExpense}
          currency={settings?.currency || 'DA'}
          lang={lang}
          onClose={() => {
            setExpenseModalOpen(false);
            setEditingExpense(null);
          }}
          onSubmit={async (payload) => {
            if (!actor) return;
            await saveExpense(actor, payload, Boolean(editingExpense));
            await refreshData();
            showToast(
              editingExpense
                ? lang === 'fr' ? 'Dépense modifiée.' : 'تم تعديل المصروف.'
                : lang === 'fr' ? 'Dépense consignée.' : 'تم تسجيل المصروف.'
            );
          }}
        />
      )}

      {campaignModalOpen && profile.role === 'syndic' && (
        <CampaignModal
          defaultAmount={settings?.defaultAmount || 5000}
          currency={settings?.currency || 'DA'}
          lang={lang}
          onClose={() => setCampaignModalOpen(false)}
          onSubmit={async (payload) => {
            if (!actor) return;
            await createCampaign(actor, payload, units, campaigns);
            await refreshData();
            showToast(lang === 'fr' ? 'Appel de fonds créé.' : 'تم إنشاء طلب المساهمة.');
          }}
        />
      )}

      {bulkReminderOpen && profile.role === 'syndic' && (
        <BulkReminderModal
          count={unpaidUnits.length}
          lang={lang}
          onClose={() => setBulkReminderOpen(false)}
          onSubmit={async (title, message) => {
            if (!actor) return;
            await sendReminders(actor, unpaidUnits, title, message);
            await refreshData();
            showToast(
              lang === 'fr'
                ? `${unpaidUnits.length} rappel(s) enregistré(s).`
                : `تم إرسال ${unpaidUnits.length} تذكير.`
            );
          }}
        />
      )}
    </div>
  );
}
