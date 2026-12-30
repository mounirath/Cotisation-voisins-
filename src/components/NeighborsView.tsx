import { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Download,
  LayoutGrid,
  List,
  Search,
  X,
} from 'lucide-react';
import { DICTIONARY, STATUS_LABELS, formatDate, formatMoney } from '../i18n/translations';
import type {
  Campaign,
  CondoSettings,
  EnrichedUnit,
  LangCode,
  LotClaim,
  PaymentUnitStatus,
} from '../types/condo';
import {
  exportNeighborsCsv,
  exportNeighborsExcel,
  exportNeighborsPdf,
} from '../utils/exports';
import { UnitStatusIndicator, unitTileClasses } from './StatusLabel';

interface NeighborsViewProps {
  settings: CondoSettings | null;
  campaign: Campaign | null;
  enrichedUnits: EnrichedUnit[];
  lotClaims: LotClaim[];
  lang: LangCode;
  onSelectUnit: (u: EnrichedUnit) => void;
  onOpenBulkReminder: () => void;
  onReviewClaim: (claim: LotClaim, approve: boolean) => Promise<void>;
}

export function NeighborsView({
  settings,
  campaign,
  enrichedUnits,
  lotClaims,
  lang,
  onSelectUnit,
  onOpenBulkReminder,
  onReviewClaim,
}: NeighborsViewProps) {
  const t = DICTIONARY[lang];
  const currency = settings?.currency || 'DA';

  const [mode, setMode] = useState<'table' | 'grid'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentUnitStatus>('all');
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);

  const pendingClaims = useMemo(
    () => lotClaims.filter((c) => c.status === 'pending'),
    [lotClaims]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedUnits.filter((item) => {
      if (statusFilter !== 'all' && item.status.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(item.unit.lotNumber).includes(q.replace('#', '')) ||
        item.unit.ownerName.toLowerCase().includes(q) ||
        item.unit.phone.toLowerCase().includes(q) ||
        item.unit.email.toLowerCase().includes(q) ||
        item.unit.building.toLowerCase().includes(q)
      );
    });
  }, [enrichedUnits, search, statusFilter]);

  const counts = useMemo(
    () => ({
      all: enrichedUnits.length,
      paid: enrichedUnits.filter((r) => r.status.status === 'paid').length,
      partial: enrichedUnits.filter((r) => r.status.status === 'partial').length,
      pending: enrichedUnits.filter((r) => r.status.status === 'pending').length,
      overdue: enrichedUnits.filter((r) => r.status.status === 'overdue').length,
    }),
    [enrichedUnits]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1 tabular-nums">
            {counts.paid} / 40 {lang === 'fr' ? 'voisins à jour' : 'جاراً مسددين'}
            {campaign ? ` · ${campaign.title}` : ''}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t.gridTitle}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportNeighborsCsv(filtered, settings, campaign)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t.exportCsv}
          </button>
          <button
            type="button"
            onClick={() => exportNeighborsExcel(filtered, campaign)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t.exportExcel}
          </button>
          <button
            type="button"
            onClick={() => exportNeighborsPdf(filtered, settings, campaign)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t.exportPdf}
          </button>
          <button
            type="button"
            onClick={onOpenBulkReminder}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            {t.sendBulkReminder}
          </button>
        </div>
      </div>

      {/* Pending Lot Claims queue */}
      {pendingClaims.length > 0 && (
        <section className="bg-white border border-amber-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            {lang === 'fr'
              ? `Demandes de rattachement compte-lot (${pendingClaims.length})`
              : `طلبات ربط الحسابات بالشقق (${pendingClaims.length})`}
          </h2>
          <div className="divide-y divide-slate-100">
            {pendingClaims.map((c) => (
              <div key={c.claimId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm">
                  <span className="font-mono font-semibold text-slate-900">#{c.requestedLotNumber}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="font-medium text-slate-900">{c.displayName}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="text-xs text-slate-600">{c.email}</span>
                  {c.phone && (
                    <>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="text-xs text-slate-600 tabular-nums">{c.phone}</span>
                    </>
                  )}
                  {c.note && <p className="text-xs text-slate-500 mt-0.5">{c.note}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyClaimId === c.claimId}
                    onClick={async () => {
                      setBusyClaimId(c.claimId);
                      try {
                        await onReviewClaim(c, true);
                      } finally {
                        setBusyClaimId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {t.validate}
                  </button>
                  <button
                    type="button"
                    disabled={busyClaimId === c.claimId}
                    onClick={async () => {
                      setBusyClaimId(c.claimId);
                      try {
                        await onReviewClaim(c, false);
                      } finally {
                        setBusyClaimId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    {t.reject}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & filter bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchNeighbors}
            className="w-full ps-9 pe-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['all', 'paid', 'partial', 'pending', 'overdue'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? t.filterAll : STATUS_LABELS[lang][st]} ({counts[st]})
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('table')}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                mode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
              aria-label={t.viewTable}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMode('grid')}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                mode === 'grid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
              aria-label={t.viewGrid}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {mode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-8 gap-3">
          {filtered.map((item) => (
            <button
              key={item.unit.unitId}
              type="button"
              onClick={() => onSelectUnit(item)}
              className={`border rounded-xl p-3 text-start transition-colors cursor-pointer min-h-[104px] flex flex-col justify-between ${unitTileClasses(
                item.status.status
              )}`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="font-mono text-sm font-semibold tabular-nums">
                  #{item.unit.lotNumber}
                </span>
                <span className="text-[11px] opacity-75">{item.unit.building}</span>
              </div>
              <p className="text-xs font-semibold truncate w-full my-1">{item.unit.ownerName}</p>
              <div className="space-y-0.5">
                <p className="text-xs font-semibold tabular-nums">
                  {formatMoney(item.status.amountPaid, currency, lang)}
                </p>
                <p className="text-[11px] opacity-75">
                  {STATUS_LABELS[lang][item.status.status]}
                </p>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto clean-scroll">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 text-start">#</th>
                  <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Voisin / Copropriétaire' : 'الجار'}</th>
                  <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Contact' : 'التواصل'}</th>
                  <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Statut' : 'الحالة'}</th>
                  <th className="py-3 px-4 text-end">{t.amountPaid}</th>
                  <th className="py-3 px-4 text-end">{t.balance}</th>
                  <th className="py-3 px-4 text-start">{t.lastDeposit}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const rest = Math.max(0, item.status.amountDue - item.status.amountPaid);
                  return (
                    <tr
                      key={item.unit.unitId}
                      onClick={() => onSelectUnit(item)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        #{item.unit.lotNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{item.unit.ownerName}</div>
                        <div className="text-xs text-slate-500">
                          {item.unit.building} · {item.unit.floor}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div className="tabular-nums">{item.unit.phone || '—'}</div>
                        <div className="text-slate-400 truncate max-w-[180px]">
                          {item.unit.email || ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <UnitStatusIndicator status={item.status.status} lang={lang} />
                      </td>
                      <td className="py-3 px-4 text-end font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatMoney(item.status.amountPaid, currency, lang)}
                      </td>
                      <td className="py-3 px-4 text-end text-slate-600 tabular-nums whitespace-nowrap">
                        {formatMoney(rest, currency, lang)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {item.status.lastPaymentDate
                          ? formatDate(item.status.lastPaymentDate, lang)
                          : t.noDeposit}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      {t.noData}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
