import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import { CATEGORY_LABELS, formatDate, formatMoney } from '../i18n/translations';
import {
  EXPENSE_CATEGORIES,
  todayIsoDate,
  type CurrencyCode,
  type ExpenseCategory,
  type LangCode,
} from '../types/condo';
import {
  PLANNED_STATUS_LABELS,
  safeRenderUrl,
  type ExpenseKind,
  type PlannedStatus,
  type PortalExpense,
} from '../types/portal';
import * as XLSX from 'xlsx';
import { TranslatedText } from './TranslatedText';

interface WorksAndExpensesViewProps {
  expenses: PortalExpense[];
  totalCollected: number;
  currency: CurrencyCode;
  lang: LangCode;
  canManage: boolean;
  onCreate: (payload: Partial<PortalExpense>) => Promise<void>;
  onUpdate: (expenseId: string, patch: Partial<PortalExpense>) => Promise<void>;
  onDelete: (expenseId: string) => Promise<void>;
}

export function WorksAndExpensesView({
  expenses,
  totalCollected,
  currency,
  lang,
  canManage,
  onCreate,
  onUpdate,
  onDelete,
}: WorksAndExpensesViewProps) {
  const [kindTab, setKindTab] = useState<ExpenseKind>('completed');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PortalExpense | null>(null);

  // Modal fields
  const [kind, setKind] = useState<ExpenseKind>('completed');
  const [plannedStatus, setPlannedStatus] = useState<PlannedStatus>('planned');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayIsoDate());
  const [category, setCategory] = useState<ExpenseCategory>('entretien');
  const [vendor, setVendor] = useState('');
  const [receiptRef, setReceiptRef] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [saving, setSaving] = useState(false);

  const completedList = useMemo(() => expenses.filter((e) => e.kind === 'completed'), [expenses]);
  const plannedList = useMemo(() => expenses.filter((e) => e.kind === 'planned'), [expenses]);

  const totalSpent = useMemo(() => completedList.reduce((s, e) => s + e.amount, 0), [completedList]);
  const totalPlanned = useMemo(() => plannedList.reduce((s, e) => s + e.amount, 0), [plannedList]);
  const netBalance = totalCollected - totalSpent;

  const activeList = kindTab === 'completed' ? completedList : plannedList;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeList.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.vendor.toLowerCase().includes(q) ||
        e.receiptRef.toLowerCase().includes(q)
      );
    });
  }, [activeList, search, categoryFilter]);

  const openAddModal = (defaultKind: ExpenseKind) => {
    setEditing(null);
    setKind(defaultKind);
    setPlannedStatus(defaultKind === 'planned' ? 'planned' : 'completed');
    setTitle('');
    setDescription('');
    setAmount('');
    setExpenseDate(todayIsoDate());
    setCategory('entretien');
    setVendor('');
    setReceiptRef('');
    setReceiptUrl('');
    setPriority('medium');
    setModalOpen(true);
  };

  const openEditModal = (exp: PortalExpense) => {
    setEditing(exp);
    setKind(exp.kind);
    setPlannedStatus(exp.plannedStatus);
    setTitle(exp.title);
    setDescription(exp.description);
    setAmount(String(exp.amount));
    setExpenseDate(exp.expenseDate);
    setCategory(exp.category);
    setVendor(exp.vendor);
    setReceiptRef(exp.receiptRef);
    setReceiptUrl(exp.receiptUrl);
    setPriority(exp.priority);
    setModalOpen(true);
  };

  const handleExportExcel = () => {
    const rows = filtered.map((e) => ({
      Type: e.kind === 'planned' ? 'Futur prévu' : 'Accompli',
      Date: e.expenseDate,
      Statut: PLANNED_STATUS_LABELS.fr[e.plannedStatus],
      Catégorie: CATEGORY_LABELS.fr[e.category],
      'Travaux / Motif': e.title,
      Description: e.description,
      Fournisseur: e.vendor,
      Référence: e.receiptRef,
      Montant: e.amount,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, kindTab === 'planned' ? 'Travaux prévus' : 'Travaux accomplis');
    XLSX.writeFile(wb, `travaux_${kindTab}_batiment54.xlsx`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1">
            {lang === 'fr'
              ? 'Suivi transparent des dépenses réelles et du budget des futurs travaux'
              : 'متابعة شفافة للمصاريف المنجزة وميزانية الأشغال المستقبلية'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {lang === 'fr' ? 'Dépenses & Travaux' : 'المصاريف والأشغال'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openAddModal(kindTab)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {kindTab === 'planned'
                ? lang === 'fr' ? 'Ajouter futur travail' : 'إضافة أشغال مستقبلية'
                : lang === 'fr' ? 'Ajouter dépense accomplie' : 'إضافة مصروف منجز'}
            </button>
          )}
        </div>
      </div>

      {/* 4 Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1">
            {lang === 'fr' ? 'Total collecté' : 'إجمالي المحصل'}
          </p>
          <p className="text-xl font-bold text-slate-900 tabular-nums">
            {formatMoney(totalCollected, currency, lang)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1">
            {lang === 'fr' ? 'Travaux accomplis' : 'الأشغال المنجزة'}
          </p>
          <p className="text-xl font-bold text-red-700 tabular-nums">
            − {formatMoney(totalSpent, currency, lang)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1">
            {lang === 'fr' ? 'Solde net actuel' : 'الرصيد الصافي الحالي'}
          </p>
          <p className={`text-xl font-bold tabular-nums ${netBalance >= 0 ? 'text-[#0F766E]' : 'text-red-700'}`}>
            {formatMoney(netBalance, currency, lang)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1">
            {lang === 'fr' ? 'Budget futurs travaux' : 'ميزانية الأشغال المستقبلية'}
          </p>
          <p className="text-xl font-bold text-amber-700 tabular-nums">
            {formatMoney(totalPlanned, currency, lang)}
          </p>
        </div>
      </div>

      {/* Segmented switcher: Accomplis vs Futurs prévus */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => setKindTab('completed')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              kindTab === 'completed' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
            {lang === 'fr' ? `Travaux accomplis (${completedList.length})` : `الأشغال المنجزة (${completedList.length})`}
          </button>
          <button
            type="button"
            onClick={() => setKindTab('planned')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              kindTab === 'planned' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-amber-700" />
            {lang === 'fr' ? `Futurs travaux prévus (${plannedList.length})` : `الأشغال المستقبلية (${plannedList.length})`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 max-w-lg justify-end">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'fr' ? 'Rechercher travaux, motif, devis...' : 'ابحث عن أشغال أو مورد...'}
              className="w-full ps-9 pe-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ExpenseCategory)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">{lang === 'fr' ? 'Toutes catégories' : 'كل الفئات'}</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[lang][c]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Expense / Works Cards */}
      <div className="grid md:grid-cols-2 gap-4">
        {filtered.map((exp) => {
          const safeLink = safeRenderUrl(exp.receiptUrl);
          return (
            <article
              key={exp.expenseId}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-700">{CATEGORY_LABELS[lang][exp.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {kindTab === 'planned' ? (lang === 'fr' ? 'Prévu le ' : 'مبرمج ') : ''}
                      {formatDate(exp.expenseDate, lang)}
                    </span>
                  </div>
                  <span
                    className={`font-semibold ${
                      exp.plannedStatus === 'completed'
                        ? 'text-emerald-700'
                        : exp.plannedStatus === 'in_progress'
                        ? 'text-teal-700'
                        : exp.plannedStatus === 'approved'
                        ? 'text-blue-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {PLANNED_STATUS_LABELS[lang][exp.plannedStatus]}
                  </span>
                </div>

                <h3 className="text-base font-semibold text-slate-900">
                  <TranslatedText text={exp.title} lang={lang} />
                </h3>
                {exp.description && (
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    <TranslatedText text={exp.description} lang={lang} showOriginalToggle />
                  </p>
                )}

                <div className="mt-3 text-xs text-slate-500 flex flex-wrap items-center gap-2">
                  {exp.vendor && <span>{exp.vendor}</span>}
                  {exp.receiptRef && (
                    <>
                      {exp.vendor && <span aria-hidden="true">·</span>}
                      <span className="font-mono">{exp.receiptRef}</span>
                    </>
                  )}
                  {safeLink && (
                    <a
                      href={safeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-teal-700 font-medium hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {lang === 'fr' ? 'Justificatif / Devis' : 'المستند'}
                    </a>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <p className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatMoney(exp.amount, currency, lang)}
                </p>

                {canManage && (
                  <div className="flex items-center gap-1.5">
                    {exp.kind === 'planned' && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate(exp.expenseId, {
                            kind: 'completed',
                            plannedStatus: 'completed',
                            expenseDate: todayIsoDate(),
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {lang === 'fr' ? 'Marquer accompli' : 'تم الإنجاز'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(exp)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                      aria-label="Modifier"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(exp.expenseId)}
                      className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                      aria-label="Supprimer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}

        {filtered.length === 0 && (
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
            <Wrench className="w-6 h-6 mx-auto mb-2 text-slate-400" />
            {lang === 'fr' ? 'Aucun travail enregistré dans cette section.' : 'لا توجد أشغال مسجلة هنا.'}
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-4">
              {editing
                ? lang === 'fr' ? 'Modifier la dépense / travail' : 'تعديل المصروف'
                : lang === 'fr' ? 'Nouvelle dépense / travaux' : 'تسجيل مصروف / أشغال'}
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                try {
                  const payload: Partial<PortalExpense> = {
                    kind,
                    plannedStatus: kind === 'completed' ? 'completed' : plannedStatus,
                    title,
                    description,
                    amount: Number(amount),
                    expenseDate,
                    category,
                    vendor,
                    receiptRef,
                    receiptUrl,
                    priority,
                  };
                  if (editing) {
                    await onUpdate(editing.expenseId, payload);
                  } else {
                    await onCreate(payload);
                  }
                  setModalOpen(false);
                } finally {
                  setSaving(false);
                }
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-slate-700">
                  {lang === 'fr' ? 'Type' : 'النوع'}
                  <select
                    value={kind}
                    onChange={(e) => {
                      const next = e.target.value as ExpenseKind;
                      setKind(next);
                      setPlannedStatus(next === 'planned' ? 'planned' : 'completed');
                    }}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="completed">{lang === 'fr' ? 'Travaux accomplis' : 'أشغال منجزة'}</option>
                    <option value="planned">{lang === 'fr' ? 'Futurs travaux prévus' : 'أشغال مستقبلية'}</option>
                  </select>
                </label>

                {kind === 'planned' && (
                  <label className="block text-xs font-medium text-slate-700">
                    {lang === 'fr' ? 'État' : 'الحالة'}
                    <select
                      value={plannedStatus}
                      onChange={(e) => setPlannedStatus(e.target.value as PlannedStatus)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="planned">{PLANNED_STATUS_LABELS[lang].planned}</option>
                      <option value="approved">{PLANNED_STATUS_LABELS[lang].approved}</option>
                      <option value="in_progress">{PLANNED_STATUS_LABELS[lang].in_progress}</option>
                    </select>
                  </label>
                )}
              </div>

              <label className="block text-xs font-medium text-slate-700">
                {lang === 'fr' ? 'Intitulé précis des travaux *' : 'عنوان الأشغال *'}
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </label>

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-slate-700">
                  {lang === 'fr' ? `Montant (${currency}) *` : `المبلغ (${currency}) *`}
                  <input
                    required
                    type="number"
                    min={1}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  {kind === 'planned'
                    ? lang === 'fr' ? 'Date prévue' : 'التاريخ المتوقع'
                    : lang === 'fr' ? 'Date réalisée' : 'تاريخ الإنجاز'}
                  <input
                    required
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  {lang === 'fr' ? 'Catégorie' : 'الفئة'}
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[lang][c]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  {lang === 'fr' ? 'Entreprise / Fournisseur' : 'المقاول / المورد'}
                  <input
                    value={vendor}
                    onChange={(e) => setVendor(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                {lang === 'fr' ? 'Description détaillée' : 'الوصف التفصيلي'}
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </label>

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-slate-700">
                  {lang === 'fr' ? 'N° Facture / Devis' : 'رقم الفاتورة / العرض'}
                  <input
                    value={receiptRef}
                    onChange={(e) => setReceiptRef(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  {lang === 'fr' ? 'Lien justificatif (https://)' : 'رابط المستند (https://)'}
                  <input
                    type="url"
                    value={receiptUrl}
                    onChange={(e) => setReceiptUrl(e.target.value)}
                    placeholder="https://..."
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  {lang === 'fr' ? 'Annuler' : 'إلغاء'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving ? '...' : lang === 'fr' ? 'Enregistrer' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
