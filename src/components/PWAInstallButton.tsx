import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { LangCode } from '../types/condo';

interface PWAInstallButtonProps {
  lang: LangCode;
  compact?: boolean;
  fullWidth?: boolean;
}

export function PWAInstallButton({ lang, compact = false, fullWidth = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const label = compact
    ? lang === 'fr' ? 'Installer' : 'تثبيت'
    : lang === 'fr' ? 'Installer l’app' : 'تثبيت التطبيق';

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          isInstallable
            ? 'text-white bg-[#0F766E] hover:bg-[#0D625B]'
            : 'text-[#0F766E] bg-teal-50 border border-teal-200 hover:bg-teal-100'
        } ${fullWidth ? 'w-full py-2' : ''}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900">
                {lang === 'fr' ? 'Installer l’application' : 'تثبيت التطبيق'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer"
                className="p-1 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="text-sm text-slate-700 space-y-2 leading-relaxed">
                <p>
                  {lang === 'fr'
                    ? 'Sur iPhone / iPad (Safari) :'
                    : 'على iPhone / iPad (متصفح Safari):'}
                </p>
                <ol className="list-decimal ps-5 space-y-1.5 text-slate-600">
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Appuyez sur le bouton <Share className="inline w-3.5 h-3.5 mx-0.5 text-[#0F766E]" />{' '}
                        <strong>Partager</strong> en bas de Safari.
                      </>
                    ) : (
                      <>
                        اضغط على زر <Share className="inline w-3.5 h-3.5 mx-0.5 text-[#0F766E]" />{' '}
                        <strong>مشاركة</strong> في أسفل Safari.
                      </>
                    )}
                  </li>
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Choisissez <strong>Sur l’écran d’accueil</strong>.
                      </>
                    ) : (
                      <>
                        اختر <strong>إضافة إلى الشاشة الرئيسية</strong>.
                      </>
                    )}
                  </li>
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Validez avec <strong>Ajouter</strong>.
                      </>
                    ) : (
                      <>
                        اضغط على <strong>إضافة</strong> للتأكيد.
                      </>
                    )}
                  </li>
                </ol>
              </div>
            ) : (
              <div className="text-sm text-slate-700 space-y-2 leading-relaxed">
                <p>
                  {lang === 'fr'
                    ? 'Dans votre navigateur (Chrome, Edge, Brave) :'
                    : 'في المتصفح (Chrome أو Edge):'}
                </p>
                <ol className="list-decimal ps-5 space-y-1.5 text-slate-600">
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Ouvrez le menu du navigateur (<strong>⋮</strong>) ou l’icône d’installation dans la barre d’adresse.
                      </>
                    ) : (
                      <>
                        افتح قائمة المتصفح (<strong>⋮</strong>) أو أيقونة التثبيت في شريط العنوان.
                      </>
                    )}
                  </li>
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Sélectionnez <strong>Installer l’application</strong> ou <strong>Ajouter à l’écran d’accueil</strong>.
                      </>
                    ) : (
                      <>
                        اختر <strong>تثبيت التطبيق</strong> أو <strong>إضافة إلى الشاشة الرئيسية</strong>.
                      </>
                    )}
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
            >
              {lang === 'fr' ? 'Compris' : 'حسناً'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
