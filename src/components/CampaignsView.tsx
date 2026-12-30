import { Plus } from 'lucide-react';
import { DICTIONARY, formatDate, formatMoney } from '../i18n/translations';
import type { Campaign, CondoSettings, LangCode, UnitStatus } from '../types/condo';

interface CampaignsViewProps {
  settings: CondoSettings | null;
  campaigns: Campaign[];
  unitStatuses: UnitStatus[];
  lang: LangCode;
  onCreate: () => void;
  onSetStatus: (campaignId: string, status: 'active' | 'closed' | 'draft') => Promise<void>;
}

export function CampaignsView({
  settings,
  campaigns,
  unitStatuses,
  lang,
  onCreate,
  onSetStatus,
}: CampaignsViewProps) {
  const t = DICTIONARY[lang];
  const currency = settings?.currency || 'DA';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1">
            {lang === 'fr'
              ? 'Gestion des campagnes de cotisation sur les 40 lots'
              : 'إدارة حملات المساهمة لجميع الشقق الأربعين'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t.navCampaigns}</h1>
        </div>
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t.createCampaign}
        </button>
      </div>

      {campaigns.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          {t.noData}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {campaigns.map((c) => {
            const rows = unitStatuses.filter((s) => s.campaignId === c.campaignId);
            const expected = c.amountPerUnit * 40;
            const collected = rows.reduce((sum, r) => sum + r.amountPaid, 0);
            const paidUnits = rows.filter((r) => r.status === 'paid').length;
            const pct = expected > 0 ? Math.min(100, Math.round((collected / expected) * 100)) : 0;

            return (
              <article
                key={c.campaignId}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs mb-2">
                    <span className={c.status === 'active' ? 'font-semibold text-emerald-700' : 'text-slate-500'}>
                      {c.status === 'active'
                        ? lang === 'fr' ? 'Active' : 'نشطة'
                        : c.status === 'closed'
                        ? lang === 'fr' ? 'Clôturée' : 'مغلقة'
                        : lang === 'fr' ? 'Brouillon' : 'مسودة'}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {lang === 'fr' ? 'Échéance' : 'الاستحقاق'} : {formatDate(c.dueDate, lang)}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-slate-900">{c.title}</h2>
                  {c.description && (
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{c.description}</p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-3 text-xs pt-3 border-t border-slate-100">
                    <div>
                      <p className="text-slate-500">{lang === 'fr' ? 'Par lot' : 'لكل شقة'}</p>
                      <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {formatMoney(c.amountPerUnit, currency, lang)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">{t.kpiCollected}</p>
                      <p className="font-semibold text-emerald-700 tabular-nums mt-0.5">
                        {formatMoney(collected, currency, lang)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">{t.kpiPaidUnits}</p>
                      <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {paidUnits} / 40
                      </p>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-500 mb-1 tabular-nums">
                      <span>{t.kpiRecoveryRate}</span>
                      <span className="font-semibold text-slate-900">{pct}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F766E] rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    {c.status !== 'active' && (
                      <button
                        type="button"
                        onClick={() => onSetStatus(c.campaignId, 'active')}
                        className="px-3 py-1.5 text-xs font-medium text-[#0F766E] bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer"
                      >
                        {lang === 'fr' ? 'Activer' : 'تفعيل'}
                      </button>
                    )}
                    {c.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => onSetStatus(c.campaignId, 'closed')}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        {lang === 'fr' ? 'Clôturer' : 'إغلاق'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
