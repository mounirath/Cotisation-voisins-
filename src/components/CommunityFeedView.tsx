import { useMemo, useState } from 'react';
import {
  ExternalLink,
  Image as ImageIcon,
  Megaphone,
  MessageCircle,
  Pencil,
  Pin,
  Plus,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { formatDate, formatMoney } from '../i18n/translations';
import { api, getBackendMode } from '../services/apiClient';
import type { CurrencyCode, LangCode } from '../types/condo';
import {
  ANNOUNCEMENT_LABELS,
  safeRenderUrl,
  type AnnouncementCategory,
  type OnlineUser,
  type PortalAnnouncement,
  type PortalCampaign,
  type PortalChatMessage,
  type PortalSummary,
  type PortalUnit,
  type PortalUnitStatus,
  type PortalUser,
} from '../types/portal';
import { UnitStatusIndicator } from './StatusLabel';
import { TranslatedText } from './TranslatedText';

interface CommunityFeedViewProps {
  currentUser: PortalUser;
  lang: LangCode;
  currency: CurrencyCode;
  condoName: string;
  announcements: PortalAnnouncement[];
  chatMessages: PortalChatMessage[];
  onlineUsers: OnlineUser[];
  activeCampaign?: PortalCampaign;
  summary: PortalSummary;
  myUnit: PortalUnit | null;
  myStatus?: PortalUnitStatus;
  myBalance: number;
  pendingPaymentsCount: number;
  onCreatePost: (payload: Partial<PortalAnnouncement>) => Promise<void>;
  onUpdatePost: (id: string, payload: Partial<PortalAnnouncement>) => Promise<void>;
  onTogglePinPost: (ann: PortalAnnouncement) => Promise<void>;
  onDeletePost: (id: string) => Promise<void>;
  onOpenMessenger: (tab?: 'messages' | 'online') => void;
  onOpenDeclarePayment: () => void;
  onOpenCampaigns: () => void;
  onOpenPayments: () => void;
  onOpenWorks: () => void;
}

const CATEGORIES: AnnouncementCategory[] = [
  'travaux',
  'reunion',
  'securite',
  'entretien',
  'information',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function CommunityFeedView({
  currentUser,
  lang,
  currency,
  condoName,
  announcements,
  chatMessages,
  onlineUsers,
  activeCampaign,
  summary,
  myUnit,
  myStatus,
  myBalance,
  pendingPaymentsCount,
  onCreatePost,
  onUpdatePost,
  onTogglePinPost,
  onDeletePost,
  onOpenMessenger,
  onOpenDeclarePayment,
  onOpenCampaigns,
  onOpenPayments,
  onOpenWorks,
}: CommunityFeedViewProps) {
  const isAdmin = currentUser.role === 'admin';
  const isFirebase = getBackendMode() === 'firebase';

  const [categoryFilter, setCategoryFilter] = useState<'all' | AnnouncementCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<PortalAnnouncement | null>(null);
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
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const filteredPosts = useMemo(() => {
    const base =
      categoryFilter === 'all'
        ? announcements
        : announcements.filter((a) => a.category === categoryFilter);
    return [...base].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [announcements, categoryFilter]);

  const onlineNeighbors = useMemo(
    () =>
      [...onlineUsers].sort((a, b) => {
        if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
        return (a.lotNumber ?? 999) - (b.lotNumber ?? 999);
      }),
    [onlineUsers]
  );

  const onlineNeighborsCount = useMemo(
    () => onlineUsers.filter((u) => u.role === 'tenant').length,
    [onlineUsers]
  );

  const latestChat = useMemo(
    () => [...chatMessages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-3),
    [chatMessages]
  );

  const paidPercent = Math.min(100, Math.round((summary.paidCount / 40) * 100));

  const closeModal = () => {
    setModalOpen(false);
    setEditingPost(null);
    setError(null);
  };

  const openCreateModal = () => {
    setEditingPost(null);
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
    setEditingPost(ann);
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
      await onDeletePost(id);
      setConfirmDeleteId(null);
    } catch (err) {
      setListError(
        err instanceof Error
          ? err.message
          : lang === 'fr'
          ? 'Impossible de supprimer cette publication.'
          : 'تعذر حذف هذا المنشور.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePin = async (ann: PortalAnnouncement) => {
    setBusyId(ann.announcementId);
    setListError(null);
    try {
      await onTogglePinPost(ann);
    } catch (err) {
      setListError(
        err instanceof Error
          ? err.message
          : lang === 'fr'
          ? 'Impossible de modifier cette publication.'
          : 'تعذر تحديث هذا المنشور.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 mb-1">
            {lang === 'fr'
              ? `${condoName} · Fil d’actualités des voisins et suivi des cotisations`
              : `${condoName} · آخر مستجدات الجيران ومتابعة المساهمات`}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {lang === 'fr' ? 'Fil & Vie du bâtiment' : 'آخر المستجدات والمساهمات'}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onOpenMessenger('messages')}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-4 h-4" />
          <span>
            {lang === 'fr'
              ? `Discuter (${onlineNeighborsCount} en ligne)`
              : `المحادثة (${onlineNeighborsCount} متصل)`}
          </span>
        </button>
      </div>

      {/* 2-Column Facebook-style Layout: Feed + Cotisations/Online Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Main Social Feed Column */}
        <div className="xl:col-span-8 space-y-4">
          {/* Quick Composer Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-teal-50 border border-teal-200 text-[#0F766E] flex items-center justify-center text-xs font-bold shrink-0">
                {getInitials(currentUser.name)}
              </div>
              {isAdmin ? (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="flex-1 text-start px-4 py-2.5 text-sm text-slate-500 bg-slate-100 hover:bg-slate-200/80 rounded-full cursor-pointer transition-colors truncate"
                >
                  {lang === 'fr'
                    ? 'Publier une info, un avis de travaux ou une réunion...'
                    : 'انشر خبراً أو إعلان أشغال أو موعد اجتماع لجميع الجيران...'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenMessenger('messages')}
                  className="flex-1 text-start px-4 py-2.5 text-sm text-slate-500 bg-slate-100 hover:bg-slate-200/80 rounded-full cursor-pointer transition-colors truncate"
                >
                  {lang === 'fr'
                    ? 'Écrire aux voisins dans la discussion instantanée...'
                    : 'اكتب رسالة لجميع الجيران في المحادثة الفورية...'}
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              {isAdmin ? (
                <>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-teal-50 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{lang === 'fr' ? 'Nouvelle publication' : 'منشور جديد'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMessenger('messages')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 text-[#0F766E]" />
                    <span>{lang === 'fr' ? 'Salon des voisins' : 'محادثة الجيران'}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenMessenger('messages')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-teal-50 rounded-lg cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{lang === 'fr' ? 'Ouvrir la discussion' : 'فتح المحادثة'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMessenger('online')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer tabular-nums"
                  >
                    <Users className="w-4 h-4 text-emerald-700" />
                    <span>
                      {lang === 'fr'
                        ? `${onlineNeighborsCount} voisin${onlineNeighborsCount > 1 ? 's' : ''} en ligne`
                        : `${onlineNeighborsCount} جار متصل`}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Interactive Category Filter Bar */}
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl overflow-x-auto clean-scroll">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {lang === 'fr' ? 'Tout' : 'الكل'}
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {ANNOUNCEMENT_LABELS[lang][cat]}
              </button>
            ))}
          </div>

          {listError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {listError}
            </div>
          )}

          {/* Facebook-Style Publication Cards */}
          <div className="space-y-4">
            {filteredPosts.map((ann) => {
              const safeImg = safeRenderUrl(ann.imageUrl);
              const safeLink = safeRenderUrl(ann.linkUrl);
              const isBusy = busyId === ann.announcementId;
              const isConfirming = confirmDeleteId === ann.announcementId;

              return (
                <article
                  key={ann.announcementId}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  {/* Post Header */}
                  <div className="p-4 sm:p-5 pb-3 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src="/assets/aistudio/1798732418279_74a01c28.png"
                        alt=""
                        className="w-10 h-10 rounded-full object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {ann.authorName}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          {ann.pinned && (
                            <>
                              <span className="inline-flex items-center gap-1 font-semibold text-[#0F766E]">
                                <Pin className="w-3 h-3" />
                                {lang === 'fr' ? 'Épinglée' : 'مثبت'}
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>{ANNOUNCEMENT_LABELS[lang][ann.category]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatDate(ann.createdAt.slice(0, 10), lang)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTogglePin(ann)}
                          title={
                            ann.pinned
                              ? lang === 'fr'
                                ? 'Désépingler'
                                : 'إلغاء التثبيت'
                              : lang === 'fr'
                              ? 'Épingler'
                              : 'تثبيت'
                          }
                          aria-label={
                            ann.pinned
                              ? lang === 'fr'
                                ? 'Désépingler'
                                : 'إلغاء التثبيت'
                              : lang === 'fr'
                              ? 'Épingler'
                              : 'تثبيت'
                          }
                          className={`p-1.5 rounded-lg cursor-pointer disabled:opacity-50 ${
                            ann.pinned
                              ? 'text-[#0F766E] bg-teal-50'
                              : 'text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          <Pin className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(ann)}
                          title={lang === 'fr' ? 'Modifier' : 'تعديل'}
                          aria-label={lang === 'fr' ? 'Modifier' : 'تعديل'}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(ann.announcementId)}
                              className="text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                            >
                              {lang === 'fr' ? 'Oui' : 'نعم'}
                            </button>
                            <span className="text-red-300">/</span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-[11px] font-medium text-slate-600 hover:underline cursor-pointer"
                            >
                              {lang === 'fr' ? 'Non' : 'لا'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(ann.announcementId)}
                            title={lang === 'fr' ? 'Supprimer' : 'حذف'}
                            aria-label={lang === 'fr' ? 'Supprimer' : 'حذف'}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Post Content */}
                  <div className="px-4 sm:px-5 pb-4 space-y-2">
                    <h2 className="text-base font-bold text-slate-900 leading-snug">
                      <TranslatedText text={ann.title} lang={lang} />
                    </h2>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      <TranslatedText text={ann.content} lang={lang} showOriginalToggle />
                    </p>
                    {safeLink && (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline break-all"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span>{safeLink}</span>
                      </a>
                    )}
                  </div>

                  {/* Post Image (full-width Facebook-style frame) */}
                  {safeImg && (
                    <button
                      type="button"
                      onClick={() => setLightboxImage(safeImg)}
                      className="block w-full bg-slate-100 border-y border-slate-100 cursor-pointer overflow-hidden"
                    >
                      <img
                        src={safeImg}
                        alt={ann.title}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-[420px] object-cover"
                      />
                    </button>
                  )}

                  {/* Post Footer Action */}
                  <div className="px-4 py-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenMessenger('messages')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4 text-[#0F766E]" />
                      <span>
                        {lang === 'fr' ? 'En discuter avec les voisins' : 'مناقشة مع الجيران'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMessenger('online')}
                      className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer tabular-nums"
                    >
                      {lang === 'fr'
                        ? `${onlineNeighborsCount} en ligne`
                        : `${onlineNeighborsCount} متصل`}
                    </button>
                  </div>
                </article>
              );
            })}

            {filteredPosts.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3 text-sm text-slate-500">
                <Megaphone className="w-6 h-6 mx-auto text-slate-400" />
                <p>
                  {lang === 'fr'
                    ? 'Aucune publication dans cette catégorie pour le moment.'
                    : 'لا توجد منشورات في هذه الفئة حالياً.'}
                </p>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{lang === 'fr' ? 'Publier un avis' : 'نشر إعلان'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Sidebar: Cotisations + Online Neighbors + Live Chat Preview */}
        <aside className="xl:col-span-4 space-y-4 xl:sticky xl:top-6">
          {/* Cotisations Summary Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-slate-500">
                  {lang === 'fr' ? 'Cotisations en cours' : 'المساهمات الجارية'}
                </p>
                <h2 className="text-base font-bold text-slate-900 truncate">
                  {activeCampaign ? (
                    <TranslatedText text={activeCampaign.title} lang={lang} />
                  ) : lang === 'fr' ? (
                    'Aucun appel actif'
                  ) : (
                    'لا يوجد طلب نشط'
                  )}
                </h2>
              </div>
              <Wallet className="w-5 h-5 text-[#0F766E] shrink-0" />
            </div>

            {isAdmin ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                    <p className="text-slate-500 mb-0.5">{lang === 'fr' ? 'Encaissé' : 'المحصّل'}</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatMoney(summary.totalCollected, currency, lang)}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                    <p className="text-slate-500 mb-0.5">{lang === 'fr' ? 'Solde net' : 'الرصيد الصافي'}</p>
                    <p className="text-sm font-bold text-[#0F766E] tabular-nums">
                      {formatMoney(summary.netBalance, currency, lang)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">
                      {lang === 'fr' ? 'Voisins à jour' : 'الشقق المسددة'}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {summary.paidCount} / 40 ({paidPercent}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
                      style={{ width: `${paidPercent}%` }}
                    />
                  </div>
                </div>

                {activeCampaign && (
                  <p className="text-xs text-slate-500 tabular-nums">
                    {lang === 'fr'
                      ? `Part / lot : ${formatMoney(activeCampaign.amountPerUnit, currency, lang)} · Échéance : ${formatDate(activeCampaign.dueDate, lang)}`
                      : `مبلغ الشقة: ${formatMoney(activeCampaign.amountPerUnit, currency, lang)} · الأجل: ${formatDate(activeCampaign.dueDate, lang)}`}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onOpenPayments}
                    className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'fr'
                      ? `Paiements${pendingPaymentsCount > 0 ? ` (${pendingPaymentsCount})` : ''}`
                      : `المدفوعات${pendingPaymentsCount > 0 ? ` (${pendingPaymentsCount})` : ''}`}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCampaigns}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'fr' ? 'Appels de fonds' : 'طلبات المساهمة'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">
                    {myUnit
                      ? lang === 'fr'
                        ? `Votre lot #${myUnit.lotNumber}`
                        : `شقتك #${myUnit.lotNumber}`
                      : lang === 'fr'
                      ? 'Votre situation'
                      : 'وضعيتك'}
                  </span>
                  {myStatus && <UnitStatusIndicator status={myStatus.status} lang={lang} />}
                </div>

                <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600">
                    {lang === 'fr' ? 'Reste à payer' : 'المبلغ المتبقي'}
                  </span>
                  <span
                    className={`text-base font-bold tabular-nums ${
                      myBalance > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(myBalance, currency, lang)}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">
                      {lang === 'fr' ? 'Progression bâtiment' : 'تقدم العمارة'}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {summary.paidCount} / 40 ({paidPercent}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
                      style={{ width: `${paidPercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {activeCampaign && (
                    <button
                      type="button"
                      onClick={onOpenDeclarePayment}
                      className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      {lang === 'fr' ? 'Déclarer un paiement' : 'تسجيل دفع'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenWorks}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'fr' ? 'Dépenses' : 'المصاريف'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Online Neighbors Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    onlineNeighborsCount > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                  aria-hidden="true"
                />
                <h2 className="text-sm font-bold text-slate-900">
                  {lang === 'fr' ? 'Voisins en ligne' : 'الجيران المتصلون'}
                </h2>
              </div>
              <span className="text-xs font-semibold text-slate-600 tabular-nums">
                {onlineNeighbors.length}
              </span>
            </div>

            {onlineNeighbors.length === 0 ? (
              <p className="text-xs text-slate-500">
                {lang === 'fr'
                  ? 'Aucun voisin connecté pour le moment.'
                  : 'لا يوجد جيران متصلون حالياً.'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto clean-scroll">
                {onlineNeighbors.slice(0, 12).map((u) => (
                  <li key={u.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative w-8 h-8 rounded-full bg-teal-50 border border-teal-200 text-[#0F766E] flex items-center justify-center text-[11px] font-semibold shrink-0">
                        {getInitials(u.name)}
                        <span
                          className="absolute bottom-0 end-0 w-2 h-2 rounded-full bg-emerald-500 border border-white"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{u.name}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums truncate">
                          {u.role === 'admin'
                            ? lang === 'fr'
                              ? 'Administration'
                              : 'الإدارة'
                            : lang === 'fr'
                            ? `Lot #${u.lotNumber ?? '-'}`
                            : `الشقة #${u.lotNumber ?? '-'}`}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={() => onOpenMessenger('online')}
              className="w-full px-3 py-2 text-xs font-semibold text-[#0F766E] bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer"
            >
              {lang === 'fr' ? 'Ouvrir la bulle de discussion' : 'فتح فقاعة المحادثة'}
            </button>
          </section>

          {/* Latest Instant Chat Messages Preview */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                {lang === 'fr' ? 'Discussion instantanée' : 'المحادثة الفورية'}
              </h2>
              <button
                type="button"
                onClick={() => onOpenMessenger('messages')}
                className="text-xs font-semibold text-[#0F766E] hover:underline cursor-pointer"
              >
                {lang === 'fr' ? 'Tout voir' : 'عرض الكل'}
              </button>
            </div>

            {latestChat.length === 0 ? (
              <p className="text-xs text-slate-500">
                {lang === 'fr' ? 'Aucun message récent.' : 'لا توجد رسائل حديثة.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {latestChat.map((m) => (
                  <button
                    key={m.messageId}
                    type="button"
                    onClick={() => onOpenMessenger('messages')}
                    className="w-full text-start p-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer space-y-0.5"
                  >
                    <p className="text-[11px] font-semibold text-slate-900 truncate">
                      {m.senderName}
                      {m.lotNumber ? ` · Lot #${m.lotNumber}` : ''}
                    </p>
                    <p className="text-xs text-slate-600 line-clamp-2">
                      {m.text ? (
                        <TranslatedText text={m.text} lang={lang} />
                      ) : m.attachment?.type === 'image' ? (
                        lang === 'fr' ? 'Photo partagée' : 'صورة مرفقة'
                      ) : (
                        m.attachment?.label || ''
                      )}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Create / Edit Post Modal (Admin) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-4">
              {editingPost
                ? lang === 'fr'
                  ? 'Modifier la publication'
                  : 'تعديل المنشور'
                : lang === 'fr'
                ? 'Nouvelle publication pour les voisins'
                : 'منشور جديد للجيران'}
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
                      : 'يرجى إدخال عنوان ونص المنشور.'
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
                  if (editingPost) {
                    await onUpdatePost(editingPost.announcementId, payload);
                  } else {
                    await onCreatePost(payload);
                  }
                  closeModal();
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : lang === 'fr'
                      ? 'Impossible d’enregistrer cette publication.'
                      : 'تعذر حفظ هذا المنشور.'
                  );
                } finally {
                  setSaving(false);
                }
              }}
              className="space-y-4"
            >
              <label className="block text-xs font-medium text-slate-700">
                {lang === 'fr' ? 'Titre *' : 'العنوان *'}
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
                {lang === 'fr' ? 'Contenu *' : 'النص *'}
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
                  {lang === 'fr'
                    ? 'Photo (lien https:// optionnel)'
                    : 'صورة (رابط https:// اختياري)'}
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://..."
                    dir="ltr"
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </label>
                {!isFirebase && (
                  <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
                    <ImageIcon className="w-4 h-4" />
                    <span>
                      {uploading
                        ? '...'
                        : lang === 'fr'
                        ? 'Ou importer une photo'
                        : 'أو رفع صورة'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => void handleImagePick(e.target.files?.[0])}
                    />
                  </label>
                )}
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
                    : editingPost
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

      {/* Photo Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label={lang === 'fr' ? 'Fermer' : 'إغلاق'}
            className="absolute top-4 end-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt=""
            referrerPolicy="no-referrer"
            className="max-h-[85vh] max-w-[92vw] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
