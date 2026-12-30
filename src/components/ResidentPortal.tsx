import { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Download,
  Plus,
} from 'lucide-react';
import {
  DICTIONARY,
  METHOD_LABELS,
  formatDate,
  formatMoney,
} from '../i18n/translations';
import type {
  Campaign,
  CondoSettings,
  Expense,
  LangCode,
  LotClaim,
  NotificationItem,
  Payment,
  PaymentMethod,
  TreasurySummary,
  Unit,
  UnitStatus,
  UserProfile,
} from '../types/condo';
import { downloadReceiptPdf } from '../utils/exports';
import { ExpensesView } from './ExpensesView';
import { DeclarePaymentModal } from './Modals';
import { PaymentStatusIndicator, UnitStatusIndicator } from './StatusLabel';

interface ResidentPortalProps {
  profile: UserProfile;
  settings: CondoSettings | null;
  treasury: TreasurySummary | null;
  myUnit: Unit | null;
  campaigns: Campaign[];
  myStatuses: UnitStatus[];
  myPayments: Payment[];
  expenses: Expense[];
  notifications: NotificationItem[];
  myClaims: LotClaim[];
  lang: LangCode;
  onSubmitClaim: (lotNumber: number, phone: string, note: string) => Promise<void>;
  onDeclarePayment: (
    unit: Unit,
    campaignId: string,
    payload: {
      amount: number;
      paymentDate: string;
      method: PaymentMethod;
      reference: string;
      proofUrl: string;
      notes: string;
    }
  ) => Promise<void>;
  onMarkNotifRead: (id: string) => Promise<void>;
}

export function ResidentPortal({
  profile,
  settings,
  treasury,
  myUnit,
  campaigns,
  myStatuses,
  myPayments,
  expenses,
  notifications,
  myClaims,
  lang,
  onSubmitClaim,
  onDeclarePayment,
  onMarkNotifRead,
}: ResidentPortalProps) {
  const t = DICTIONARY[lang];
  const currency = settings?.currency || 'DA';

  const [tab, setTab] = useState<'overview' | 'expenses' | 'notifications'>('overview');
  const [declareOpen, setDeclareOpen] = useState(false);

  // Onboarding lot claim form
  const [claimLot, setClaimLot] = useState(1);
  const [claimPhone, setClaimPhone] = useState(profile.phone || '');
  const [claimNote, setClaimNote] = useState('');
  const [claiming, setClaiming] = useState(false);

  const activeCampaign = useMemo(
    () => campaigns.find((c) => c.status === 'active') || campaigns[0] || null,
    [campaigns]
  );

  const currentStatus = useMemo(
    () =>
      activeCampaign
        ? myStatuses.find((s) => s.campaignId === activeCampaign.campaignId) || null
        : null,
    [activeCampaign, myStatuses]
  );

  const pendingClaim = useMemo(
    () => myClaims.find((c) => c.status === 'pending') || null,
    [myClaims]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.targetUid === profile.uid && !n.isRead).length,
    [notifications, profile.uid]
  );

  const amountDue = currentStatus?.amountDue ?? activeCampaign?.amountPerUnit ?? 0;
  const amountPaid = currentStatus?.amountPaid ?? 0;
  const balance = Math.max(0, amountDue - amountPaid);

  const totalCollected = treasury?.totalCollected ?? 0;
  const totalSpent = treasury?.totalSpent ?? expenses.reduce((s, e) => s + e.amount, 0);
  const netBalance = treasury?.netBalance ?? totalCollected - totalSpent;

  const campaignMap = useMemo(
    () => new Map(campaigns.map((c) => [c.campaignId, c.title])),
    [campaigns]
  );

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1">
            {settings?.name || 'Résidence 40'}
            {myUnit ? ` · ${t.lotPrefix} #${myUnit.lotNumber}` : ''}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t.roleResident}</h1>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'overview' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.navMySpace}
          </button>
          <button
            type="button"
            onClick={() => setTab('expenses')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'expenses' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.navExpenses}
          </button>
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              tab === 'notifications' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.navNotifications} {unreadCount > 0 ? `(${unreadCount})` : ''}
          </button>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          {/* If not linked to a lot yet */}
          {!myUnit ? (
            <section className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl">
              {pendingClaim ? (
                <div>
                  <h2 className="text-base font-semibold text-slate-900 mb-2">
                    {t.claimPendingTitle}
                  </h2>
                  <p className="text-sm text-slate-600">
                    {t.claimPendingDesc}{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      #{pendingClaim.requestedLotNumber}
                    </span>
                    .
                  </p>
                </div>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setClaiming(true);
                    try {
                      await onSubmitClaim(claimLot, claimPhone, claimNote);
                    } finally {
                      setClaiming(false);
                    }
                  }}
                  className="space-y-4"
                >
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{t.claimLotTitle}</h2>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{t.claimLotDesc}</p>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="block text-xs font-medium text-slate-700">
                      {lang === 'fr' ? 'Numéro de lot (1 à 40)' : 'رقم الشقة (1 إلى 40)'}
                      <select
                        value={claimLot}
                        onChange={(e) => setClaimLot(Number(e.target.value))}
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {t.lotPrefix} #{n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      {lang === 'fr' ? 'Téléphone' : 'رقم الهاتف'}
                      <input
                        required
                        value={claimPhone}
                        onChange={(e) => setClaimPhone(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-medium text-slate-700">
                    {lang === 'fr' ? 'Précision (nom, bloc, étage...)' : 'توضيح إضافي'}
                    <input
                      value={claimNote}
                      onChange={(e) => setClaimNote(e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={claiming}
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {claiming ? '...' : t.claimLotSubmit}
                  </button>
                </form>
              )}
            </section>
          ) : (
            /* Personal lot KPI strip */
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-5 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {t.lotPrefix} #{myUnit.lotNumber} — {myUnit.ownerName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {myUnit.building} · {myUnit.floor}
                    {activeCampaign ? ` · ${activeCampaign.title}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <UnitStatusIndicator status={currentStatus?.status || 'pending'} lang={lang} />
                  {activeCampaign && (
                    <button
                      type="button"
                      onClick={() => setDeclareOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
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
                  <p className="text-lg font-bold text-slate-900 tabular-nums">
                    {formatMoney(amountDue, currency, lang)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">{t.amountPaid}</p>
                  <p className="text-lg font-bold text-emerald-700 tabular-nums">
                    {formatMoney(amountPaid, currency, lang)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">{t.balance}</p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums">
                    {formatMoney(balance, currency, lang)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">{lang === 'fr' ? 'Échéance' : 'الاستحقاق'}</p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums">
                    {activeCampaign ? formatDate(activeCampaign.dueDate, lang) : '—'}
                  </p>
                </div>
              </div>

              {settings?.iban && (
                <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap gap-3">
                  <span>{settings.bankName || t.bankName} :</span>
                  <span className="font-mono font-medium text-slate-900">{settings.iban}</span>
                </div>
              )}
            </section>
          )}

          {/* Public Condo Treasury Summary (ZERO neighbor PII) */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900">{t.publicTreasuryTitle}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{t.publicTreasuryNote}</p>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-slate-500 mb-1">{t.kpiCollected}</p>
                <p className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatMoney(totalCollected, currency, lang)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">{t.kpiSpent}</p>
                <p className="text-lg font-bold text-red-700 tabular-nums">
                  {formatMoney(totalSpent, currency, lang)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">{t.kpiNetBalance}</p>
                <p className="text-lg font-bold text-[#0F766E] tabular-nums">
                  {formatMoney(netBalance, currency, lang)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">{t.kpiPaidUnits}</p>
                <p className="text-lg font-bold text-slate-900 tabular-nums">
                  {treasury?.paidCount ?? 0} / 40
                </p>
              </div>
            </div>
          </section>

          {/* My payment history */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                {lang === 'fr' ? 'Mes paiements & reçus numériques' : 'مدفوعاتي والوصولات الرقمية'}
              </h2>
            </div>
            {myPayments.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">{t.noData}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myPayments.map((p) => (
                  <div
                    key={p.paymentId}
                    className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 tabular-nums">
                        <span>{formatMoney(p.amount, currency, lang)}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-xs font-normal text-slate-600">
                          {METHOD_LABELS[lang][p.method]}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 tabular-nums">
                        <span>{formatDate(p.paymentDate, lang)}</span>
                        <span>·</span>
                        <PaymentStatusIndicator status={p.status} lang={lang} />
                      </div>
                    </div>
                    {p.status === 'validated' && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadReceiptPdf(
                            p,
                            settings,
                            campaignMap.get(p.campaignId) || '',
                            lang
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {t.downloadReceipt}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'expenses' && (
        <ExpensesView
          settings={settings}
          expenses={expenses}
          totalCollected={totalCollected}
          lang={lang}
          canManage={false}
        />
      )}

      {tab === 'notifications' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
            <Bell className="w-4 h-4 text-slate-500" />
            <h2 className="text-base font-semibold text-slate-900">{t.navNotifications}</h2>
          </div>
          {notifications.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">{t.noData}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {notifications.map((n) => (
                <div
                  key={n.notificationId}
                  className={`px-6 py-4 flex items-start justify-between gap-4 ${
                    n.targetUid === profile.uid && !n.isRead ? 'bg-teal-50/40' : ''
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                    <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                  </div>
                  {n.targetUid === profile.uid && !n.isRead && (
                    <button
                      type="button"
                      onClick={() => onMarkNotifRead(n.notificationId)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline shrink-0 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {lang === 'fr' ? 'Lu' : 'مقروء'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {declareOpen && myUnit && activeCampaign && (
        <DeclarePaymentModal
          defaultAmount={balance > 0 ? balance : activeCampaign.amountPerUnit}
          currency={currency}
          lang={lang}
          onClose={() => setDeclareOpen(false)}
          onSubmit={(payload) => onDeclarePayment(myUnit, activeCampaign.campaignId, payload)}
        />
      )}
    </div>
  );
}
