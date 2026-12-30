import { useState } from 'react';
import { DICTIONARY, formatMoney } from '../i18n/translations';
import {
  CURRENCIES,
  type AuditLog,
  type CondoSettings,
  type CurrencyCode,
  type LangCode,
} from '../types/condo';

interface AuditSettingsViewProps {
  settings: CondoSettings | null;
  auditLogs: AuditLog[];
  lang: LangCode;
  onSaveSettings: (patch: Partial<CondoSettings>) => Promise<void>;
}

export function AuditSettingsView({
  settings,
  auditLogs,
  lang,
  onSaveSettings,
}: AuditSettingsViewProps) {
  const t = DICTIONARY[lang];
  const currency = settings?.currency || 'DA';

  const [name, setName] = useState(settings?.name || 'Résidence Les Oliviers');
  const [address, setAddress] = useState(settings?.address || '');
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(settings?.currency || 'DA');
  const [syndicName, setSyndicName] = useState(settings?.syndicName || '');
  const [bankName, setBankName] = useState(settings?.bankName || '');
  const [iban, setIban] = useState(settings?.iban || '');
  const [defaultAmount, setDefaultAmount] = useState(String(settings?.defaultAmount || 5000));
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t.navAudit}</h1>
        <p className="text-xs text-slate-500 mt-1">{t.auditSubtitle}</p>
      </div>

      {/* Settings form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4">{t.settingsTitle}</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            setSavedMsg(false);
            try {
              await onSaveSettings({
                name,
                address,
                currency: selectedCurrency,
                syndicName,
                bankName,
                iban,
                defaultAmount: Number(defaultAmount) || 0,
              });
              setSavedMsg(true);
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              {t.condoName}
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.condoAddress}
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.currency}
              <select
                value={selectedCurrency}
                onChange={(e) => setSelectedCurrency(e.target.value as CurrencyCode)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.syndicName}
              <input
                value={syndicName}
                onChange={(e) => setSyndicName(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.bankName}
              <input
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.ibanLabel}
              <input
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-teal-600"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.defaultAmount}
              <input
                type="number"
                min={0}
                value={defaultAmount}
                onChange={(e) => setDefaultAmount(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-teal-600"
              />
            </label>
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            {savedMsg && (
              <span className="text-xs font-medium text-emerald-700">
                {lang === 'fr' ? 'Paramètres enregistrés.' : 'تم حفظ الإعدادات.'}
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? '...' : t.saveSettings}
            </button>
          </div>
        </form>
      </section>

      {/* Immutable Audit Log */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">{t.auditTitle}</h2>
        </div>
        <div className="overflow-x-auto clean-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Horodatage' : 'الوقت'}</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Action' : 'الإجراء'}</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Détail' : 'التفاصيل'}</th>
                <th className="py-3 px-4 text-start">{lang === 'fr' ? 'Acteur' : 'المسؤول'}</th>
                <th className="py-3 px-4 text-end">{lang === 'fr' ? 'Montant' : 'المبلغ'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.logId} className="hover:bg-slate-50">
                  <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                    {log.createdAt
                      ? new Date(log.createdAt.seconds * 1000).toLocaleString('fr-FR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '—'}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                    {log.entityType} · {log.action}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-900">{log.summary}</td>
                  <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                    {log.actorEmail}
                  </td>
                  <td className="py-3 px-4 text-end text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {log.amount > 0 ? formatMoney(log.amount, currency, lang) : '—'}
                  </td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                    {t.noData}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
