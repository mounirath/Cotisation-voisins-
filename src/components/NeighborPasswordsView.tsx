import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Dices,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  LockKeyhole,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { api, getBackendMode } from '../services/apiClient';
import { copyToClipboard } from '../utils/clipboard';
import {
  exportNeighborPasswordsCsv,
  exportNeighborPasswordsExcel,
  exportNeighborPasswordsPdf,
  exportRegisteredPasswordsCsv,
  exportRegisteredPasswordsExcel,
  exportRegisteredPasswordsPdf,
} from '../utils/exports';
import type { LangCode } from '../types/condo';
import type { GeneratedNeighborPassword, PasswordResetRequest, PortalUnit } from '../types/portal';

const FIREBASE_USERS_URL =
  'https://console.firebase.google.com/project/elegant-impulse-s53bd/authentication/users';

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const PASSWORD_SYMBOLS = '!@#$%&*?';

function generateLocalPassword(length: number, includeSymbols: boolean): string {
  const safeLen = Math.max(8, Math.min(24, Math.floor(length)));
  const alphabet = includeSymbols ? PASSWORD_ALPHABET + PASSWORD_SYMBOLS : PASSWORD_ALPHABET;
  const rnd = new Uint8Array(safeLen);
  crypto.getRandomValues(rnd);
  let pwd = '';
  for (let i = 0; i < safeLen; i++) {
    pwd += alphabet[rnd[i] % alphabet.length];
  }
  return pwd;
}

interface NeighborPasswordsViewProps {
  units: PortalUnit[];
  resetRequests: PasswordResetRequest[];
  condoName?: string;
  lang: LangCode;
  generatedMap: Record<number, GeneratedNeighborPassword>;
  onRecordPasswords: (items: GeneratedNeighborPassword[]) => void;
  onChanged: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function NeighborPasswordsView({
  units,
  resetRequests,
  condoName,
  lang,
  generatedMap,
  onRecordPasswords,
  onChanged,
  onToast,
}: NeighborPasswordsViewProps) {
  const [passwordLength, setPasswordLength] = useState<number>(10);
  const [includeSymbols, setIncludeSymbols] = useState<boolean>(false);
  const [busy, setBusy] = useState(false);
  const [rowBusyLot, setRowBusyLot] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skippedLots, setSkippedLots] = useState<number[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [draftPasswords, setDraftPasswords] = useState<Record<number, string>>({});
  const [showDrafts, setShowDrafts] = useState<Record<number, boolean>>({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'missing'>('all');
  const [autoDownloadPdf, setAutoDownloadPdf] = useState<boolean>(false);

  const isFirebase = getBackendMode() === 'firebase';
  const activeCount = units.filter((u) => u.hasPassword).length;
  const missingCount = units.length - activeCount;
  const generatedList = Object.values(generatedMap).sort((a, b) => a.lotNumber - b.lotNumber);
  const registeredCount = units.filter((u) => u.hasPassword || Boolean(generatedMap[u.lotNumber])).length;

  const filteredUnits = units.filter((u) => {
    if (statusFilter === 'active' && !u.hasPassword) return false;
    if (statusFilter === 'missing' && u.hasPassword) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(u.lotNumber).includes(q.replace('#', '')) ||
      u.ownerName.toLowerCase().includes(q)
    );
  });

  const copyText = async (text: string, id: string, label?: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
      onToast(
        label ||
          (lang === 'fr' ? 'Mot de passe copié.' : 'تم نسخ كلمة المرور.')
      );
    } else {
      onToast(
        lang === 'fr'
          ? 'Copie impossible : sélectionnez le mot de passe manuellement.'
          : 'تعذر النسخ تلقائياً، يرجى النسخ يدوياً.'
      );
    }
  };

  const handlePreviewRandom = (lotNumber: number) => {
    const pwd = generateLocalPassword(passwordLength, includeSymbols);
    setDraftPasswords((prev) => ({ ...prev, [lotNumber]: pwd }));
    setShowDrafts((prev) => ({ ...prev, [lotNumber]: true }));
  };

  const handleBatch = async (forceAll: boolean) => {
    setBusy(true);
    setError(null);
    setSkippedLots([]);
    try {
      const res = await api.generatePasswordsBatch(forceAll, {
        passwordLength,
        includeSymbols,
      });
      onRecordPasswords(res.passwords);
      if (autoDownloadPdf && res.passwords.length > 0) {
        exportNeighborPasswordsPdf(res.passwords, condoName || 'Résidence Bâtiment 54');
      }
      if (Array.isArray(res.skipped) && res.skipped.length > 0) {
        setSkippedLots(res.skipped);
      }
      await onChanged();
      onToast(
        lang === 'fr'
          ? `${res.passwords.length} mot(s) de passe généré(s).`
          : `تم توليد ${res.passwords.length} كلمة مرور.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la génération.');
    } finally {
      setBusy(false);
    }
  };

  const handleSingleAuto = async (unit: PortalUnit) => {
    setRowBusyLot(unit.lotNumber);
    setError(null);
    try {
      const res = await api.resetTenantPassword(unit.lotNumber, '', true, {
        passwordLength,
        includeSymbols,
      });
      if (res.password) {
        onRecordPasswords([
          {
            unitId: unit.unitId,
            lotNumber: unit.lotNumber,
            ownerName: unit.ownerName,
            password: res.password,
            createdAt: res.createdAt || new Date().toISOString(),
          },
        ]);
        await copyToClipboard(res.password);
      }
      await onChanged();
      onToast(
        lang === 'fr'
          ? `Mot de passe généré et copié pour Lot #${unit.lotNumber}.`
          : `تم توليد ونسخ كلمة مرور للشقة #${unit.lotNumber}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la génération.');
    } finally {
      setRowBusyLot(null);
    }
  };

  const handleDismissReset = async (lotNumber: number) => {
    setRowBusyLot(lotNumber);
    setError(null);
    try {
      await api.dismissPasswordReset(lotNumber);
      await onChanged();
      onToast(
        lang === 'fr'
          ? `Demande du Lot #${lotNumber} marquée comme traitée.`
          : `تم إغلاق طلب الشقة #${lotNumber}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la suppression de la demande.');
    } finally {
      setRowBusyLot(null);
    }
  };

  const handleSingleManual = async (unit: PortalUnit) => {
    const val = (draftPasswords[unit.lotNumber] || '').trim();
    if (val.length < 6) {
      setError(
        lang === 'fr'
          ? `Le mot de passe du lot #${unit.lotNumber} doit contenir au moins 6 caractères.`
          : `يجب أن تحتوي كلمة مرور الشقة #${unit.lotNumber} على 6 أحرف على الأقل.`
      );
      return;
    }
    setRowBusyLot(unit.lotNumber);
    setError(null);
    try {
      await api.resetTenantPassword(unit.lotNumber, val, false);
      onRecordPasswords([
        {
          unitId: unit.unitId,
          lotNumber: unit.lotNumber,
          ownerName: unit.ownerName,
          password: val,
          createdAt: new Date().toISOString(),
        },
      ]);
      setDraftPasswords((prev) => ({ ...prev, [unit.lotNumber]: '' }));
      await onChanged();
      onToast(
        lang === 'fr'
          ? `Mot de passe enregistré pour Lot #${unit.lotNumber}.`
          : `تم حفظ كلمة مرور الشقة #${unit.lotNumber}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setRowBusyLot(null);
    }
  };

  const handleDownloadCsv = () => {
    if (generatedList.length === 0) return;
    exportNeighborPasswordsCsv(generatedList);
    onToast(
      lang === 'fr'
        ? `Fichier CSV téléchargé (${generatedList.length} lot(s)).`
        : `تم تحميل ملف CSV (${generatedList.length}).`
    );
  };

  const handleDownloadExcel = () => {
    if (generatedList.length === 0) return;
    exportNeighborPasswordsExcel(generatedList);
    onToast(
      lang === 'fr'
        ? `Fichier Excel téléchargé (${generatedList.length} lot(s)).`
        : `تم تحميل ملف Excel (${generatedList.length}).`
    );
  };

  const handleDownloadPdf = () => {
    if (generatedList.length === 0) return;
    exportNeighborPasswordsPdf(generatedList, condoName || 'Résidence Bâtiment 54');
    onToast(
      lang === 'fr'
        ? `Fichier PDF téléchargé (${generatedList.length} lot(s)).`
        : `تم تحميل ملف PDF (${generatedList.length}).`
    );
  };

  const handleDownloadRegistered = (format: 'pdf' | 'excel' | 'csv') => {
    if (registeredCount === 0) return;
    if (format === 'pdf') {
      exportRegisteredPasswordsPdf(units, generatedMap, condoName || 'Résidence Bâtiment 54');
    } else if (format === 'excel') {
      exportRegisteredPasswordsExcel(units, generatedMap);
    } else {
      exportRegisteredPasswordsCsv(units, generatedMap);
    }
    const label = format === 'pdf' ? 'PDF' : format === 'excel' ? 'Excel' : 'CSV';
    onToast(
      lang === 'fr'
        ? `${label} des mots de passe enregistrés téléchargé (${registeredCount} lot(s)).`
        : `تم تحميل ملف ${label} للحسابات المسجّلة (${registeredCount}).`
    );
  };

  const handleCopyAll = () => {
    const text = generatedList
      .map((g) => `Lot #${g.lotNumber}${g.ownerName ? ` (${g.ownerName})` : ''} : ${g.password}`)
      .join('\n');
    void copyText(
      text,
      'all',
      lang === 'fr'
        ? `${generatedList.length} mot(s) de passe copié(s).`
        : `تم نسخ ${generatedList.length} كلمة مرور.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1">
            {lang === 'fr'
              ? 'Administration · 40 voisins (#1 à #40)'
              : 'الإدارة · 40 جاراً (#1 إلى #40)'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <LockKeyhole className="w-6 h-6 text-[#0F766E]" />
            {lang === 'fr' ? 'Générateur de mots de passe' : 'مولّد كلمات المرور'}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || missingCount === 0}
            onClick={() => void handleBatch(false)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {busy
              ? lang === 'fr'
                ? 'Génération en cours...'
                : 'جارٍ التوليد...'
              : lang === 'fr'
              ? `Générer pour les lots sans mot de passe (${missingCount})`
              : `توليد للشقق بدون كلمة مرور (${missingCount})`}
          </button>
          {!isFirebase && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBatch(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'Régénérer les 40' : 'إعادة توليد الجميع (40)'}
            </button>
          )}
          <button
            type="button"
            disabled={registeredCount === 0}
            onClick={() => handleDownloadRegistered('pdf')}
            title={
              lang === 'fr'
                ? 'Télécharger tous les mots de passe enregistrés (les anciens comptes chiffrés sont indiqués)'
                : 'تحميل قائمة جميع كلمات المرور المسجّلة'
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {lang === 'fr'
              ? `Télécharger les enregistrés PDF (${registeredCount})`
              : `تحميل المسجّلة PDF (${registeredCount})`}
          </button>
          <button
            type="button"
            disabled={registeredCount === 0}
            onClick={() => handleDownloadRegistered('excel')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            disabled={registeredCount === 0}
            onClick={() => handleDownloadRegistered('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Pending Forgot-Password Requests */}
      {resetRequests.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-amber-950 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              {lang === 'fr'
                ? `Demandes « Mot de passe oublié » en attente (${resetRequests.length})`
                : `طلبات « نسيت كلمة المرور » قيد الانتظار (${resetRequests.length})`}
            </h2>
          </div>
          <div className="divide-y divide-amber-200/70">
            {resetRequests.map((req) => {
              const unit = units.find((u) => u.lotNumber === req.lotNumber);
              const existingOnFirebase = isFirebase && Boolean(unit?.hasPassword);
              const rowBusy = rowBusyLot === req.lotNumber || busy;
              return (
                <div
                  key={req.unitId}
                  className="py-3 first:pt-1 last:pb-0 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="text-xs text-amber-950 space-y-0.5">
                    <p className="font-semibold">
                      {lang === 'fr' ? `Lot #${req.lotNumber}` : `شقة #${req.lotNumber}`}
                      {unit?.ownerName ? ` · ${unit.ownerName}` : ''}
                    </p>
                    <p className="text-amber-900">
                      {lang === 'fr' ? 'Contact saisi :' : 'بيانات الاتصال:'}{' '}
                      <span className="font-medium">{req.contact}</span>
                    </p>
                    {req.note && (
                      <p className="text-amber-800 italic">« {req.note} »</p>
                    )}
                    <p className="text-[11px] text-amber-700">
                      {new Date(req.createdAt).toLocaleString(lang === 'fr' ? 'fr-FR' : 'ar-DZ', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {existingOnFirebase ? (
                      <a
                        href={FIREBASE_USERS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {lang === 'fr' ? 'Ouvrir Firebase Auth' : 'فتح Firebase Auth'}
                      </a>
                    ) : unit ? (
                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => void handleSingleAuto(unit)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {lang === 'fr' ? 'Nouveau mot de passe & copier' : 'توليد ونسخ كلمة جديدة'}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={rowBusy}
                      onClick={() => void handleDismissReset(req.lotNumber)}
                      className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-white/80 border border-amber-300 hover:bg-white disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      {lang === 'fr' ? 'Marquer traitée' : 'تمت المعالجة'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* KPIs + Generator Options */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 grid grid-cols-3 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 text-center">
            <p className="text-2xl font-bold text-slate-900 tabular-nums">{units.length}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {lang === 'fr' ? 'Total lots' : 'إجمالي الشقق'}
            </p>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center">
            <p className="text-2xl font-bold text-emerald-800 tabular-nums">{activeCount}</p>
            <p className="text-[11px] font-medium text-emerald-700 mt-0.5">
              {lang === 'fr' ? 'Actifs' : 'مفعّلة'}
            </p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-center">
            <p className="text-2xl font-bold text-amber-800 tabular-nums">{missingCount}</p>
            <p className="text-[11px] font-medium text-amber-700 mt-0.5">
              {lang === 'fr' ? 'Manquants' : 'ناقصة'}
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-800">
              {lang === 'fr' ? 'Paramètres du générateur' : 'إعدادات المولّد'}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <label className="inline-flex items-center gap-2">
                <span>{lang === 'fr' ? 'Longueur :' : 'الطول:'}</span>
                <select
                  value={passwordLength}
                  onChange={(e) => setPasswordLength(Number(e.target.value))}
                  className="px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                >
                  <option value={8}>8 {lang === 'fr' ? 'caractères' : 'أحرف'}</option>
                  <option value={10}>10 {lang === 'fr' ? 'caractères' : 'أحرف'}</option>
                  <option value={12}>12 {lang === 'fr' ? 'caractères' : 'أحرف'}</option>
                  <option value={16}>16 {lang === 'fr' ? 'caractères' : 'أحرف'}</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSymbols}
                  onChange={(e) => setIncludeSymbols(e.target.checked)}
                  className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <span>{lang === 'fr' ? 'Inclure symboles (!@#$%&*?)' : 'إدراج رموز (!@#$%&*?)'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoDownloadPdf}
                  onChange={(e) => setAutoDownloadPdf(e.target.checked)}
                  className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <span>
                  {lang === 'fr'
                    ? 'Télécharger le PDF automatiquement après génération'
                    : 'تحميل ملف PDF تلقائياً بعد التوليد'}
                </span>
              </label>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 max-w-xs">
            {lang === 'fr'
              ? 'Les anciens mots de passe sont chiffrés et non récupérables : le PDF indique leur statut et inclut en clair ceux créés durant cette session.'
              : 'كلمات المرور السابقة مشفرة ولا يمكن استرجاعها: يتضمن الملف حالتها بالإضافة إلى الكلمات الجديدة.'}
          </p>
        </div>
      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 leading-relaxed">
          {error}
        </p>
      )}

      {skippedLots.length > 0 && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 leading-relaxed">
          {lang === 'fr'
            ? `Lots déjà existants ignorés sur Firebase : #${skippedLots.join(', #')}. Modifiez-les depuis la console Firebase si nécessaire.`
            : `تم تخطي الشقق المفعّلة مسبقاً على Firebase: #${skippedLots.join(', #')}.`}
        </p>
      )}

      {generatedList.length > 0 && (
        <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <p className="font-semibold text-slate-900">
              {lang === 'fr'
                ? `${generatedList.length} mot(s) de passe généré(s) pendant cette session`
                : `تم توليد ${generatedList.length} كلمة مرور في هذه الجلسة`}
            </p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              {lang === 'fr'
                ? 'Copiez-les ou exportez le CSV avant de vous déconnecter (ils sont effacés à la fermeture de la session admin).'
                : 'انسخها أو صدّر ملف CSV قبل تسجيل الخروج (تُحذف عند إغلاق جلسة الإدارة).'}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-teal-200 hover:bg-teal-50 rounded-lg cursor-pointer"
            >
              {copiedId === 'all' ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {lang === 'fr' ? 'Copier tout' : 'نسخ الكل'}
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-teal-200 hover:bg-teal-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-teal-200 hover:bg-teal-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            lang === 'fr'
              ? 'Rechercher un voisin par numéro (#1 à #40) ou nom...'
              : 'ابحث برقم الشقة (#1 إلى #40) أو الاسم...'
          }
          className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">{lang === 'fr' ? 'Tous les lots (40)' : 'جميع الشقق (40)'}</option>
          <option value="active">{lang === 'fr' ? 'Avec mot de passe' : 'بكلمة مرور'}</option>
          <option value="missing">{lang === 'fr' ? 'Sans mot de passe' : 'بدون كلمة مرور'}</option>
        </select>
      </div>

      {/* 40 Neighbors Password Generator Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <th className="py-3 px-4 text-start">#</th>
              <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Voisin' : 'الجار'}</th>
              <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Statut' : 'الحالة'}</th>
              <th className="py-3 px-4 text-start">
                {lang === 'fr' ? 'Mot de passe généré (session)' : 'كلمة المرور المولّدة'}
              </th>
              <th className="py-3 px-4 text-end">
                {lang === 'fr' ? 'Générer / Enregistrer' : 'توليد / حفظ'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredUnits.map((u) => {
              const fresh = generatedMap[u.lotNumber];
              const rowBusy = rowBusyLot === u.lotNumber || busy;
              const show = Boolean(showDrafts[u.lotNumber]);
              const draftVal = draftPasswords[u.lotNumber] || '';
              return (
                <tr key={u.unitId} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    #{u.lotNumber}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900 text-xs sm:text-sm">{u.ownerName}</p>
                    <p className="text-[11px] text-slate-400">
                      {u.building} · {u.floor}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-xs whitespace-nowrap">
                    {u.hasPassword ? (
                      <span className="text-emerald-700 font-semibold">
                        {lang === 'fr' ? 'Actif' : 'مفعّل'}
                      </span>
                    ) : (
                      <span className="text-amber-700 font-medium">
                        {lang === 'fr' ? 'À créer' : 'غير مفعّل'}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs whitespace-nowrap">
                    {fresh ? (
                      <div className="inline-flex items-center gap-2">
                        <code className="font-mono font-semibold text-[#0F766E] bg-teal-50 border border-teal-200 px-2 py-1 rounded select-all">
                          {fresh.password}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              fresh.password,
                              u.unitId,
                              lang === 'fr'
                                ? `Mot de passe du Lot #${u.lotNumber} copié.`
                                : `تم نسخ كلمة مرور الشقة #${u.lotNumber}.`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F766E] bg-white border border-teal-200 hover:bg-teal-50 rounded cursor-pointer"
                        >
                          {copiedId === u.unitId ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                              <span className="text-emerald-700">
                                {lang === 'fr' ? 'Copié' : 'تم النسخ'}
                              </span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>{lang === 'fr' ? 'Copier' : 'نسخ'}</span>
                            </>
                          )}
                        </button>
                      </div>
                    ) : u.hasPassword ? (
                      <span className="text-[11px] text-slate-400">
                        {lang === 'fr' ? 'Chiffré — cliquez Auto pour renouveler' : 'مشفرة — اضغط تلقائي للتجديد'}
                      </span>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                      <div className="relative">
                        <input
                          type={show ? 'text' : 'password'}
                          value={draftPasswords[u.lotNumber] || ''}
                          onChange={(e) =>
                            setDraftPasswords((prev) => ({
                              ...prev,
                              [u.lotNumber]: e.target.value,
                            }))
                          }
                          placeholder={lang === 'fr' ? 'Min. 6 car...' : '6 أحرف على الأقل...'}
                          className="w-36 sm:w-40 pe-7 ps-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowDrafts((prev) => ({
                              ...prev,
                              [u.lotNumber]: !prev[u.lotNumber],
                            }))
                          }
                          aria-label="Afficher"
                          className="absolute inset-y-0 end-0 px-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {show ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePreviewRandom(u.lotNumber)}
                        title={
                          lang === 'fr'
                            ? 'Remplir avec un mot de passe aléatoire'
                            : 'تعبئة بكلمة مرور عشوائية'
                        }
                        className="p-1.5 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        <Dices className="w-3.5 h-3.5" />
                      </button>
                      {draftVal && (
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              draftVal,
                              `draft-${u.lotNumber}`,
                              lang === 'fr'
                                ? `Brouillon du Lot #${u.lotNumber} copié.`
                                : `تم نسخ كلمة المرور المؤقتة للشقة #${u.lotNumber}.`
                            )
                          }
                          title={lang === 'fr' ? 'Copier ce mot de passe' : 'نسخ كلمة المرور'}
                          className="p-1.5 text-[#0F766E] bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
                        >
                          {copiedId === `draft-${u.lotNumber}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => void handleSingleManual(u)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        {lang === 'fr' ? 'Enregistrer' : 'حفظ'}
                      </button>
                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => void handleSingleAuto(u)}
                        title={
                          lang === 'fr'
                            ? 'Générer et enregistrer en 1 clic'
                            : 'توليد وحفظ بنقرة واحدة'
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F766E] bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        {lang === 'fr' ? 'Auto' : 'تلقائي'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
