import { useState } from 'react';
import { Check, Copy, Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { LangCode } from '../types/condo';

interface PWAInstallButtonProps {
  lang: LangCode;
  compact?: boolean;
  fullWidth?: boolean;
}

export function PWAInstallButton({
  lang,
  compact = false,
  fullWidth = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const label = compact
    ? lang === 'fr'
      ? 'Installer'
      : 'تثبيت'
    : lang === 'fr'
    ? 'Installer l’app'
    : 'تثبيت التطبيق';

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        // User dismissed or event became stale — keep silent unless unavailable.
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title={
          isInstallable
            ? lang === 'fr'
              ? 'Installer directement depuis le navigateur'
              : 'التثبيت المباشر من المتصفح'
            : lang === 'fr'
            ? 'Installer l’application sur cet appareil'
            : 'تثبيت التطبيق على هذا الجهاز'
        }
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
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/aistudio/1798732418279_74a01c28.png"
                  alt="Résidence Bâtiment 54"
                  className="w-9 h-9 object-contain shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    {lang === 'fr' ? 'Installer l’application' : 'تثبيت التطبيق'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {lang === 'fr' ? 'Résidence Bâtiment 54' : 'عمارة 54'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={lang === 'fr' ? 'Fermer' : 'إغلاق'}
                className="p-1 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-2 leading-relaxed">
                <p>
                  {lang === 'fr'
                    ? 'L’installation automatique est désactivée dans un aperçu intégré. Ouvrez le lien directement dans Chrome, Edge ou Safari pour afficher le bouton d’installation du navigateur.'
                    : 'التثبيت التلقائي غير متاح داخل نافذة المعاينة. افتح الرابط مباشرة في متصفح Chrome أو Edge أو Safari لإظهار زر التثبيت.'}
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{lang === 'fr' ? 'Lien copié' : 'تم نسخ الرابط'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{lang === 'fr' ? 'Copier le lien' : 'نسخ الرابط'}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {isIOS ? (
              <div className="text-sm text-slate-700 space-y-2 leading-relaxed">
                <p className="font-medium">
                  {lang === 'fr'
                    ? 'Sur iPhone / iPad (Safari) :'
                    : 'على iPhone / iPad (متصفح Safari):'}
                </p>
                <ol className="list-decimal ps-5 space-y-1.5 text-slate-600">
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Appuyez sur <Share className="inline w-3.5 h-3.5 mx-0.5 text-[#0F766E]" />{' '}
                        <strong>Partager</strong> en bas de Safari.
                      </>
                    ) : (
                      <>
                        اضغط على <Share className="inline w-3.5 h-3.5 mx-0.5 text-[#0F766E]" />{' '}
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
            ) : isAndroid ? (
              <div className="text-sm text-slate-700 space-y-2 leading-relaxed">
                <p className="font-medium">
                  {lang === 'fr'
                    ? 'Sur Android (Chrome, Edge, Samsung) :'
                    : 'على Android (Chrome أو Edge):'}
                </p>
                <ol className="list-decimal ps-5 space-y-1.5 text-slate-600">
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Appuyez sur le menu du navigateur (<strong>⋮</strong>) en haut à droite.
                      </>
                    ) : (
                      <>
                        اضغط على قائمة المتصفح (<strong>⋮</strong>) في الأعلى.
                      </>
                    )}
                  </li>
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Touchez <strong>Installer l’application</strong> ou{' '}
                        <strong>Ajouter à l’écran d’accueil</strong>.
                      </>
                    ) : (
                      <>
                        اختر <strong>تثبيت التطبيق</strong> أو{' '}
                        <strong>إضافة إلى الشاشة الرئيسية</strong>.
                      </>
                    )}
                  </li>
                </ol>
              </div>
            ) : (
              <div className="text-sm text-slate-700 space-y-2 leading-relaxed">
                <p className="font-medium">
                  {lang === 'fr'
                    ? 'Sur ordinateur (Chrome, Edge, Brave) :'
                    : 'على الحاسوب (Chrome أو Edge أو Brave):'}
                </p>
                <ol className="list-decimal ps-5 space-y-1.5 text-slate-600">
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Cliquez sur l’icône d’installation à droite de la barre d’adresse, ou ouvrez le menu (<strong>⋮</strong>).
                      </>
                    ) : (
                      <>
                        انقر على أيقونة التثبيت في شريط العنوان أو افتح قائمة المتصفح (<strong>⋮</strong>).
                      </>
                    )}
                  </li>
                  <li>
                    {lang === 'fr' ? (
                      <>
                        Sélectionnez <strong>Installer Résidence Bâtiment 54</strong>.
                      </>
                    ) : (
                      <>
                        اختر <strong>تثبيت التطبيق</strong>.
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
