import { useState } from 'react';
import { Check, Copy, Download, KeyRound, RefreshCw, X } from 'lucide-react';
import { api } from '../services/apiClient';
import type { LangCode } from '../types/condo';
import type { GeneratedAccessKey, PortalUnit } from '../types/portal';

interface AccessKeysModalProps {
  units: PortalUnit[];
  lang: LangCode;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

export function AccessKeysModal({ units, lang, onClose, onChanged }: AccessKeysModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedAccessKey[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeCount = units.filter((u) => u.accessKeyStatus === 'active').length;
  const usedCount = units.filter((u) => u.hasPassword || u.accessKeyStatus === 'used').length;
  const missingCount = units.filter((u) => !u.hasPassword && u.accessKeyStatus !== 'active').length;

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleBatch = async (forceAll: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.generateAccessKeysBatch(forceAll);
      setGenerated(res.keys);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la génération.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsv = () => {
    const header = ['Lot', 'Voisin', 'Clé d’accès'];
    const lines = [
      header.join(';'),
      ...generated.map((g) => [`#${g.lotNumber}`, (g.ownerName || '').replace(/;/g, ' '), g.accessKey].join(';')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cles_acces_batiment54.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyAll = () => {
    const text = generated
      .map((g) => `Lot #${g.lotNumber}${g.ownerName ? ` (${g.ownerName})` : ''} : ${g.accessKey}`)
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
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-[#0F766E]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {lang === 'fr' ? 'Clés d’accès locataires (40 lots)' : 'مفاتيح الدخول للسكان (40 شقة)'}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === 'fr'
                  ? 'Chaque clé est à usage unique et chiffrée (SHA-256) côté serveur.'
                  : 'كل مفتاح مخصص لاستخدام واحد ومشفر لحماية حسابات السكان.'}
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
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              <p className="text-xl font-bold text-emerald-800 tabular-nums">{usedCount}</p>
              <p className="text-[11px] font-medium text-emerald-700">
                {lang === 'fr' ? 'Comptes activés' : 'حسابات مفعّلة'}
              </p>
            </div>
            <div className="bg-teal-50 border border-teal-200 rounded-xl p-3">
              <p className="text-xl font-bold text-[#0F766E] tabular-nums">{activeCount}</p>
              <p className="text-[11px] font-medium text-[#0F766E]">
                {lang === 'fr' ? 'Clés actives' : 'مفاتيح نشطة'}
              </p>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
              <p className="text-xl font-bold text-amber-800 tabular-nums">{missingCount}</p>
              <p className="text-[11px] font-medium text-amber-700">
                {lang === 'fr' ? 'Sans clé active' : 'بدون مفتاح'}
              </p>
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy || missingCount === 0}
              onClick={() => void handleBatch(false)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {lang === 'fr'
                ? `Générer les clés manquantes (${missingCount})`
                : `توليد المفاتيح الناقصة (${missingCount})`}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBatch(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'Régénérer les 40 clés' : 'إعادة توليد جميع المفاتيح (40)'}
            </button>
          </div>

          {generated.length > 0 && (
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900">
                  {lang === 'fr'
                    ? `${generated.length} clé(s) nouvellement générée(s) — copiez ou téléchargez maintenant :`
                    : `تم توليد ${generated.length} مفتاحاً — انسخها أو حمّلها الآن:`}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCopyAll}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    {copiedId === 'all' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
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

              <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 clean-scroll">
                {generated.map((g) => (
                  <div key={g.unitId} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-slate-900 me-2 tabular-nums">#{g.lotNumber}</span>
                      <span className="text-slate-600 truncate">{g.ownerName || `Lot #${g.lotNumber}`}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <code className="font-mono font-semibold text-[#0F766E] bg-teal-50 border border-teal-200 px-2 py-1 rounded">
                        {g.accessKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText(g.accessKey, g.unitId)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                        aria-label="Copier"
                      >
                        {copiedId === g.unitId ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {lang === 'fr'
                  ? 'Pour des raisons de sécurité, les clés complètes disparaîtront à la fermeture de cette fenêtre (seule leur empreinte est conservée).'
                  : 'لأسباب أمنية، لن تظهر المفاتيح كاملة مرة أخرى بعد إغلاق هذه النافذة.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
