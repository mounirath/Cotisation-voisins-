import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, RotateCcw, Upload } from 'lucide-react';
import { api, getBackendMode } from '../services/apiClient';
import type { LangCode } from '../types/condo';
import { safeRenderUrl } from '../types/portal';

const DEFAULT_HERO_IMAGE = '/assets/aistudio/image_d1caa98a-00ae-4c79-864a-8a75f984e09c_ad459900.jpg';

interface HeroPhotoCardProps {
  currentUrl: string;
  lang: LangCode;
  onSaved: (nextUrl: string) => void;
}

export function HeroPhotoCard({ currentUrl, lang, onSaved }: HeroPhotoCardProps) {
  const [urlInput, setUrlInput] = useState(currentUrl || '');
  const [previewSrc, setPreviewSrc] = useState(currentUrl || DEFAULT_HERO_IMAGE);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const isFirebase = getBackendMode() === 'firebase';

  useEffect(() => {
    setUrlInput(currentUrl || '');
    setPreviewSrc(currentUrl || DEFAULT_HERO_IMAGE);
    setPreviewFailed(false);
  }, [currentUrl]);

  const handleSaveUrl = async (targetUrl: string) => {
    const trimmed = targetUrl.trim();
    if (trimmed && !safeRenderUrl(trimmed)) {
      setError(
        lang === 'fr'
          ? 'Veuillez saisir une URL d’image valide commençant par https://'
          : 'يرجى إدخال رابط صورة صحيح يبدأ بـ https://'
      );
      return;
    }
    if (trimmed && isFirebase && !trimmed.startsWith('https://')) {
      setError(
        lang === 'fr'
          ? 'Sur Vercel/Firebase, l’adresse de la photo doit commencer par https://'
          : 'على Vercel/Firebase يجب أن يبدأ رابط الصورة بـ https://'
      );
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const updated = await api.updateSettings({ heroImageUrl: trimmed });
      const saved = updated.heroImageUrl || '';
      setUrlInput(saved);
      setPreviewSrc(saved || DEFAULT_HERO_IMAGE);
      setPreviewFailed(false);
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadImage(file);
      await handleSaveUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’envoi de la photo.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-[#0F766E]" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {lang === 'fr' ? 'Photo de la page d’accueil' : 'صورة الصفحة الرئيسية'}
            </h2>
            <p className="text-xs text-slate-500">
              {lang === 'fr'
                ? 'Cette photo apparaît sur l’écran de connexion pour tous les voisins et l’administration.'
                : 'تظهر هذه الصورة في صفحة الدخول لجميع الجيران والإدارة.'}
            </p>
          </div>
        </div>
        {currentUrl && (
          <button
            type="button"
            disabled={busy || uploading}
            onClick={() => void handleSaveUrl('')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {lang === 'fr' ? 'Photo par défaut' : 'الصورة الافتراضية'}
          </button>
        )}
      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <div className="grid md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-5 aspect-[16/10] rounded-xl overflow-hidden bg-slate-100 border border-slate-200 relative">
          {!previewFailed ? (
            <img
              src={previewSrc}
              alt="Aperçu page d'accueil"
              referrerPolicy="no-referrer"
              onError={() => {
                if (previewSrc !== DEFAULT_HERO_IMAGE) {
                  setPreviewSrc(DEFAULT_HERO_IMAGE);
                } else {
                  setPreviewFailed(true);
                }
              }}
              className="w-full h-full object-cover object-[center_20%]"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-800 via-teal-900 to-slate-900 flex items-center justify-center text-white/80 text-xs">
              {lang === 'fr' ? 'Aperçu indisponible' : 'المعاينة غير متوفرة'}
            </div>
          )}
        </div>

        <div className="md:col-span-7 space-y-3">
          {!isFirebase && (
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => void handleUploadFile(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={busy || uploading}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading
                  ? lang === 'fr'
                    ? 'Envoi de la photo...'
                    : 'جارٍ الرفع...'
                  : lang === 'fr'
                  ? 'Importer une photo depuis mon appareil'
                  : 'رفع صورة من الجهاز'}
              </button>
              <p className="text-[11px] text-slate-500 mt-1">
                {lang === 'fr'
                  ? 'JPG, PNG, WebP ou GIF — 5 Mo maximum.'
                  : 'JPG أو PNG أو WebP أو GIF — بحد أقصى 5 ميغابايت.'}
              </p>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveUrl(urlInput);
            }}
            className="space-y-2"
          >
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr'
                ? 'Ou saisir le lien d’une photo (https://...)'
                : 'أو إدخال رابط صورة (https://...)'}
              <input
                value={urlInput}
                onChange={(e) => {
                  const next = e.target.value;
                  setUrlInput(next);
                  const safe = safeRenderUrl(next);
                  setPreviewSrc(safe || DEFAULT_HERO_IMAGE);
                  setPreviewFailed(false);
                }}
                dir="ltr"
                placeholder="https://images.exemple.com/batiment54.jpg"
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </label>
            <button
              type="submit"
              disabled={busy || uploading}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {busy
                ? '...'
                : lang === 'fr'
                ? 'Enregistrer la photo'
                : 'حفظ الصورة'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
