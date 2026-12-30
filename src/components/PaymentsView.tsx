import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';
import {
  DICTIONARY,
  METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  formatDate,
  formatMoney,
} from '../i18n/translations';
import {
  PAYMENT_METHODS,
  type Campaign,
  type CondoSettings,
  type LangCode,
  type Payment,
  type PaymentMethod,
  type PaymentRecordStatus,
} from '../types/condo';
import { downloadReceiptPdf } from '../utils/exports';
import { PaymentStatusIndicator } from './StatusLabel';

interface PaymentsViewProps {
  settings: CondoSettings | null;
  campaigns: Campaign[];
  payments: Payment[];
  lang: LangCode;
  onValidate: (payment: Payment) => Promise<void>;
  onReject: (payment: Payment) => Promise<void>;
}

export function PaymentsView({
  settings,
  campaigns,
  payments,
  lang,
  onValidate,
  onReject,
}: PaymentsViewProps) {
  const t = DICTIONARY[lang];
  const currency = settings?.currency || 'DA';

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentRecordStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const campaignMap = useMemo(
    () => new Map(campaigns.map((c) => [c.campaignId, c.title])),
    [campaigns]
  );

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.status === 'pending_validation'),
    [payments]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'all' && p.method !== methodFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(p.lotNumber).includes(q.replace('#', '')) ||
        p.payerName.toLowerCase().includes(q) ||
        p.receiptNumber.toLowerCase().includes(q) ||
        p.reference.toLowerCase().includes(q)
      );
    });
  }, [payments, search, methodFilter, statusFilter]);

  const validatedTotal = useMemo(
    () =>
      filtered
        .filter((p) => p.status === 'validated')
        .reduce((sum, p) => sum + p.amount, 0),
    [filtered]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1 tabular-nums">
            {lang === 'fr' ? 'Total validé (sélection)' : 'إجمالي المؤكد'} :{' '}
            <span className="font-semibold text-slate-900">
              {formatMoney(validatedTotal, currency, lang)}
            </span>
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t.navPayments}</h1>
        </div>
      </div>

      {/* Pending resident declarations queue */}
      {pendingPayments.length > 0 && (
        <section className="bg-white border border-amber-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            {t.kpiPendingDeclarations} ({pendingPayments.length})
          </h2>
          <div className="divide-y divide-slate-100">
            {pendingPayments.map((p) => (
              <div key={p.paymentId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">#{p.lotNumber}</span>
                    <span className="font-medium text-slate-900">{p.payerName}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-semibold text-[#0F766E] tabular-nums">
                      {formatMoney(p.amount, currency, lang)}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs text-slate-600">{METHOD_LABELS[lang][p.method]}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2 tabular-nums">
                    <span>{formatDate(p.paymentDate, lang)}</span>
                    {p.reference && <span>· Réf: {p.reference}</span>}
                    {p.notes && <span>· {p.notes}</span>}
                    {p.proofUrl && (
                      <a
                        href={p.proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-teal-700 hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {lang === 'fr' ? 'Justificatif' : 'إثبات الدفع'}
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === p.paymentId}
                    onClick={async () => {
                      setBusyId(p.paymentId);
                      try {
                        await onValidate(p);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {t.validate}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.paymentId}
                    onClick={async () => {
                      setBusyId(p.paymentId);
                      try {
                        await onReject(p);
                      } finally {
                        setBusyId(null);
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

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === 'fr' ? 'N° lot, nom, reçu, référence...' : 'رقم الشقة، الاسم، الوصل، المرجع...'}
            className="w-full ps-9 pe-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </div>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">{lang === 'fr' ? 'Tous modes' : 'كل الطرق'}</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {METHOD_LABELS[lang][m]}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentRecordStatus)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">{t.filterAll}</option>
          {(['validated', 'pending_validation', 'rejected'] as const).map((s) => (
            <option key={s} value={s}>
              {PAYMENT_STATUS_LABELS[lang][s]}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto clean-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4 text-start">#</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Contributeur' : 'المساهم'}</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Date' : 'التاريخ'}</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Mode / Réf.' : 'الطريقة / المرجع'}</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Statut' : 'الحالة'}</th>
                <th className="py-3 px-4 text-end">{lang === 'fr' ? 'Montant' : 'المبلغ'}</th>
                <th className="py-3 px-4 text-end">{t.downloadReceipt}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.paymentId} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    #{p.lotNumber}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{p.payerName}</div>
                    <div className="text-xs text-slate-400">
                      {campaignMap.get(p.campaignId) || p.campaignId}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {formatDate(p.paymentDate, lang)}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    <div>{METHOD_LABELS[lang][p.method]}</div>
                    {p.reference && <div className="font-mono text-[11px] text-slate-400">{p.reference}</div>}
                  </td>
                  <td className="py-3 px-4">
                    <PaymentStatusIndicator status={p.status} lang={lang} />
                  </td>
                  <td className="py-3 px-4 text-end font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatMoney(p.amount, currency, lang)}
                  </td>
                  <td className="py-3 px-4 text-end whitespace-nowrap">
                    {p.status === 'validated' ? (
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
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span className="font-mono">{p.receiptNumber || 'PDF'}</span>
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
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
    </div>
  );
}
