import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Bell, Plus } from 'lucide-react';
import { CATEGORY_LABELS, DICTIONARY, formatDate, formatMoney } from '../i18n/translations';
import {
  type Campaign,
  type CondoSettings,
  type EnrichedUnit,
  type Expense,
  type ExpenseCategory,
  type LangCode,
  type LotClaim,
  type Payment,
} from '../types/condo';
import { UnitStatusIndicator, unitTileClasses } from './StatusLabel';

interface SyndicDashboardProps {
  settings: CondoSettings | null;
  campaign: Campaign | null;
  enrichedUnits: EnrichedUnit[];
  payments: Payment[];
  expenses: Expense[];
  pendingClaims: LotClaim[];
  lang: LangCode;
  onSelectUnit: (unit: EnrichedUnit) => void;
  onOpenExpenseModal: () => void;
  onOpenCampaignModal: () => void;
  onOpenBulkReminder: () => void;
  onNavigate: (tab: 'neighbors' | 'payments' | 'expenses' | 'campaigns') => void;
}

export function SyndicDashboard({
  settings,
  campaign,
  enrichedUnits,
  payments,
  expenses,
  pendingClaims,
  lang,
  onSelectUnit,
  onOpenExpenseModal,
  onOpenCampaignModal,
  onOpenBulkReminder,
  onNavigate,
}: SyndicDashboardProps) {
  const t = DICTIONARY[lang];
  const currency = settings?.currency || 'DA';

  const stats = useMemo(() => {
    const totalCollected = payments
      .filter((p) => p.status === 'validated')
      .reduce((s, p) => s + p.amount, 0);
    const totalSpent = expenses.reduce((s, e) => s + e.amount, 0);
    const campaignCollected = enrichedUnits.reduce((s, r) => s + r.status.amountPaid, 0);
    const campaignExpected = enrichedUnits.reduce((s, r) => s + r.status.amountDue, 0);
    const paidCount = enrichedUnits.filter((r) => r.status.status === 'paid').length;
    const partialCount = enrichedUnits.filter((r) => r.status.status === 'partial').length;
    const pendingCount = enrichedUnits.filter((r) => r.status.status === 'pending').length;
    const overdueCount = enrichedUnits.filter((r) => r.status.status === 'overdue').length;
    const recoveryPct =
      campaignExpected > 0 ? Math.min(100, Math.round((campaignCollected / campaignExpected) * 100)) : 0;
    const pendingValidations = payments.filter((p) => p.status === 'pending_validation').length;

    return {
      totalCollected,
      totalSpent,
      netBalance: totalCollected - totalSpent,
      campaignCollected,
      campaignExpected,
      remaining: Math.max(0, campaignExpected - campaignCollected),
      paidCount,
      partialCount,
      pendingCount,
      overdueCount,
      recoveryPct,
      pendingValidations,
    };
  }, [payments, expenses, enrichedUnits]);

  const expenseChartData = useMemo(() => {
    const map = new Map<ExpenseCategory, number>();
    for (const e of expenses) {
      map.set(e.category, (map.get(e.category) || 0) + e.amount);
    }
    return Array.from(map.entries())
      .map(([cat, total]) => ({
        name: CATEGORY_LABELS[lang][cat],
        total,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [expenses, lang]);

  const statusChartData = useMemo(
    () => [
      { name: lang === 'fr' ? 'Payé' : 'مدفوع', value: stats.paidCount, color: '#16A34A' },
      { name: lang === 'fr' ? 'Partiel' : 'جزئي', value: stats.partialCount, color: '#D97706' },
      { name: lang === 'fr' ? 'Attente' : 'انتظار', value: stats.pendingCount, color: '#94A3B8' },
      { name: lang === 'fr' ? 'Retard' : 'متأخر', value: stats.overdueCount, color: '#DC2626' },
    ],
    [stats, lang]
  );

  return (
    <div className="space-y-6">
      {/* Header & contextual actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1 flex items-center gap-2">
            <span>{settings?.name || 'Résidence 40'}</span>
            {campaign && (
              <>
                <span aria-hidden="true">·</span>
                <span>{campaign.title}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {lang === 'fr' ? 'Échéance' : 'الاستحقاق'} {formatDate(campaign.dueDate, lang)}
                </span>
              </>
            )}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t.navDashboard}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenBulkReminder}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            {t.sendBulkReminder}
          </button>
          <button
            type="button"
            onClick={onOpenExpenseModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {t.addExpense}
          </button>
          <button
            type="button"
            onClick={onOpenCampaignModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {t.createCampaign}
          </button>
        </div>
      </div>

      {/* Action notices strip (only if pending items exist) */}
      {(stats.pendingValidations > 0 || pendingClaims.length > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
          <div className="flex flex-wrap items-center gap-4">
            {stats.pendingValidations > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="inline-flex items-center gap-1.5 font-medium hover:underline cursor-pointer"
              >
                <span className="tabular-nums">{stats.pendingValidations}</span>
                <span>
                  {lang === 'fr' ? 'paiement(s) déclaré(s) à valider' : 'دفعة مصرح بها بانتظار التأكيد'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {pendingClaims.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('neighbors')}
                className="inline-flex items-center gap-1.5 font-medium hover:underline cursor-pointer"
              >
                <span className="tabular-nums">{pendingClaims.length}</span>
                <span>
                  {lang === 'fr' ? 'demande(s) de rattachement de lot' : 'طلب ربط شقة جديد'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4 KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">{t.kpiCollected}</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {formatMoney(stats.totalCollected, currency, lang)}
          </p>
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5 tabular-nums">
              <span>{t.kpiRecoveryRate}</span>
              <span className="font-semibold text-emerald-700">{stats.recoveryPct}%</span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${stats.recoveryPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">{t.kpiPaidUnits}</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {stats.paidCount} <span className="text-base font-medium text-slate-400">/ 40</span>
          </p>
          <p className="mt-3 text-xs text-slate-500 tabular-nums flex items-center gap-2 flex-wrap">
            <span className="text-amber-700">{stats.partialCount} {lang === 'fr' ? 'partiel' : 'جزئي'}</span>
            <span>·</span>
            <span>{stats.pendingCount} {lang === 'fr' ? 'attente' : 'انتظار'}</span>
            <span>·</span>
            <span className="text-red-700">{stats.overdueCount} {lang === 'fr' ? 'retard' : 'متأخر'}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">{t.kpiSpent}</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">
            {formatMoney(stats.totalSpent, currency, lang)}
          </p>
          <p className="mt-3 text-xs text-slate-500 tabular-nums">
            {expenses.length} {lang === 'fr' ? 'dépense(s) consignée(s)' : 'مصروف مسجل'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">{t.kpiNetBalance}</p>
          <p
            className={`text-2xl font-bold tabular-nums ${
              stats.netBalance >= 0 ? 'text-[#0F766E]' : 'text-red-700'
            }`}
          >
            {formatMoney(stats.netBalance, currency, lang)}
          </p>
          <p className="mt-3 text-xs text-slate-500 tabular-nums">
            {t.kpiRemaining} : {formatMoney(stats.remaining, currency, lang)}
          </p>
        </div>
      </div>

      {/* Interactive 40-neighbor visual grid */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t.gridTitle}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{t.gridSubtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <UnitStatusIndicator status="paid" lang={lang} />
            <UnitStatusIndicator status="partial" lang={lang} />
            <UnitStatusIndicator status="pending" lang={lang} />
            <UnitStatusIndicator status="overdue" lang={lang} />
            <button
              type="button"
              onClick={() => onNavigate('neighbors')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap cursor-pointer"
            >
              {lang === 'fr' ? 'Vue détaillée' : 'عرض مفصل'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-8 gap-2.5">
          {enrichedUnits.map((item) => (
            <button
              key={item.unit.unitId}
              type="button"
              onClick={() => onSelectUnit(item)}
              className={`border rounded-lg p-2.5 text-start transition-colors cursor-pointer flex flex-col justify-between min-h-[78px] ${unitTileClasses(
                item.status.status
              )}`}
            >
              <div className="flex items-center justify-between gap-1 w-full">
                <span className="font-mono text-xs font-semibold tabular-nums">
                  #{item.unit.lotNumber}
                </span>
                <span className="text-[11px] opacity-75 truncate">
                  {item.unit.building.replace('Bloc ', '')}
                </span>
              </div>
              <p className="text-xs font-medium truncate w-full mt-1">
                {item.unit.ownerName}
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-1 w-full">
                <span className="text-[11px] font-semibold tabular-nums">
                  {formatMoney(item.status.amountPaid, currency, lang)}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Two analytical panels */}
      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">
            {lang === 'fr' ? 'Répartition des 40 voisins' : 'توزيع حالة الـ 40 جاراً'}
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            {lang === 'fr' ? 'Statuts sur la campagne active' : 'الحالات حسب الحملة الحالية'}
          </p>
          <div className="h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#F8FAFC' }}
                  contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {statusChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {lang === 'fr' ? 'Dépenses par catégorie' : 'المصاريف حسب الفئة'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'fr' ? 'Total cumulé de la caisse' : 'الإجمالي التراكمي للصندوق'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap cursor-pointer"
            >
              {lang === 'fr' ? 'Voir le journal' : 'عرض السجل'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {expenseChartData.length === 0 ? (
            <div className="h-[230px] flex items-center justify-center text-sm text-slate-500">
              {t.noData}
            </div>
          ) : (
            <div className="h-[230px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={expenseChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={96}
                    tick={{ fontSize: 12, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val) => formatMoney(Number(val), currency, lang)}
                    cursor={{ fill: '#F8FAFC' }}
                    contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                  />
                  <Bar dataKey="total" fill="#0F766E" radius={[0, 6, 6, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
