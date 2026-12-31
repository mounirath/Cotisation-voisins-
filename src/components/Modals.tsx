import { useEffect, useState } from 'react';
import {
  Bell,
  Download,
  ExternalLink,
  Plus,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  DICTIONARY,
  METHOD_LABELS,
  formatDate,
  formatMoney,
} from '../i18n/translations';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  todayIsoDate,
  type Campaign,
  type CondoSettings,
  type EnrichedUnit,
  type Expense,
  type ExpenseCategory,
  type LangCode,
  type Payment,
  type PaymentMethod,
} from '../types/condo';
import { downloadReceiptPdf } from '../utils/exports';
import { PaymentStatusIndicator, UnitStatusIndicator } from './StatusLabel';

function ModalShell({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden max-h-[92vh] flex flex-col`}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <h3 className="text-base font-semibold text-slate-900 truncate">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto clean-scroll flex-1">{children}</div>
      </div>
    </div>
  );
}

/* ---------- UNIT DRAWER (FICHE VOISIN #1-#40) ---------- */
export function UnitDrawer({
  enriched,
  payments,
  campaign,
  settings,
  lang,
  onClose,
  onSaveUnit,
  onRecordPayment,
  onSendReminder,
}: {
  enriched: EnrichedUnit;
  payments: Payment[];
  campaign: Campaign | null;
  settings: CondoSettings | null;
  lang: LangCode;
  onClose: () => void;
  onSaveUnit: (patch: { ownerName: string; email: string; phone: string; building: string; floor: string; surfaceM2: number }) => Promise<void>;
  onRecordPayment: (payload: { amount: number; paymentDate: string; method: PaymentMethod; reference: string; notes: string }) => Promise<void>;
  onSendReminder: (message: string) => Promise<void>;
}) {
  const t = DICTIONARY[lang];
  const currency = settings?.currency || 'DA';
  const { unit, status } = enriched;
  const remaining = Math.max(0, status.amountDue - status.amountPaid);

  const [tab, setTab] = useState<'info' | 'pay' | 'history'>('info');
  const [ownerName, setOwnerName] = useState(unit.ownerName);
  const [email, setEmail] = useState(unit.email);
  const [phone, setPhone] = useState(unit.phone);
  const [building, setBuilding] = useState(unit.building);
  const [floor, setFloor] = useState(unit.floor);
  const [surfaceM2, setSurfaceM2] = useState(String(unit.surfaceM2 ?? ''));

  const [payAmount, setPayAmount] = useState(String(remaining > 0 ? remaining : campaign?.amountPerUnit || 0));
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const unitPayments = payments.filter((p) => p.unitId === unit.unitId);

  return (
    <ModalShell
      title={`${t.lotPrefix} #${unit.lotNumber} — ${unit.ownerName}`}
      onClose={onClose}
      wide
    >
      {/* Top financial summary line */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 mb-5 border-b border-slate-200">
        <div>
          <p className="text-xs text-slate-500 mb-1">{lang === 'fr' ? 'Statut' : 'الحالة'}</p>
          <UnitStatusIndicator status={status.status} lang={lang} />
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">{t.amountDue}</p>
          <p className="text-sm font-semibold text-slate-900 tabular-nums">
            {formatMoney(status.amountDue, currency, lang)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">{t.amountPaid}</p>
          <p className="text-sm font-semibold text-emerald-700 tabular-nums">
            {formatMoney(status.amountPaid, currency, lang)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">{t.balance}</p>
          <p className="text-sm font-semibold text-slate-900 tabular-nums">
            {formatMoney(remaining, currency, lang)}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5 w-fit">
        {(['info', 'pay', 'history'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {k === 'info'
              ? lang === 'fr' ? 'Fiche voisin' : 'بيانات الجار'
              : k === 'pay'
              ? t.recordPayment
              : `${lang === 'fr' ? 'Historique' : 'السجل'} (${unitPayments.length})`}
          </button>
        ))}
      </div>

      {tab === 'info' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await onSaveUnit({
                ownerName,
                email,
                phone,
                building,
                floor,
                surfaceM2: Number(surfaceM2) || 0,
              });
              onClose();
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Nom complet' : 'الاسم الكامل'}
              <input
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Téléphone' : 'الهاتف'}
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Bâtiment / Bloc' : 'العمارة'}
              <input
                value={building}
                onChange={(e) => setBuilding(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Étage' : 'الطابق'}
              <input
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Surface (m²)' : 'المساحة (م²)'}
              <input
                type="number"
                min={0}
                value={surfaceM2}
                onChange={(e) => setSurfaceM2(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
              />
            </label>
          </div>

          <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
            <button
              type="button"
              disabled={saving || status.status === 'paid'}
              onClick={async () => {
                setSaving(true);
                try {
                  await onSendReminder(
                    `Rappel : votre cotisation pour le lot #${unit.lotNumber} (${campaign?.title || ''}) présente un solde de ${formatMoney(remaining, currency, lang)}.`
                  );
                } finally {
                  setSaving(false);
                }
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              {t.sendReminder} ({status.reminderCount})
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {saving ? '...' : t.save}
              </button>
            </div>
          </div>
        </form>
      )}

      {tab === 'pay' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!campaign || Number(payAmount) <= 0) return;
            setSaving(true);
            try {
              await onRecordPayment({
                amount: Number(payAmount),
                paymentDate: payDate,
                method: payMethod,
                reference: payRef,
                notes: payNotes,
              });
              onClose();
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? `Montant (${currency})` : `المبلغ (${currency})`}
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Date du dépôt' : 'تاريخ الدفع'}
              <input
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Mode de paiement' : 'طريقة الدفع'}
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {METHOD_LABELS[lang][m]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Référence (optionnel)' : 'المرجع (اختياري)'}
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="VIR-... / CHQ-..."
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
          </div>
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Observations' : 'ملاحظات'}
            <textarea
              rows={2}
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </label>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || !campaign}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {saving ? '...' : lang === 'fr' ? 'Valider & générer reçu' : 'تأكيد وإصدار وصل'}
            </button>
          </div>
        </form>
      )}

      {tab === 'history' && (
        <div className="space-y-2">
          {unitPayments.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">{t.noData}</p>
          ) : (
            unitPayments.map((p) => (
              <div
                key={p.paymentId}
                className="py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 tabular-nums">
                    <span>{formatMoney(p.amount, currency, lang)}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-xs font-normal text-slate-600">{METHOD_LABELS[lang][p.method]}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 tabular-nums">
                    <span>{formatDate(p.paymentDate, lang)}</span>
                    {p.receiptNumber && (
                      <>
                        <span>·</span>
                        <span className="font-mono">{p.receiptNumber}</span>
                      </>
                    )}
                    <span>·</span>
                    <PaymentStatusIndicator status={p.status} lang={lang} />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {p.proofUrl && (
                    <a
                      href={p.proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {lang === 'fr' ? 'Justificatif' : 'المستند'}
                    </a>
                  )}
                  {p.status === 'validated' && (
                    <button
                      type="button"
                      onClick={() => downloadReceiptPdf(p, settings, campaign?.title || '', lang)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {t.downloadReceipt}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </ModalShell>
  );
}

/* ---------- EXPENSE MODAL ---------- */
export function ExpenseModal({
  initial,
  currency,
  lang,
  onClose,
  onSubmit,
}: {
  initial?: Expense | null;
  currency: string;
  lang: LangCode;
  onClose: () => void;
  onSubmit: (payload: {
    expenseId?: string;
    title: string;
    description: string;
    amount: number;
    expenseDate: string;
    category: ExpenseCategory;
    vendor: string;
    receiptRef: string;
    receiptUrl: string;
  }) => Promise<void>;
}) {
  const t = DICTIONARY[lang];
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [expenseDate, setExpenseDate] = useState(initial?.expenseDate || todayIsoDate());
  const [category, setCategory] = useState<ExpenseCategory>(initial?.category || 'entretien');
  const [vendor, setVendor] = useState(initial?.vendor || '');
  const [receiptRef, setReceiptRef] = useState(initial?.receiptRef || '');
  const [receiptUrl, setReceiptUrl] = useState(initial?.receiptUrl || '');
  const [saving, setSaving] = useState(false);

  return (
    <ModalShell
      title={initial ? (lang === 'fr' ? 'Modifier la dépense' : 'تعديل المصروف') : t.addExpense}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            await onSubmit({
              expenseId: initial?.expenseId,
              title,
              description,
              amount: Number(amount),
              expenseDate,
              category,
              vendor,
              receiptRef,
              receiptUrl,
            });
            onClose();
          } finally {
            setSaving(false);
          }
        }}
        className="space-y-4"
      >
        <label className="block text-xs font-medium text-slate-700">
          {lang === 'fr' ? 'Objet / Motif précis *' : 'الغرض / السبب الدقيق *'}
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={lang === 'fr' ? "Ex. Réparation ascenseur Bloc A" : 'مثال: صيانة المصعد'}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </label>

        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? `Montant exact (${currency}) *` : `المبلغ الدقيق (${currency}) *`}
            <input
              type="number"
              required
              min={1}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Date précise *' : 'التاريخ الدقيق *'}
            <input
              type="date"
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Catégorie' : 'الفئة'}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[lang][c]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Fournisseur / Prestataire' : 'المورد / الحرفي'}
            <input
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </label>
        </div>

        <label className="block text-xs font-medium text-slate-700">
          {lang === 'fr' ? 'Description détaillée' : 'وصف تفصيلي'}
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </label>

        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'N° Facture / Devis' : 'رقم الفاتورة'}
            <input
              value={receiptRef}
              onChange={(e) => setReceiptRef(e.target.value)}
              placeholder="FAC-2026-..."
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Lien justificatif (https://)' : 'رابط الفاتورة (https://)'}
            <input
              type="url"
              value={receiptUrl}
              onChange={(e) => setReceiptUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </label>
        </div>

        <div className="pt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {saving ? '...' : t.save}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ---------- CREATE CAMPAIGN MODAL ---------- */
export function CampaignModal({
  defaultAmount,
  currency,
  lang,
  initialCampaign,
  onClose,
  onSubmit,
}: {
  defaultAmount: number;
  currency: string;
  lang: LangCode;
  initialCampaign?: {
    campaignId: string;
    title: string;
    description: string;
    amountPerUnit: number;
    dueDate: string;
    status: 'active' | 'closed' | 'draft';
  } | null;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    description: string;
    amountPerUnit: number;
    dueDate: string;
    makeActive: boolean;
    status?: 'active' | 'closed' | 'draft';
  }) => Promise<void>;
}) {
  const t = DICTIONARY[lang];
  const isEditing = Boolean(initialCampaign);
  const [title, setTitle] = useState(initialCampaign?.title || '');
  const [description, setDescription] = useState(initialCampaign?.description || '');
  const [amountPerUnit, setAmountPerUnit] = useState(
    String(initialCampaign?.amountPerUnit || defaultAmount || 5000)
  );
  const [dueDate, setDueDate] = useState(initialCampaign?.dueDate || todayIsoDate());
  const [makeActive, setMakeActive] = useState(true);
  const [status, setStatus] = useState<'active' | 'closed' | 'draft'>(
    initialCampaign?.status || 'active'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <ModalShell
      title={
        isEditing
          ? lang === 'fr'
            ? 'Modifier l’appel de fonds'
            : 'تعديل طلب المساهمة'
          : t.createCampaign
      }
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setError(null);
          try {
            await onSubmit({
              title: title.trim(),
              description: description.trim(),
              amountPerUnit: Number(amountPerUnit),
              dueDate,
              makeActive: isEditing ? status === 'active' : makeActive,
              status: isEditing ? status : undefined,
            });
            onClose();
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : lang === 'fr'
                ? 'Erreur lors de l’enregistrement.'
                : 'حدث خطأ أثناء الحفظ.'
            );
          } finally {
            setSaving(false);
          }
        }}
        className="space-y-4"
      >
        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}
        <label className="block text-xs font-medium text-slate-700">
          {lang === 'fr' ? 'Objet de la campagne *' : 'عنوان طلب المساهمة *'}
          <input
            required
            minLength={2}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={lang === 'fr' ? 'Ex. Cotisation Trimestrielle — T1 2027' : 'مثال: اشتراك الثلاثي الأول 2027'}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </label>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? `Montant par voisin (${currency}) *` : `المبلغ لكل جار (${currency}) *`}
            <input
              type="number"
              required
              min={1}
              value={amountPerUnit}
              onChange={(e) => setAmountPerUnit(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Échéance *' : 'تاريخ الاستحقاق *'}
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
            />
          </label>
        </div>
        <label className="block text-xs font-medium text-slate-700">
          {lang === 'fr' ? 'Description' : 'الوصف'}
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </label>
        {isEditing ? (
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Statut de l’appel de fonds' : 'حالة طلب المساهمة'}
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'active' | 'closed' | 'draft')}
              className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
            >
              <option value="active">{lang === 'fr' ? 'Active' : 'نشطة'}</option>
              <option value="draft">{lang === 'fr' ? 'Brouillon' : 'مسودة'}</option>
              <option value="closed">{lang === 'fr' ? 'Clôturée' : 'مغلقة'}</option>
            </select>
          </label>
        ) : (
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={makeActive}
              onChange={(e) => setMakeActive(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            {lang === 'fr'
              ? 'Définir comme appel de fonds actif et notifier les voisins'
              : 'تفعيل كطلب مساهمة نشط وإشعار الجيران'}
          </label>
        )}
        <div className="pt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {saving ? '...' : isEditing ? t.save : t.confirm}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ---------- RESIDENT DECLARE PAYMENT MODAL ---------- */
export function DeclarePaymentModal({
  defaultAmount,
  currency,
  lang,
  onClose,
  onSubmit,
}: {
  defaultAmount: number;
  currency: string;
  lang: LangCode;
  onClose: () => void;
  onSubmit: (payload: {
    amount: number;
    paymentDate: string;
    method: PaymentMethod;
    reference: string;
    proofUrl: string;
    notes: string;
  }) => Promise<void>;
}) {
  const t = DICTIONARY[lang];
  const [amount, setAmount] = useState(String(defaultAmount > 0 ? defaultAmount : ''));
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [method, setMethod] = useState<PaymentMethod>('transfer');
  const [reference, setReference] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  return (
    <ModalShell title={t.declarePayment} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            await onSubmit({
              amount: Number(amount),
              paymentDate,
              method,
              reference,
              proofUrl,
              notes,
            });
            onClose();
          } finally {
            setSaving(false);
          }
        }}
        className="space-y-4"
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? `Montant versé (${currency}) *` : `المبلغ المدفوع (${currency}) *`}
            <input
              type="number"
              required
              min={1}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Date du paiement *' : 'تاريخ الدفع *'}
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 tabular-nums"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Mode' : 'الطريقة'}
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {METHOD_LABELS[lang][m]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {lang === 'fr' ? 'Référence virement / chèque' : 'مرجع التحويل / الشيك'}
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </label>
        </div>
        <label className="block text-xs font-medium text-slate-700">
          {lang === 'fr' ? 'Lien justificatif (https://, optionnel)' : 'رابط إثبات الدفع (https://)'}
          <input
            type="url"
            value={proofUrl}
            onChange={(e) => setProofUrl(e.target.value)}
            placeholder="https://..."
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </label>
        <label className="block text-xs font-medium text-slate-700">
          {lang === 'fr' ? 'Note au syndic' : 'ملاحظة للمسير'}
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </label>
        <div className="pt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {saving ? '...' : lang === 'fr' ? 'Envoyer pour validation' : 'إرسال للمراجعة'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ---------- BULK REMINDER MODAL ---------- */
export function BulkReminderModal({
  count,
  lang,
  onClose,
  onSubmit,
}: {
  count: number;
  lang: LangCode;
  onClose: () => void;
  onSubmit: (title: string, message: string) => Promise<void>;
}) {
  const t = DICTIONARY[lang];
  const [title, setTitle] = useState(
    lang === 'fr' ? 'Rappel de cotisation copropriété' : 'تذكير باشتراك الإقامة'
  );
  const [message, setMessage] = useState(
    lang === 'fr'
      ? "Bonjour, merci de bien vouloir régulariser votre cotisation en cours afin d'assurer la continuité des charges communes."
      : 'مرحباً، يرجى التكرم بتسوية مساهمتكم الحالية لضمان استمرارية الخدمات المشتركة.'
  );
  const [saving, setSaving] = useState(false);

  return (
    <ModalShell title={`${t.sendBulkReminder} (${count})`} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            await onSubmit(title, message);
            onClose();
          } finally {
            setSaving(false);
          }
        }}
        className="space-y-4"
      >
        <p className="text-xs text-slate-600">
          {lang === 'fr'
            ? `Un rappel sera enregistré et envoyé à ${count} voisin(s) n'ayant pas encore soldé leur cotisation.`
            : `سيتم تسجيل وإرسال تذكير إلى ${count} جاراً لم يكملوا سدادهم بعد.`}
        </p>
        <label className="block text-xs font-medium text-slate-700">
          {lang === 'fr' ? 'Objet' : 'العنوان'}
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </label>
        <label className="block text-xs font-medium text-slate-700">
          {lang === 'fr' ? 'Message' : 'الرسالة'}
          <textarea
            rows={4}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </label>
        <div className="pt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={saving || count === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {saving ? '...' : t.confirm}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
