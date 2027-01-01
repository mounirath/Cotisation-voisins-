import { useState } from 'react';
import {
  ExternalLink,
  Image as ImageIcon,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { formatDate } from '../i18n/translations';
import { api } from '../services/apiClient';
import type { LangCode } from '../types/condo';
import {
  ANNOUNCEMENT_LABELS,
  getPostExpiryInfo,
  safeRenderUrl,
  type AnnouncementCategory,
  type PortalAnnouncement,
} from '../types/portal';
import { TranslatedText } from './TranslatedText';

interface AnnouncementsViewProps {
  announcements: PortalAnnouncement[];
  lang: LangCode;
  canManage: boolean;
  onCreate: (payload: Partial<PortalAnnouncement>) => Promise<void>;
  onUpdate: (id: string, payload: Partial<PortalAnnouncement>) => Promise<void>;
  onTogglePin: (ann: PortalAnnouncement) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const CATEGORIES: AnnouncementCategory[] = [
  'travaux',
  'reunion',
  'securite',
  'entretien',
  'information',
];

export function AnnouncementsView({
  announcements,
  lang,
  canManage,
  onCreate,
  onUpdate,
  onTogglePin,
  onDelete,
}: AnnouncementsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<PortalAnnouncement | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('information');
  const [pinned, setPinned] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const sorted = [...announcements].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });

  const closeModal = () => {
    setModalOpen(false);
    setEditingAnnouncement(null);
    setError(null);
  };

  const openCreateModal = () => {
    setEditingAnnouncement(null);
    setTitle('');
    setContent('');
    setCategory('information');
    setPinned(false);
    setLinkUrl('');
    setImageUrl('');
    setError(null);
    setModalOpen(true);
  };

  const openEditModal = (ann: PortalAnnouncement) => {
    setEditingAnnouncement(ann);
    setTitle(ann.title);
    setContent(ann.content);
    setCategory(ann.category);
    setPinned(ann.pinned);
    setLinkUrl(ann.linkUrl || '');
    setImageUrl(ann.imageUrl || '');
    setError(null);
    setModalOpen(true);
  };

  const handleImagePick = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadImage(file);
      setImageUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur upload image');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setListError(null);
    try {
      await onDelete(id);
      setConfirmDeleteId(null);
    } catch (err) {
      setListError(
        err instanceof Error
          ? err.message
          : lang === 'fr'
          ? 'Impossible de supprimer cette annonce.'
          : 'تعذر حذف هذا الإعلان.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePin = async (ann: PortalAnnouncement) => {
    setBusyId(ann.announcementId);
    setListError(null);
    try {
      await onTogglePin(ann);
    } catch (err) {
      setListError(
        err instanceof Error
          ? err.message
          : lang === 'fr'
          ? 'Impossible de modifier cette annonce.'
          : 'تعذر تحديث هذا الإعلان.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1">
            {lang === 'fr'
              ? "Avis, réunions et informations importantes pour l'ensemble des habitants"
              : 'إعلانات واجتماعات ومعلومات هامة لصالح جميع السكان'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {lang === 'fr' ? 'Annonces du bâtiment' : 'إعلانات الإقامة'}
          </h1>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {lang === 'fr' ? 'Ajouter une annonce' : 'إضافة إعلان جديد'}
          </button>
        )}
      </div>

      {listError && (
        <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {listError}
        </div>
      )}

      <div className="space-y-4">
        {sorted.map((ann) => {
          const safeLink = safeRenderUrl(ann.linkUrl);
          const safeImg = safeRenderUrl(ann.imageUrl);
          const isBusy = busyId === ann.announcementId;
          const isConfirming = confirmDeleteId === ann.announcementId;
          return (
            <article
              key={ann.announcementId}
              className={`bg-white border rounded-xl p-6 ${
                ann.pinned ? 'border-teal-300 bg-teal-50/20' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {ann.pinned && (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0F766E]">
                      <Pin className="w-3.5 h-3.5" />
                      {lang === 'fr' ? 'Épinglée' : 'مثبت'}
                    </span>
                  )}
                  {ann.pinned && <span aria-hidden="true">·</span>}
                  <span className="font-medium text-slate-700">
                    {ANNOUNCEMENT_LABELS[lang][ann.category]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {formatDate(ann.createdAt.slice(0, 10), lang)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{ann.authorName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-slate-400">
                    {lang === 'fr'
                      ? `${getPostExpiryInfo(ann).daysLeft} j restant${getPostExpiryInfo(ann).daysLeft > 1 ? 's' : ''}`
                      : `متبقي ${getPostExpiryInfo(ann).daysLeft} ي`}
                  </span>
                </div>

                {canManage && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleTogglePin(ann)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50 ${
                        ann.pinned
                          ? 'text-[#0F766E] bg-teal-50 border border-teal-200'
                          : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" />
                      <span>
                        {ann.pinned
                          ? lang === 'fr' ? 'Désépingler' : 'إلغاء التثبيت'
                          : lang === 'fr' ? 'Épingler' : 'تثبيت'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(ann)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{lang === 'fr' ? 'Modifier' : 'تعديل'}</span>
                    </button>

                    {isConfirming ? (
                      <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                        <span className="text-[11px] font-medium text-red-800">
                          {lang === 'fr' ? 'Confirmer ?' : 'تأكيد الحذف؟'}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(ann.announcementId)}
                          className="px-2 py-0.5 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded cursor-pointer"
                        >
                          {isBusy ? '...' : lang === 'fr' ? 'Oui' : 'نعم'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded cursor-pointer"
                        >
                          {lang === 'fr' ? 'Non' : 'لا'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(ann.announcementId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'fr' ? 'Supprimer' : 'حذف'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <h2 className="text-lg font-semibold text-slate-900 mb-2">
                <TranslatedText text={ann.title} lang={lang} />
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                <TranslatedText text={ann.content} lang={lang} showOriginalToggle />
              </p>

              {safeImg && (
                <img
                  src={safeImg}
                  alt={ann.title}
                  referrerPolicy="no-referrer"
                  className="mt-4 rounded-lg max-h-80 object-cover border border-slate-200"
                />
              )}

              {safeLink && (
                <a
                  href={safeLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {safeLink}
                </a>
              )}
            </article>
          );
        })}

        {sorted.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500 space-y-3">
            <Megaphone className="w-6 h-6 mx-auto text-slate-400" />
            <p>
              {lang === 'fr'
                ? 'Aucune annonce publiée pour le moment.'
                : 'لا توجد إعلانات منشورة حالياً.'}
            </p>
            {canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {lang === 'fr' ? 'Ajouter la première annonce' : 'إضافة أول إعلان'}
              </button>
            )}
          </div>
        )}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-4">
              {editingAnnouncement
                ? lang === 'fr'
                  ? 'Modifier l’annonce'
                  : 'تعديل الإعلان'
                : lang === 'fr'
                ? 'Ajouter une annonce aux habitants'
                : 'إضافة إعلان للسكان'}
            </h3>
            {error && (
              <div className="mb-3 p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                const cleanTitle = title.trim();
                const cleanContent = content.trim();
                if (!cleanTitle || !cleanContent) {
                  setError(
                    lang === 'fr'
                      ? 'Veuillez renseigner un titre et un contenu.'
                      : 'يرجى إدخال عنوان ونص الإعلان.'
                  );
                  return;
                }
                const cleanImg = imageUrl.trim();
                if (cleanImg && !safeRenderUrl(cleanImg)) {
                  setError(
                    lang === 'fr'
                      ? 'Adresse image invalide (utilisez https://...).'
                      : 'رابط الصورة غير صحيح.'
                  );
                  return;
                }
                setSaving(true);
                try {
                  const payload: Partial<PortalAnnouncement> = {
                    title: cleanTitle,
                    content: cleanContent,
                    category,
                    pinned,
                    linkUrl: linkUrl.trim(),
                    imageUrl: cleanImg,
                  };
                  if (editingAnnouncement) {
                    await onUpdate(editingAnnouncement.announcementId, payload);
                  } else {
                    await onCreate(payload);
                  }
                  closeModal();
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : editingAnnouncement
                      ? lang === 'fr'
                        ? 'Impossible de modifier cette annonce.'
                        : 'تعذر تعديل هذا الإعلان.'
                      : lang === 'fr'
                      ? 'Impossible de publier cette annonce.'
                      : 'تعذر نشر هذا الإعلان.'
                  );
                } finally {
                  setSaving(false);
                }
              }}
              className="space-y-4"
            >
              <label className="block text-xs font-medium text-slate-700">
                {lang === 'fr' ? 'Titre de l’annonce *' : 'عنوان الإعلان *'}
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </label>

              <div className="flex items-center justify-between gap-4">
                <label className="block text-xs font-medium text-slate-700 flex-1">
                  {lang === 'fr' ? 'Catégorie' : 'الفئة'}
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {ANNOUNCEMENT_LABELS[lang][c]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  {lang === 'fr' ? 'Épingler en haut' : 'تثبيت في الأعلى'}
                </label>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                {lang === 'fr' ? 'Contenu *' : 'نص الإعلان *'}
                <textarea
                  required
                  rows={4}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                {lang === 'fr' ? 'Lien utile (optionnel)' : 'رابط مفيد (اختياري)'}
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://..."
                  dir="ltr"
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </label>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  {lang === 'fr' ? 'Photo (lien https:// optionnel)' : 'صورة (رابط https:// اختياري)'}
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://..."
                    dir="ltr"
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </label>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
                      <ImageIcon className="w-4 h-4" />
                      <span>
                        {uploading
                          ? '...'
                          : lang === 'fr' ? 'Ou importer une photo' : 'أو رفع صورة'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleImagePick(e.target.files?.[0])}
                      />
                    </label>
                    {imageUrl && (
                      <span className="text-xs text-emerald-700 font-medium">
                        {lang === 'fr' ? 'Photo prête' : 'تم إرفاق الصورة'}
                      </span>
                    )}
                  </div>
                {imageUrl && safeRenderUrl(imageUrl) && (
                  <div className="relative inline-block">
                    <img
                      src={safeRenderUrl(imageUrl)!}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-24 rounded-lg object-cover border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      aria-label={lang === 'fr' ? 'Retirer la photo' : 'إزالة الصورة'}
                      className="absolute -top-2 -end-2 p-1 rounded-full bg-slate-900 text-white hover:bg-red-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  {lang === 'fr' ? 'Annuler' : 'إلغاء'}
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving
                    ? '...'
                    : editingAnnouncement
                    ? lang === 'fr'
                      ? 'Enregistrer'
                      : 'حفظ التعديلات'
                    : lang === 'fr'
                    ? 'Publier'
                    : 'نشر'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

