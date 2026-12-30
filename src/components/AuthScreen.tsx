import { useState } from 'react';
import { Globe, ShieldCheck, Receipt, LayoutGrid, CheckCircle2 } from 'lucide-react';
import { DICTIONARY } from '../i18n/translations';
import type { LangCode } from '../types/condo';

const HERO_IMAGE = '/src/assets/images/residence_courtyard_hero_1798625466962.jpg';

interface AuthScreenProps {
  lang: LangCode;
  onToggleLang: () => void;
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function AuthScreen({ lang, onToggleLang, onSignIn, loading, error }: AuthScreenProps) {
  const t = DICTIONARY[lang];
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-slate-900 flex flex-col">
      {/* Clean 3-zone top bar */}
      <header className="h-16 bg-white border-b border-slate-200 px-6 lg:px-10 flex items-center justify-between gap-8">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          {t.brand}
        </span>

        <div className="hidden md:flex items-center gap-6 text-sm text-slate-600">
          <span className="whitespace-nowrap shrink-0">40 Lots</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="whitespace-nowrap shrink-0">
            {lang === 'fr' ? 'Caisse transparente' : 'صندوق شفاف'}
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="whitespace-nowrap shrink-0">
            {lang === 'fr' ? 'Reçus numériques' : 'وصولات رقمية'}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5" />
          {lang === 'fr' ? 'العربية' : 'Français'}
        </button>
      </header>

      {/* Main split showcase */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 lg:px-10 py-10 lg:py-16 grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        {/* Visual column */}
        <section className="lg:col-span-7 relative rounded-2xl overflow-hidden bg-slate-900 min-h-[340px] lg:min-h-[540px] border border-slate-200">
          {!imgFailed ? (
            <img
              src={HERO_IMAGE}
              alt={lang === 'fr' ? 'Cour intérieure de la résidence de 40 logements' : 'الفناء الداخلي للإقامة السكنية'}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-teal-900 to-slate-900" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-slate-950/10" />

          <div className="relative z-10 h-full flex flex-col justify-end p-8 lg:p-12 text-white">
            <p className="text-xs font-medium text-teal-200 mb-3 tracking-wide">
              {t.subtitle}
            </p>
            <h1 className="text-3xl lg:text-5xl font-bold leading-tight mb-4 max-w-2xl [text-wrap:balance]">
              {t.heroTitle}
            </h1>
            <p className="text-sm lg:text-base text-slate-200 leading-relaxed max-w-xl mb-8">
              {t.heroBody}
            </p>

            <div className="grid sm:grid-cols-3 gap-4 border-t border-white/20 pt-6">
              <div className="flex items-start gap-2.5">
                <LayoutGrid className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
                <span className="text-xs lg:text-sm text-white/95 leading-snug">{t.heroFeature1}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
                <span className="text-xs lg:text-sm text-white/95 leading-snug">{t.heroFeature2}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Receipt className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
                <span className="text-xs lg:text-sm text-white/95 leading-snug">{t.heroFeature3}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Sign-in column */}
        <section className="lg:col-span-5 flex flex-col justify-center">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 lg:p-10">
            <h2 className="text-2xl font-bold text-slate-900 mb-2 [text-wrap:balance]">
              {t.signInTitle}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed mb-8">
              {t.signInDesc}
            </p>

            {error && (
              <div className="mb-6 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={onSignIn}
              className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-3 transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1H12v2.9h5.35c-.23 1.5-1.74 4.4-5.35 4.4a6.4 6.4 0 0 1 0-12.8c1.82 0 3.04.78 3.74 1.44l2.55-2.46C16.65 3.06 14.53 2.1 12 2.1a9.9 9.9 0 1 0 0 19.8c5.72 0 9.5-4.02 9.5-9.68 0-.65-.07-1.14-.15-1.12Z"
                />
              </svg>
              <span>{loading ? t.signingIn : t.signInBtn}</span>
            </button>

            <div className="mt-8 pt-6 border-t border-slate-100 space-y-3 text-xs text-slate-600">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  {lang === 'fr'
                    ? 'Espace Syndic : gestion des appels de fonds, validation des dépôts, dépenses et exports.'
                    : 'فضاء المسير: إدارة طلبات المساهمة، تأكيد الدفعات، تسجيل المصاريف والتصدير.'}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  {lang === 'fr'
                    ? 'Espace Voisin : solde personnel, reçus PDF, déclaration de virement et dépenses publiques.'
                    : 'فضاء الجار: الرصيد الشخصي، وصولات PDF، التصريح بالدفع ومراجعة المصاريف.'}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  {lang === 'fr'
                    ? 'Confidentialité : les coordonnées des autres voisins ne sont jamais exposées.'
                    : 'الخصوصية: لا يتم عرض البيانات الشخصية لباقي الجيران أبداً.'}
                </span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
