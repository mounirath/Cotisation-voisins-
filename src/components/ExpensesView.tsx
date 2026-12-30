import { useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  DICTIONARY,
  formatDate,
  formatMoney,
} from '../i18n/translations';
import {
  EXPENSE_CATEGORIES,
  type CondoSettings,
  type Expense,
  type ExpenseCategory,
  type LangCode,
} from '../types/condo';
import {
  exportExpensesCsv,
  exportExpensesExcel,
  exportExpensesPdf,
} from '../utils/exports';

interface ExpensesViewProps {
  settings: CondoSettings | null;
  expenses: Expense[];
  totalCollected: number;
  lang: LangCode;
  canManage: boolean;
  onAdd?: () => void;
  onEdit?: (expense: Expense) => void;
  onDelete?: (expense: Expense) => Promise<void>;
}

export function ExpensesView({
  settings,
  expenses,
  totalCollected,
  lang,
  canManage,
  onAdd,
  onEdit,
  onDelete,
}: ExpensesViewProps) {
  const t = DICTIONARY[lang];
  const currency = settings?.currency || 'DA';

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (dateFrom && e.expenseDate < dateFrom) return false;
      if (dateTo && e.expenseDate > dateTo) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.vendor.toLowerCase().includes(q) ||
        e.receiptRef.toLowerCase().includes(q) ||
        String(e.amount).includes(q)
      );
    });
  }, [expenses, search, categoryFilter, dateFrom, dateTo]);

  const totalAllSpent = useMemo(() => expenses.reduce((s, e) => s + e.amount, 0), [expenses]);
  const totalFilteredSpent = useMemo(() => filtered.reduce((s, e) => s + e.amount, 0), [filtered]);
  const netBalance = totalCollected - totalAllSpent;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1">
            {lang === 'fr'
              ? 'Journal transparent de toutes les dépenses de la copropriété'
              : 'سجل شفاف لجميع مصاريف الإقامة'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t.navExpenses}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportExpensesCsv(filtered)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t.exportCsv}
          </button>
          <button
            type="button"
            onClick={() => exportExpensesExcel(filtered)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t.exportExcel}
          </button>
          <button
            type="button"
            onClick={() => exportExpensesPdf(filtered, settings, totalCollected)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t.exportPdf}
          </button>
          {canManage && onAdd && (
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.addExpense}
            </button>
          )}
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">{t.kpiCollected}</p>
          <p className="text-xl font-bold text-slate-900 tabular-nums">
            {formatMoney(totalCollected, currency, lang)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">{t.kpiSpent}</p>
          <p className="text-xl font-bold text-red-700 tabular-nums">
            − {formatMoney(totalAllSpent, currency, lang)}
          </p>
          {filtered.length !== expenses.length && (
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {lang === 'fr' ? 'Sélection filtrée' : 'المفلتر'} : {formatMoney(totalFilteredSpent, currency, lang)}
            </p>
          )}
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">{t.kpiNetBalance}</p>
          <p
            className={`text-xl font-bold tabular-nums ${
              netBalance >= 0 ? 'text-[#0F766E]' : 'text-red-700'
            }`}
          >
            {formatMoney(netBalance, currency, lang)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === 'fr' ? 'Motif, fournisseur, montant, facture...' : 'السبب، المورد، المبلغ، الفاتورة...'}
            className="w-full ps-9 pe-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | ExpenseCategory)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-600"
        >
          <option value="all">{lang === 'fr' ? 'Toutes catégories' : 'جميع الفئات'}</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[lang][c]}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Date début"
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="Date fin"
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
        />
        {(search || categoryFilter !== 'all' || dateFrom || dateTo) && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategoryFilter('all');
              setDateFrom('');
              setDateTo('');
            }}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 cursor-pointer"
          >
            {lang === 'fr' ? 'Réinitialiser' : 'إعادة ضبط'}
          </button>
        )}
      </div>

      {/* Expense ledger table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto clean-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Date' : 'التاريخ'}</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Objet / Motif précis' : 'الغرض / السبب الدقيق'}</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Catégorie' : 'الفئة'}</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Fournisseur / Réf.' : 'المورد / المرجع'}</th>
                <th className="py-3 px-4 text-end">{lang === 'fr' ? 'Montant' : 'المبلغ'}</th>
                {canManage && <th className="py-3 px-4 text-end">{lang === 'fr' ? 'Actions' : 'إجراءات'}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((exp) => (
                <tr key={exp.expenseId} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap align-top">
                    {formatDate(exp.expenseDate, lang)}
                  </td>
                  <td className="py-3.5 px-4 align-top">
                    <div className="font-medium text-slate-900">{exp.title}</div>
                    {exp.description && (
                      <p className="text-xs text-slate-500 mt-0.5 max-w-md">{exp.description}</p>
                    )}
                    {exp.receiptUrl && (
                      <a
                        href={exp.receiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-teal-700 hover:underline mt-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {lang === 'fr' ? 'Justificatif' : 'مستند الفاتورة'}
                      </a>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap align-top">
                    {CATEGORY_LABELS[lang][exp.category]}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 align-top">
                    <div>{exp.vendor || '—'}</div>
                    {exp.receiptRef && (
                      <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                        {exp.receiptRef}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-end font-semibold text-slate-900 tabular-nums whitespace-nowrap align-top">
                    {formatMoney(exp.amount, currency, lang)}
                  </td>
                  {canManage && (
                    <td className="py-3.5 px-4 text-end whitespace-nowrap align-top">
                      <div className="inline-flex items-center gap-1">
                        {onEdit && (
                          <button
                            type="button"
                            onClick={() => onEdit(exp)}
                            aria-label={t.edit}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDelete && (
                          <button
                            type="button"
                            disabled={deletingId === exp.expenseId}
                            onClick={async () => {
                              setDeletingId(exp.expenseId);
                              try {
                                await onDelete(exp);
                              } finally {
                                setDeletingId(null);
                              }
                            }}
                            aria-label={t.delete}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="py-12 text-center text-sm text-slate-500">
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
