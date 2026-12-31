import { useState } from 'react';
import { Check, Copy, Download, Eye, EyeOff, LockKeyhole, RefreshCw, Sparkles, X } from 'lucide-react';
import { api, getBackendMode } from '../services/apiClient';
import type { LangCode } from '../types/condo';
import type { GeneratedNeighborPassword, PortalUnit } from '../types/portal';

interface NeighborPasswordsModalProps {
  units: PortalUnit[];
  lang: LangCode;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

export function NeighborPasswordsModal({
  units,
  lang,
  onClose,
  onChanged,
}: NeighborPasswordsModalProps) {
  const [busy, setBusy] = useState(false);
  const [rowBusyLot, setRowBusyLot] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generatedMap, setGeneratedMap] = useState<Map<number, GeneratedNeighborPassword>>(() => new Map());
  const [skippedLots, setSkippedLots] = useState<number[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [draftPasswords, setDraftPasswords] = useState<Record<number, string>>({});
  const [showDrafts, setShowDrafts] = useState<Record<number, boolean>>({});
  const [search, setSearch] = useState('');

  const isFirebase = getBackendMode() === 'firebase';
  const activeCount = units.filter((u) => u.hasPassword).length;
  const missingCount = units.length - activeCount;
  const generatedList = Array.from(generatedMap.values()).sort((a, b) => a.lotNumber - b.lotNumber);

  const filteredUnits = units.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(u.lotNumber).includes(q.replace('#', '')) ||
      u.ownerName.toLowerCase().includes(q)
    );
  });

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleBatch = async (forceAll: boolean) => {
    setBusy(true);
    setError(null);
    setSkippedLots([]);
    try {
      const res = await api.generatePasswordsBatch(forceAll);
      setGeneratedMap((prev) => {
        const next = new Map(prev);
        for (const item of res.passwords) {
          next.set(item.lotNumber, item);
        }
        return next;
      });
      if (Array.isArray(res.skipped) && res.skipped.length > 0) {
        setSkippedLots(res.skipped);
      }
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création des mots de passe.');
    } finally {
      setBusy(false);
    }
  };

  const handleSingleAuto = async (unit: PortalUnit) => {
    setRowBusyLot(unit.lotNumber);
    setError(null);
    try {
      const res = await api.resetTenantPassword(unit.lotNumber, '', true);
      if (res.password) {
        setGeneratedMap((prev) => {
          const next = new Map(prev);
          next.set(unit.lotNumber, {
            unitId: unit.unitId,
            lotNumber: unit.lotNumber,
            ownerName: unit.ownerName,
            password: res.password!,
            createdAt: res.createdAt || new Date().toISOString(),
          });
          return next;
        });
      }
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création du mot de passe.');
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
      setGeneratedMap((prev) => {
        const next = new Map(prev);
        next.set(unit.lotNumber, {
          unitId: unit.unitId,
          lotNumber: unit.lotNumber,
          ownerName: unit.ownerName,
          password: val,
          createdAt: new Date().toISOString(),
        });
        return next;
      });
      setDraftPasswords((prev) => ({ ...prev, [unit.lotNumber]: '' }));
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement du mot de passe.');
    } finally {
      setRowBusyLot(null);
    }
  };

  const handleDownloadCsv = () => {
    const header = ['Lot', 'Voisin', 'Mot de passe'];
    const lines = [
      header.join(';'),
      ...generatedList.map((g) =>
        [`#${g.lotNumber}`, (g.ownerName || '').replace(/;/g, ' '), g.password].join(';')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mots_de_passe_batiment54.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyAll = () => {
    const text = generatedList
      .map((g) => `Lot #${g.lotNumber}${g.ownerName ? ` (${g.ownerName})` : ''} : ${g.password}`)
      .join('\n');
    void copyText(text, 'all');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LockKeyhole className="w-5 h-5 text-[#0F766E]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {lang === 'fr'
                  ? 'Création des mots de passe voisins (40 lots)'
                  : 'إنشاء كلمات مرور الجيران (40 شقة)'}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === 'fr'
                  ? 'Créez ou générez un mot de passe sécurisé pour chaque voisin (min. 6 caractères). Jamais stocké en clair.'
                  : 'أنشئ أو ولّد كلمة مرور آمنة لكل جار (6 أحرف على الأقل). لا تُحفظ كنص مكشوف.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto clean-scroll">
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              <p className="text-xl font-bold text-emerald-800 tabular-nums">{activeCount}</p>
              <p className="text-[11px] font-medium text-emerald-700">
                {lang === 'fr' ? 'Mots de passe actifs' : 'حسابات بكلمة مرور'}
              </p>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
              <p className="text-xl font-bold text-amber-800 tabular-nums">{missingCount}</p>
              <p className="text-[11px] font-medium text-amber-700">
                {lang === 'fr' ? 'Sans mot de passe' : 'بدون كلمة مرور'}
              </p>
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 leading-relaxed">
              {error}
            </p>
          )}

          {skippedLots.length > 0 && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
              {lang === 'fr'
                ? `Lots déjà existants ignorés sur Firebase : #${skippedLots.join(', #')}. Modifiez-les depuis la console Firebase si nécessaire.`
                : `تم تخطي الشقق المفعّلة مسبقاً على Firebase: #${skippedLots.join(', #')}.`}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy || missingCount === 0}
              onClick={() => void handleBatch(false)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {busy
                ? lang === 'fr'
                  ? 'Création en cours...'
                  : 'جارٍ الإنشاء...'
                : lang === 'fr'
                ? `Créer pour les lots sans mot de passe (${missingCount})`
                : `إنشاء للشقق بدون كلمة مرور (${missingCount})`}
            </button>
            {!isFirebase && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBatch(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {lang === 'fr' ? 'Régénérer les 40 mots de passe' : 'إعادة توليد الجميع (40)'}
              </button>
            )}
          </div>

          {generatedList.length > 0 && (
            <div className="space-y-2.5 bg-teal-50/60 border border-teal-200 rounded-xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900">
                  {lang === 'fr'
                    ? `${generatedList.length} mot(s) de passe créé(s) dans cette session — copiez ou exportez maintenant :`
                    : `تم إنشاء ${generatedList.length} كلمة مرور — انسخها أو حمّلها الآن:`}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCopyAll}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-teal-200 hover:bg-teal-50 rounded-lg cursor-pointer"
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-amber-800">
                {lang === 'fr'
                  ? 'Pour votre sécurité, les mots de passe complets ne seront plus affichés après la fermeture de cette fenêtre.'
                  : 'لأسباب أمنية، لن تظهر كلمات المرور كاملة بعد إغلاق هذه النافذة.'}
              </p>
            </div>
          )}

          <div className="space-y-3 border-t border-slate-200 pt-4">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                lang === 'fr'
                  ? 'Rechercher un voisin par numéro (#1 à #40) ou nom...'
                  : 'ابحث برقم الشقة (#1 إلى #40) أو الاسم...'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
            />

            <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 clean-scroll">
              {filteredUnits.map((u) => {
                const fresh = generatedMap.get(u.lotNumber);
                const rowBusy = rowBusyLot === u.lotNumber || busy;
                const show = Boolean(showDrafts[u.lotNumber]);
                return (
                  <div
                    key={u.unitId}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          #{u.lotNumber}
                        </span>
                        <span className="font-medium text-slate-800 truncate">{u.ownerName}</span>
                        <span
                          className={`text-[11px] font-medium shrink-0 ${
                            u.hasPassword ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {u.hasPassword
                            ? lang === 'fr'
                              ? 'Actif'
                              : 'مفعّل'
                            : lang === 'fr'
                            ? 'Aucun'
                            : 'بدون'}
                        </span>
                      </div>
                      {fresh && (
                        <div className="mt-1.5 flex items-center gap-2">
                          <code className="font-mono font-semibold text-[#0F766E] bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                            {fresh.password}
                          </code>
                          <button
                            type="button"
                            onClick={() => void copyText(fresh.password, u.unitId)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F766E] hover:underline cursor-pointer"
                          >
                            {copiedId === u.unitId ? (
                              <Check className="w-3 h-3 text-emerald-700" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {copiedId === u.unitId
                              ? lang === 'fr'
                                ? 'Copié'
                                : 'تم النسخ'
                              : lang === 'fr'
                              ? 'Copier'
                              : 'نسخ'}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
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
                          placeholder={lang === 'fr' ? 'Mot de passe...' : 'كلمة المرور...'}
                          className="w-36 pe-7 ps-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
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
                          {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => void handleSingleManual(u)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        {lang === 'fr' ? 'Définir' : 'حفظ'}
                      </button>
                      <button
                        type="button"
                        disabled={rowBusy}
                        onClick={() => void handleSingleAuto(u)}
                        title={lang === 'fr' ? 'Générer automatiquement' : 'توليد تلقائي'}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F766E] bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        {lang === 'fr' ? 'Auto' : 'تلقائي'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
