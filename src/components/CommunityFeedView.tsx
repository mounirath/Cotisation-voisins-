import { useMemo, useRef, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Inbox,
  Link2,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Newspaper,
  Pencil,
  Pin,
  Plus,
  Search,
  Send,
  Share2,
  Smile,
  ThumbsUp,
  Trash2,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { formatDate, formatMoney } from '../i18n/translations';
import { api } from '../services/apiClient';
import { copyToClipboard } from '../utils/clipboard';
import type { CurrencyCode, LangCode } from '../types/condo';
import {
  ANNOUNCEMENT_LABELS,
  POST_TTL_DAYS,
  getPostExpiryInfo,
  safeRenderUrl,
  type AnnouncementCategory,
  type OnlineUser,
  type PortalAnnouncement,
  type PortalCampaign,
  type PortalChatMessage,
  type PortalComment,
  type PortalReaction,
  type PortalSummary,
  type PortalUnit,
  type PortalUnitStatus,
  type PortalUser,
  type ReactionType,
} from '../types/portal';
import { UnitStatusIndicator } from './StatusLabel';
import { TranslatedText } from './TranslatedText';

interface CommunityFeedViewProps {
  currentUser: PortalUser;
  lang: LangCode;
  currency: CurrencyCode;
  condoName: string;
  announcements: PortalAnnouncement[];
  reactions: PortalReaction[];
  comments: PortalComment[];
  chatMessages: PortalChatMessage[];
  onlineUsers: OnlineUser[];
  unreadInboxCount: number;
  activeCampaign?: PortalCampaign;
  summary: PortalSummary;
  myUnit: PortalUnit | null;
  myStatus?: PortalUnitStatus;
  myBalance: number;
  pendingPaymentsCount: number;
  onCreatePost: (payload: Partial<PortalAnnouncement>) => Promise<void>;
  onUpdatePost: (id: string, payload: Partial<PortalAnnouncement>) => Promise<void>;
  onTogglePinPost: (ann: PortalAnnouncement) => Promise<void>;
  onToggleHidePost: (ann: PortalAnnouncement) => Promise<void>;
  onDeletePost: (id: string) => Promise<void>;
  onReact: (announcementId: string, type: ReactionType | null) => Promise<void>;
  onAddComment: (announcementId: string, text: string) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
  onOpenMessenger: (tab?: 'messages' | 'online') => void;
  onOpenDeclarePayment: () => void;
  onOpenCampaigns: () => void;
  onOpenPayments: () => void;
  onOpenWorks: () => void;
  onOpenAnnouncements: () => void;
  onOpenInbox: () => void;
  onOpenFullChat: () => void;
  onNotify: (msg: string) => void;
}

const CATEGORIES: AnnouncementCategory[] = [
  'travaux',
  'reunion',
  'securite',
  'entretien',
  'information',
];

const REACTIONS: Array<{
  type: ReactionType;
  emoji: string;
  labelFr: string;
  labelAr: string;
  textClass: string;
}> = [
  { type: 'like', emoji: '👍', labelFr: "J'aime", labelAr: 'أعجبني', textClass: 'text-[#0F766E]' },
  { type: 'love', emoji: '❤️', labelFr: "J'adore", labelAr: 'أحببته', textClass: 'text-rose-600' },
  { type: 'care', emoji: '🤗', labelFr: 'Solidaire', labelAr: 'متضامن', textClass: 'text-amber-600' },
  { type: 'haha', emoji: '😄', labelFr: 'Haha', labelAr: 'أضحكني', textClass: 'text-amber-600' },
  { type: 'wow', emoji: '😮', labelFr: 'Waouh', labelAr: 'واو', textClass: 'text-amber-600' },
  { type: 'sad', emoji: '😢', labelFr: 'Triste', labelAr: 'أحزنني', textClass: 'text-blue-600' },
];

const COMMENT_EMOJIS = ['👍', '🙏', '❤️', '😊', '✅', '🤝', '👏', '⚠️', '🏠', '💡', '🔧', '📅'];

function getReactionMeta(type: ReactionType) {
  return REACTIONS.find((r) => r.type === type) || REACTIONS[0];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatRelativeTime(iso: string, lang: LangCode): string {
  try {
    const dt = new Date(iso).getTime();
    if (Number.isNaN(dt)) return '';
    const diffMin = Math.floor((Date.now() - dt) / 60_000);
    if (diffMin < 1) return lang === 'fr' ? 'À l’instant' : 'الآن';
    if (diffMin < 60) return lang === 'fr' ? `Il y a ${diffMin} min` : `منذ ${diffMin} د`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return lang === 'fr' ? `Il y a ${diffH} h` : `منذ ${diffH} س`;
    return formatDate(iso.slice(0, 10), lang);
  } catch {
    return formatDate(iso.slice(0, 10), lang);
  }
}

export function CommunityFeedView({
  currentUser,
  lang,
  currency,
  condoName,
  announcements,
  reactions,
  comments,
  chatMessages,
  onlineUsers,
  unreadInboxCount,
  activeCampaign,
  summary,
  myUnit,
  myStatus,
  myBalance,
  pendingPaymentsCount,
  onCreatePost,
  onUpdatePost,
  onTogglePinPost,
  onToggleHidePost,
  onDeletePost,
  onReact,
  onAddComment,
  onDeleteComment,
  onOpenMessenger,
  onOpenDeclarePayment,
  onOpenCampaigns,
  onOpenPayments,
  onOpenWorks,
  onOpenAnnouncements,
  onOpenInbox,
  onOpenFullChat,
  onNotify,
}: CommunityFeedViewProps) {
  const isAdmin = currentUser.role === 'admin';

  // Inline Facebook-style composer at the top of the feed (available to ALL neighbors + admin)
  const [composerTitle, setComposerTitle] = useState('');
  const [composerText, setComposerText] = useState('');
  const [composerCategory, setComposerCategory] = useState<AnnouncementCategory>('information');
  const [composerPinned, setComposerPinned] = useState(false);
  const [composerLink, setComposerLink] = useState('');
  const [composerShowLink, setComposerShowLink] = useState(false);
  const [composerImage, setComposerImage] = useState('');
  const [composerUploading, setComposerUploading] = useState(false);
  const [composerSaving, setComposerSaving] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [composerExpanded, setComposerExpanded] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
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

  // Facebook-style reaction picker, comments & emoji state per post
  const [openPickerPostId, setOpenPickerPostId] = useState<string | null>(null);
  const [reactionsListPostId, setReactionsListPostId] = useState<string | null>(null);
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentBusyId, setCommentBusyId] = useState<string | null>(null);
  const [emojiPostId, setEmojiPostId] = useState<string | null>(null);
  const commentRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const reactionsByPost = useMemo(() => {
    const map = new Map<string, PortalReaction[]>();
    for (const r of reactions) {
      const list = map.get(r.announcementId);
      if (list) list.push(r);
      else map.set(r.announcementId, [r]);
    }
    return map;
  }, [reactions]);

  const commentsByPost = useMemo(() => {
    const map = new Map<string, PortalComment[]>();
    for (const c of comments) {
      const list = map.get(c.announcementId);
      if (list) list.push(c);
      else map.set(c.announcementId, [c]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    return map;
  }, [comments]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = announcements.filter((a) => {
      if (getPostExpiryInfo(a).expired) return false;
      if (!isAdmin && a.hidden) return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.content.toLowerCase().includes(q) ||
        a.authorName.toLowerCase().includes(q)
      );
    });
    return [...base].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [announcements, categoryFilter, searchQuery, isAdmin]);

  const pinnedPosts = useMemo(
    () => announcements.filter((a) => a.pinned).slice(0, 3),
    [announcements]
  );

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

  const openCreateModal = (initialCategory: AnnouncementCategory = 'information') => {
    setEditingPost(null);
    setTitle('');
    setContent('');
    setCategory(initialCategory);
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

  const handleComposerImagePick = async (file: File | undefined) => {
    if (!file) return;
    setComposerUploading(true);
    setComposerError(null);
    setComposerExpanded(true);
    try {
      const res = await api.uploadImage(file);
      setComposerImage(res.url);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Erreur upload image');
    } finally {
      setComposerUploading(false);
    }
  };

  const handleComposerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposerError(null);
    const cleanText = composerText.trim();
    const cleanTitle = composerTitle.trim();
    const cleanImg = composerImage.trim();
    const cleanLink = composerLink.trim();
    if (!cleanText && !cleanImg) {
      setComposerError(
        lang === 'fr'
          ? 'Écrivez un message ou ajoutez une photo.'
          : 'اكتب نصاً أو أرفق صورة.'
      );
      return;
    }
    if (cleanLink && !safeRenderUrl(cleanLink)) {
      setComposerError(
        lang === 'fr'
          ? 'Lien invalide (utilisez https://...).'
          : 'الرابط غير صحيح (يجب أن يبدأ بـ https://).'
      );
      return;
    }
    setComposerSaving(true);
    try {
      await onCreatePost({
        title: cleanTitle || (cleanText ? cleanText.slice(0, 80) : lang === 'fr' ? 'Photo partagée' : 'صورة مرفقة'),
        content: cleanText || (lang === 'fr' ? 'Photo partagée' : 'صورة مرفقة'),
        category: composerCategory,
        pinned: isAdmin ? composerPinned : false,
        linkUrl: cleanLink,
        imageUrl: cleanImg,
      });
      setComposerTitle('');
      setComposerText('');
      setComposerCategory('information');
      setComposerPinned(false);
      setComposerLink('');
      setComposerShowLink(false);
      setComposerImage('');
      setComposerExpanded(false);
    } catch (err) {
      setComposerError(
        err instanceof Error
          ? err.message
          : lang === 'fr'
          ? 'Impossible de publier.'
          : 'تعذر نشر المنشور.'
      );
    } finally {
      setComposerSaving(false);
    }
  };

  const handleToggleHide = async (ann: PortalAnnouncement) => {
    setBusyId(ann.announcementId);
    setListError(null);
    try {
      await onToggleHidePost(ann);
    } catch (err) {
      setListError(
        err instanceof Error
          ? err.message
          : lang === 'fr'
          ? 'Impossible de masquer cette publication.'
          : 'تعذر إخفاء هذا المنشور.'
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

  const handleCommentSubmit = async (announcementId: string) => {
    const draft = (commentDrafts[announcementId] || '').trim();
    if (!draft) return;
    setCommentBusyId(announcementId);
    setListError(null);
    try {
      await onAddComment(announcementId, draft);
      setCommentDrafts((prev) => ({ ...prev, [announcementId]: '' }));
      setExpandedComments((prev) => ({ ...prev, [announcementId]: true }));
      setEmojiPostId(null);
    } catch (err) {
      setListError(
        err instanceof Error
          ? err.message
          : lang === 'fr'
          ? 'Impossible d’ajouter le commentaire.'
          : 'تعذر إضافة التعليق.'
      );
    } finally {
      setCommentBusyId(null);
    }
  };

  const handleShare = async (ann: PortalAnnouncement) => {
    const shareText = `${ann.title}\n${ann.content}${ann.linkUrl ? `\n${ann.linkUrl}` : ''}\n— ${condoName}`;
    await copyToClipboard(shareText);
    onNotify(lang === 'fr' ? 'Publication copiée pour partage.' : 'تم نسخ المنشور للمشاركة.');
  };

  const focusCommentInput = (announcementId: string) => {
    setExpandedComments((prev) => ({ ...prev, [announcementId]: true }));
    window.requestAnimationFrame(() => {
      commentRefs.current[announcementId]?.focus();
    });
  };

  return (
    <div className="space-y-4">
      {/* Facebook-style Top Search & Quick Tabs Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              lang === 'fr'
                ? 'Rechercher une publication...'
                : 'ابحث في منشورات الإقامة...'
            }
            className="w-full ps-9 pe-3 py-2 text-xs bg-[#F0F2F5] rounded-full focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:bg-white transition-colors"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto clean-scroll">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F766E] border-b-2 border-[#0F766E] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Newspaper className="w-4 h-4" />
            <span>{lang === 'fr' ? 'Fil' : 'المستجدات'}</span>
          </button>
          <button
            type="button"
            onClick={isAdmin ? onOpenCampaigns : onOpenDeclarePayment}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wallet className="w-4 h-4" />
            <span>{lang === 'fr' ? 'Cotisations' : 'المساهمات'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenWorks}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wrench className="w-4 h-4" />
            <span>{lang === 'fr' ? 'Travaux' : 'الأشغال'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenMessenger('messages')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageCircle className="w-4 h-4 text-[#0F766E]" />
            <span className="tabular-nums">
              {lang === 'fr' ? `Messenger (${onlineNeighborsCount})` : `المحادثة (${onlineNeighborsCount})`}
            </span>
          </button>
        </div>
      </div>

      {/* 3-Column Facebook Desktop Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT RAIL — Profile & Shortcuts (Facebook-style) */}
        <aside className="hidden 2xl:block 2xl:col-span-3 space-y-2 sticky top-6">
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
            <div className="flex items-center gap-3 p-2 rounded-lg">
              <div className="w-9 h-9 rounded-full bg-[#0F766E] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {getInitials(currentUser.name)}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{currentUser.name}</p>
                <p className="text-xs text-slate-500 truncate tabular-nums">
                  {isAdmin
                    ? lang === 'fr'
                      ? 'Administration'
                      : 'الإدارة'
                    : lang === 'fr'
                    ? `Lot #${currentUser.lotNumber ?? myUnit?.lotNumber ?? '-'}`
                    : `الشقة #${currentUser.lotNumber ?? myUnit?.lotNumber ?? '-'}`}
                </p>
              </div>
            </div>

            <div className="border-t border-slate-100 my-1.5" />

            <button
              type="button"
              onClick={onOpenAnnouncements}
              className="w-full flex items-center gap-3 px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer text-start"
            >
              <Megaphone className="w-4 h-4 text-[#0F766E] shrink-0" />
              <span className="truncate">{lang === 'fr' ? 'Annonces officielles' : 'الإعلانات الرسمية'}</span>
            </button>
            <button
              type="button"
              onClick={isAdmin ? onOpenCampaigns : onOpenDeclarePayment}
              className="w-full flex items-center gap-3 px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer text-start"
            >
              <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="truncate">
                {isAdmin
                  ? lang === 'fr'
                    ? 'Appels de fonds'
                    : 'طلبات المساهمة'
                  : lang === 'fr'
                  ? 'Déclarer un paiement'
                  : 'تسجيل دفع'}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenWorks}
              className="w-full flex items-center gap-3 px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer text-start"
            >
              <Wrench className="w-4 h-4 text-amber-700 shrink-0" />
              <span className="truncate">{lang === 'fr' ? 'Dépenses & Travaux' : 'المصاريف والأشغال'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenFullChat}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer text-start"
            >
              <span className="flex items-center gap-3 min-w-0">
                <MessageSquare className="w-4 h-4 text-[#0F766E] shrink-0" />
                <span className="truncate">{lang === 'fr' ? 'Discussion voisins' : 'محادثة الجيران'}</span>
              </span>
              {onlineNeighborsCount > 0 && (
                <span className="text-[11px] font-semibold text-emerald-700 tabular-nums shrink-0">
                  {onlineNeighborsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenInbox}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer text-start"
            >
              <span className="flex items-center gap-3 min-w-0">
                <Inbox className="w-4 h-4 text-slate-600 shrink-0" />
                <span className="truncate">{lang === 'fr' ? 'Messages privés' : 'الرسائل الخاصة'}</span>
              </span>
              {unreadInboxCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums shrink-0">
                  {unreadInboxCount}
                </span>
              )}
            </button>
          </div>
        </aside>

        {/* CENTER COLUMN — Stories + Composer + Filter + Facebook Posts */}
        <div className="lg:col-span-8 2xl:col-span-6 space-y-4">
          {/* Compact Highlights / Stories Strip (Real Data) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={isAdmin ? onOpenCampaigns : onOpenDeclarePayment}
              className="bg-white border border-slate-200 hover:border-teal-300 rounded-xl p-3 text-start transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <Wallet className="w-4 h-4 text-[#0F766E]" />
                <span className="text-[11px] font-semibold text-[#0F766E] tabular-nums">
                  {paidPercent}%
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-900 truncate">
                {lang === 'fr' ? 'Cotisations' : 'المساهمات'}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums truncate">
                {summary.paidCount} / 40 {lang === 'fr' ? 'à jour' : 'مسدد'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onOpenMessenger('online')}
              className="bg-white border border-slate-200 hover:border-emerald-300 rounded-xl p-3 text-start transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <Users className="w-4 h-4 text-emerald-700" />
                <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
              </div>
              <p className="text-xs font-semibold text-slate-900 truncate">
                {lang === 'fr' ? 'Voisins en ligne' : 'الجيران المتصلون'}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums truncate">
                {onlineNeighborsCount}{' '}
                {lang === 'fr'
                  ? `connecté${onlineNeighborsCount > 1 ? 's' : ''}`
                  : 'متصل'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                if (pinnedPosts[0]) {
                  setCategoryFilter(pinnedPosts[0].category);
                } else {
                  setCategoryFilter('all');
                }
              }}
              className="col-span-2 sm:col-span-1 bg-white border border-slate-200 hover:border-teal-300 rounded-xl p-3 text-start transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <Pin className="w-4 h-4 text-amber-700" />
                <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  {pinnedPosts.length}
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-900 truncate">
                {lang === 'fr' ? 'Infos épinglées' : 'منشورات مثبتة'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {pinnedPosts[0]
                  ? pinnedPosts[0].title
                  : lang === 'fr'
                  ? 'Voir tout le fil'
                  : 'عرض الكل'}
              </p>
            </button>
          </div>

          {/* Inline Facebook-style Post Composer (available to ALL neighbors + Admin) */}
          <form
            onSubmit={(e) => void handleComposerSubmit(e)}
            className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-teal-50 border border-teal-200 text-[#0F766E] flex items-center justify-center text-xs font-bold shrink-0">
                {getInitials(currentUser.name)}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                {composerExpanded && (
                  <input
                    type="text"
                    value={composerTitle}
                    onChange={(e) => setComposerTitle(e.target.value)}
                    placeholder={
                      lang === 'fr' ? 'Titre (optionnel)' : 'العنوان (اختياري)'
                    }
                    className="w-full px-3 py-1.5 text-xs font-medium bg-[#F0F2F5] focus:bg-white border border-transparent focus:border-[#0F766E]/40 rounded-lg focus:outline-none"
                  />
                )}
                <textarea
                  rows={composerExpanded ? 3 : 1}
                  value={composerText}
                  onFocus={() => setComposerExpanded(true)}
                  onChange={(e) => setComposerText(e.target.value)}
                  placeholder={
                    lang === 'fr'
                      ? `Quoi de neuf dans l’immeuble, ${currentUser.name} ?`
                      : `ما الجديد في الإقامة، ${currentUser.name}؟`
                  }
                  className="w-full px-4 py-2.5 text-sm bg-[#F0F2F5] focus:bg-white border border-transparent focus:border-[#0F766E]/40 rounded-2xl focus:outline-none resize-none transition-colors"
                />
              </div>
            </div>

            {composerError && (
              <div className="p-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                {composerError}
              </div>
            )}

            {composerImage && safeRenderUrl(composerImage) && (
              <div className="relative inline-block">
                <img
                  src={safeRenderUrl(composerImage)!}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="max-h-56 rounded-xl object-cover border border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => setComposerImage('')}
                  aria-label={lang === 'fr' ? 'Retirer la photo' : 'إزالة الصورة'}
                  className="absolute -top-2 -end-2 p-1 rounded-full bg-slate-900 text-white hover:bg-red-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {composerShowLink && (
              <input
                type="url"
                value={composerLink}
                onChange={(e) => setComposerLink(e.target.value)}
                placeholder="https://..."
                dir="ltr"
                className="w-full px-3 py-1.5 text-xs bg-[#F0F2F5] focus:bg-white border border-transparent focus:border-[#0F766E]/40 rounded-lg focus:outline-none"
              />
            )}

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex items-center gap-1.5 py-1.5 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer">
                  <ImageIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {composerUploading
                      ? '...'
                      : lang === 'fr'
                      ? 'Photo'
                      : 'صورة'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleComposerImagePick(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setComposerShowLink((v) => !v);
                    setComposerExpanded(true);
                  }}
                  className="inline-flex items-center gap-1.5 py-1.5 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <Link2 className="w-4 h-4 text-[#0F766E] shrink-0" />
                  <span>{lang === 'fr' ? 'Lien' : 'رابط'}</span>
                </button>

                <select
                  value={composerCategory}
                  onChange={(e) => setComposerCategory(e.target.value as AnnouncementCategory)}
                  aria-label={lang === 'fr' ? 'Catégorie' : 'الفئة'}
                  className="py-1.5 px-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/70 rounded-lg focus:outline-none cursor-pointer"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {ANNOUNCEMENT_LABELS[lang][c]}
                    </option>
                  ))}
                </select>

                {isAdmin && composerExpanded && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={composerPinned}
                      onChange={(e) => setComposerPinned(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>{lang === 'fr' ? 'Épingler' : 'تثبيت'}</span>
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  composerSaving ||
                  composerUploading ||
                  (!composerText.trim() && !composerImage.trim())
                }
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-45 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {composerSaving ? '...' : lang === 'fr' ? 'Publier' : 'نشر'}
                </span>
              </button>
            </div>

            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3 h-3 shrink-0" />
              <span>
                {lang === 'fr'
                  ? `Chaque publication reste visible ${POST_TTL_DAYS} jours puis est supprimée automatiquement.`
                  : `تبقى كل منشورات الجيران ظاهرة لمدة ${POST_TTL_DAYS} يوماً ثم تُحذف تلقائياً.`}
              </span>
            </p>
          </form>

          {/* Interactive Category Filter Bar */}
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl overflow-x-auto clean-scroll">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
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
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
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

          {/* Facebook-Style Posts */}
          <div className="space-y-4">
            {filteredPosts.map((ann) => {
              const safeImg = safeRenderUrl(ann.imageUrl);
              const safeLink = safeRenderUrl(ann.linkUrl);
              const isBusy = busyId === ann.announcementId;
              const isConfirming = confirmDeleteId === ann.announcementId;

              const postReactions = reactionsByPost.get(ann.announcementId) || [];
              const postComments = commentsByPost.get(ann.announcementId) || [];
              const myReaction = postReactions.find((r) => r.actorId === currentUser.id) || null;
              const myReactionMeta = myReaction ? getReactionMeta(myReaction.type) : null;

              // Unique top reaction emojis in order of frequency
              const reactionCounts = new Map<ReactionType, number>();
              for (const r of postReactions) {
                reactionCounts.set(r.type, (reactionCounts.get(r.type) || 0) + 1);
              }
              const topReactionTypes = [...reactionCounts.entries()]
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([t]) => t);

              const commentsOpen = Boolean(expandedComments[ann.announcementId]);
              const pickerOpen = openPickerPostId === ann.announcementId;
              const showReactors = reactionsListPostId === ann.announcementId;
              const draft = commentDrafts[ann.announcementId] || '';
              const expiry = getPostExpiryInfo(ann);
              const canDeletePost = isAdmin || (Boolean(ann.authorId) && ann.authorId === currentUser.id);

              return (
                <article
                  key={ann.announcementId}
                  className={`bg-white border rounded-xl overflow-visible ${
                    ann.hidden ? 'border-amber-300 opacity-75' : 'border-slate-200'
                  }`}
                >
                  {ann.hidden && isAdmin && (
                    <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 rounded-t-xl flex items-center justify-between gap-2 text-xs text-amber-800">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'fr'
                            ? 'Publication masquée aux voisins'
                            : 'منشور مخفي عن الجيران'}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleHide(ann)}
                        className="font-semibold underline cursor-pointer disabled:opacity-50"
                      >
                        {lang === 'fr' ? 'Réafficher' : 'إظهار'}
                      </button>
                    </div>
                  )}

                  {/* Post Header */}
                  <div className="p-4 pb-2.5 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {ann.authorRole === 'tenant' ? (
                        <div className="w-10 h-10 rounded-full bg-teal-50 border border-teal-200 text-[#0F766E] flex items-center justify-center text-xs font-bold shrink-0">
                          {getInitials(ann.authorName)}
                        </div>
                      ) : (
                        <img
                          src="/assets/aistudio/1798732418279_74a01c28.png"
                          alt=""
                          className="w-10 h-10 rounded-full object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {ann.authorName}
                          {ann.authorRole === 'tenant' && ann.lotNumber ? (
                            <span className="font-normal text-xs text-slate-500 ms-1.5 tabular-nums">
                              · Lot #{ann.lotNumber}
                            </span>
                          ) : null}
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
                            {formatRelativeTime(ann.createdAt, lang)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums text-slate-400">
                            <Clock className="w-3 h-3" />
                            {lang === 'fr'
                              ? `${expiry.daysLeft} j restant${expiry.daysLeft > 1 ? 's' : ''}`
                              : `متبقي ${expiry.daysLeft} ي`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {(isAdmin || canDeletePost) && (
                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        {isAdmin && (
                          <>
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
                              aria-label={ann.pinned ? 'Désépingler' : 'Épingler'}
                              className={`p-1.5 rounded-full cursor-pointer disabled:opacity-50 ${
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
                              onClick={() => void handleToggleHide(ann)}
                              title={
                                ann.hidden
                                  ? lang === 'fr'
                                    ? 'Réafficher aux voisins'
                                    : 'إظهار للجيران'
                                  : lang === 'fr'
                                  ? 'Masquer aux voisins'
                                  : 'إخفاء عن الجيران'
                              }
                              aria-label={ann.hidden ? 'Réafficher' : 'Masquer'}
                              className={`p-1.5 rounded-full cursor-pointer disabled:opacity-50 ${
                                ann.hidden
                                  ? 'text-amber-700 bg-amber-50'
                                  : 'text-slate-500 hover:bg-slate-100'
                              }`}
                            >
                              {ann.hidden ? (
                                <Eye className="w-4 h-4" />
                              ) : (
                                <EyeOff className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditModal(ann)}
                              title={lang === 'fr' ? 'Modifier' : 'تعديل'}
                              aria-label={lang === 'fr' ? 'Modifier' : 'تعديل'}
                              className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {canDeletePost &&
                          (isConfirming ? (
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
                              className="p-1.5 rounded-full text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Post Text */}
                  <div className="px-4 pb-3 space-y-1.5">
                    <h2 className="text-[15px] font-bold text-slate-900 leading-snug">
                      <TranslatedText text={ann.title} lang={lang} />
                    </h2>
                    <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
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

                  {/* Post Full-Bleed Image */}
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
                        className="w-full max-h-[440px] object-cover"
                      />
                    </button>
                  )}

                  {/* Engagement Summary Bar (Facebook-style) */}
                  {(postReactions.length > 0 || postComments.length > 0) && (
                    <div className="px-4 py-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <button
                        type="button"
                        onClick={() =>
                          setReactionsListPostId((prev) =>
                            prev === ann.announcementId ? null : ann.announcementId
                          )
                        }
                        className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                      >
                        {topReactionTypes.length > 0 && (
                          <span className="inline-flex items-center -space-x-1 rtl:space-x-reverse">
                            {topReactionTypes.map((rt) => (
                              <span
                                key={rt}
                                className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white border border-slate-200 text-xs"
                              >
                                {getReactionMeta(rt).emoji}
                              </span>
                            ))}
                          </span>
                        )}
                        {postReactions.length > 0 && (
                          <span className="tabular-nums">{postReactions.length}</span>
                        )}
                      </button>

                      {postComments.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({
                              ...prev,
                              [ann.announcementId]: !prev[ann.announcementId],
                            }))
                          }
                          className="hover:underline cursor-pointer tabular-nums"
                        >
                          {lang === 'fr'
                            ? `${postComments.length} commentaire${postComments.length > 1 ? 's' : ''}`
                            : `${postComments.length} تعليق`}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Who Reacted Expandable List */}
                  {showReactors && postReactions.length > 0 && (
                    <div className="mx-4 mb-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                      <div className="flex items-center justify-between text-slate-600 font-semibold">
                        <span>{lang === 'fr' ? 'Réactions' : 'التفاعلات'}</span>
                        <button
                          type="button"
                          onClick={() => setReactionsListPostId(null)}
                          className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {postReactions.map((r) => (
                          <span key={r.reactionId} className="inline-flex items-center gap-1 text-slate-700">
                            <span>{getReactionMeta(r.type).emoji}</span>
                            <span>{r.actorName}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Action Bar: J'aime / Commenter / Partager */}
                  <div className="mx-3 py-1 border-t border-slate-100 grid grid-cols-3 gap-1 relative">
                    <div
                      className="relative"
                      onMouseLeave={() => {
                        if (openPickerPostId === ann.announcementId) {
                          setOpenPickerPostId(null);
                        }
                      }}
                    >
                      {pickerOpen && (
                        <div className="absolute bottom-full start-0 mb-1.5 z-20 flex items-center gap-1 bg-white border border-slate-200 rounded-full shadow-lg px-2 py-1">
                          {REACTIONS.map((react) => (
                            <button
                              key={react.type}
                              type="button"
                              title={lang === 'fr' ? react.labelFr : react.labelAr}
                              onClick={async () => {
                                setOpenPickerPostId(null);
                                await onReact(ann.announcementId, react.type);
                              }}
                              className="w-8 h-8 flex items-center justify-center text-lg rounded-full hover:scale-125 hover:bg-slate-50 transition-transform cursor-pointer"
                            >
                              {react.emoji}
                            </button>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          if (myReaction) {
                            await onReact(ann.announcementId, null);
                          } else {
                            await onReact(ann.announcementId, 'like');
                          }
                        }}
                        onMouseEnter={() => setOpenPickerPostId(ann.announcementId)}
                        className={`w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap transition-colors ${
                          myReactionMeta ? myReactionMeta.textClass : 'text-slate-600'
                        }`}
                      >
                        {myReactionMeta ? (
                          <span className="text-sm leading-none">{myReactionMeta.emoji}</span>
                        ) : (
                          <ThumbsUp className="w-4 h-4" />
                        )}
                        <span>
                          {myReactionMeta
                            ? lang === 'fr'
                              ? myReactionMeta.labelFr
                              : myReactionMeta.labelAr
                            : lang === 'fr'
                            ? "J'aime"
                            : 'أعجبني'}
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => focusCommentInput(ann.announcementId)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{lang === 'fr' ? 'Commenter' : 'تعليق'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleShare(ann)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>{lang === 'fr' ? 'Partager' : 'مشاركة'}</span>
                    </button>
                  </div>

                  {/* Comments Thread & Composer */}
                  {(commentsOpen || postComments.length > 0) && (
                    <div className="px-4 py-3 border-t border-slate-100 space-y-3 bg-slate-50/50 rounded-b-xl">
                      {/* Show all or last 2 comments */}
                      {(commentsOpen ? postComments : postComments.slice(-2)).map((cmt) => {
                        const canDeleteComment = isAdmin || cmt.authorId === currentUser.id;
                        return (
                          <div key={cmt.commentId} className="flex items-start gap-2 group">
                            <div className="w-8 h-8 rounded-full bg-teal-50 border border-teal-200 text-[#0F766E] flex items-center justify-center text-[11px] font-semibold shrink-0 mt-0.5">
                              {getInitials(cmt.authorName)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="inline-block max-w-full bg-[#F0F2F5] rounded-2xl px-3 py-2">
                                <p className="text-xs font-semibold text-slate-900">
                                  {cmt.authorName}
                                  {cmt.authorRole === 'admin'
                                    ? lang === 'fr'
                                      ? ' · Admin'
                                      : ' · الإدارة'
                                    : cmt.lotNumber
                                    ? ` · Lot #${cmt.lotNumber}`
                                    : ''}
                                </p>
                                <p className="text-xs text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                                  {lang === 'ar' ? (
                                    <TranslatedText text={cmt.text} lang={lang} />
                                  ) : (
                                    cmt.text
                                  )}
                                </p>
                              </div>
                              <div className="flex items-center gap-3 mt-0.5 px-2 text-[11px] text-slate-500">
                                <span className="tabular-nums">
                                  {formatRelativeTime(cmt.createdAt, lang)}
                                </span>
                                {canDeleteComment && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onDeleteComment(cmt.commentId);
                                    }}
                                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                                  >
                                    {lang === 'fr' ? 'Supprimer' : 'حذف'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {!commentsOpen && postComments.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({ ...prev, [ann.announcementId]: true }))
                          }
                          className="text-xs font-semibold text-slate-600 hover:underline cursor-pointer ps-10"
                        >
                          {lang === 'fr'
                            ? `Voir les ${postComments.length} commentaires`
                            : `عرض جميع التعليقات (${postComments.length})`}
                        </button>
                      )}

                      {/* Rounded Pill Comment Composer */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleCommentSubmit(ann.announcementId);
                        }}
                        className="flex items-start gap-2"
                      >
                        <div className="w-8 h-8 rounded-full bg-[#0F766E] text-white flex items-center justify-center text-[11px] font-semibold shrink-0 mt-0.5">
                          {getInitials(currentUser.name)}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center gap-1.5 bg-[#F0F2F5] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0F766E]/25 border border-transparent focus-within:border-[#0F766E]/40 rounded-full px-3 py-1.5">
                            <input
                              ref={(el) => {
                                commentRefs.current[ann.announcementId] = el;
                              }}
                              type="text"
                              value={draft}
                              onChange={(e) =>
                                setCommentDrafts((prev) => ({
                                  ...prev,
                                  [ann.announcementId]: e.target.value,
                                }))
                              }
                              placeholder={
                                lang === 'fr' ? 'Écrire un commentaire...' : 'اكتب تعليقاً...'
                              }
                              className="flex-1 min-w-0 bg-transparent text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setEmojiPostId((prev) =>
                                  prev === ann.announcementId ? null : ann.announcementId
                                )
                              }
                              aria-label={lang === 'fr' ? 'Émojis' : 'رموز تعبيرية'}
                              className="p-1 text-slate-500 hover:text-[#0F766E] cursor-pointer"
                            >
                              <Smile className="w-4 h-4" />
                            </button>
                            <button
                              type="submit"
                              disabled={!draft.trim() || commentBusyId === ann.announcementId}
                              aria-label={lang === 'fr' ? 'Envoyer' : 'إرسال'}
                              className="p-1 text-[#0F766E] disabled:text-slate-300 cursor-pointer"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                          </div>

                          {emojiPostId === ann.announcementId && (
                            <div className="inline-flex flex-wrap gap-1 p-1.5 bg-white border border-slate-200 rounded-xl">
                              {COMMENT_EMOJIS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() =>
                                    setCommentDrafts((prev) => ({
                                      ...prev,
                                      [ann.announcementId]: (prev[ann.announcementId] || '') + em,
                                    }))
                                  }
                                  className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-base cursor-pointer"
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </form>
                    </div>
                  )}
                </article>
              );
            })}

            {filteredPosts.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3 text-sm text-slate-500">
                <Megaphone className="w-6 h-6 mx-auto text-slate-400" />
                <p>
                  {searchQuery
                    ? lang === 'fr'
                      ? 'Aucune publication ne correspond à votre recherche.'
                      : 'لا توجد منشورات تطابق بحثك.'
                    : lang === 'fr'
                    ? 'Aucune publication dans cette catégorie pour le moment.'
                    : 'لا توجد منشورات في هذه الفئة حالياً.'}
                </p>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openCreateModal('information')}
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

        {/* RIGHT RAIL — Cotisations + Messenger Contacts (Facebook-style) */}
        <aside className="lg:col-span-4 2xl:col-span-3 space-y-4 lg:sticky lg:top-6">
          {/* Cotisations en cours */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500">
                  {lang === 'fr' ? 'Cotisations en cours' : 'المساهمات الجارية'}
                </p>
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  {activeCampaign ? (
                    <TranslatedText text={activeCampaign.title} lang={lang} />
                  ) : lang === 'fr' ? (
                    'Aucun appel actif'
                  ) : (
                    'لا يوجد طلب نشط'
                  )}
                </h2>
              </div>
              <Wallet className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
            </div>

            {isAdmin ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 bg-slate-50 rounded-lg">
                    <p className="text-[11px] text-slate-500">{lang === 'fr' ? 'Encaissé' : 'المحصّل'}</p>
                    <p className="text-xs font-bold text-slate-900 tabular-nums mt-0.5">
                      {formatMoney(summary.totalCollected, currency, lang)}
                    </p>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg">
                    <p className="text-[11px] text-slate-500">{lang === 'fr' ? 'Solde net' : 'الصافي'}</p>
                    <p className="text-xs font-bold text-[#0F766E] tabular-nums mt-0.5">
                      {formatMoney(summary.netBalance, currency, lang)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">{lang === 'fr' ? 'À jour' : 'مسدد'}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {summary.paidCount}/40 ({paidPercent}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
                      style={{ width: `${paidPercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onOpenPayments}
                    className="flex-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'fr'
                      ? `Paiements${pendingPaymentsCount > 0 ? ` (${pendingPaymentsCount})` : ''}`
                      : `المدفوعات${pendingPaymentsCount > 0 ? ` (${pendingPaymentsCount})` : ''}`}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCampaigns}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'fr' ? 'Appels' : 'الطلبات'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    {myUnit
                      ? lang === 'fr'
                        ? `Lot #${myUnit.lotNumber}`
                        : `الشقة #${myUnit.lotNumber}`
                      : lang === 'fr'
                      ? 'Ma situation'
                      : 'وضعيتي'}
                  </span>
                  {myStatus && <UnitStatusIndicator status={myStatus.status} lang={lang} />}
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg flex items-center justify-between">
                  <span className="text-xs text-slate-600">
                    {lang === 'fr' ? 'Reste' : 'المتبقي'}
                  </span>
                  <span
                    className={`text-sm font-bold tabular-nums ${
                      myBalance > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(myBalance, currency, lang)}
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">{lang === 'fr' ? 'Bâtiment' : 'العمارة'}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {summary.paidCount}/40 ({paidPercent}%)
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
                  <button
                    type="button"
                    onClick={onOpenDeclarePayment}
                    className="w-full px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] rounded-lg cursor-pointer"
                  >
                    {lang === 'fr' ? 'Déclarer un paiement' : 'تسجيل دفع'}
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Facebook Messenger Right-Rail: Contacts (Voisins en ligne) */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-700">
                {lang === 'fr' ? 'Contacts · En ligne' : 'جهات الاتصال · متصلون'}
              </h2>
              <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                {onlineNeighbors.length}
              </span>
            </div>

            {onlineNeighbors.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                {lang === 'fr'
                  ? 'Aucun voisin connecté actuellement.'
                  : 'لا يوجد جيران متصلون حالياً.'}
              </p>
            ) : (
              <ul className="space-y-0.5 max-h-60 overflow-y-auto clean-scroll">
                {onlineNeighbors.slice(0, 15).map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      onClick={() => onOpenMessenger('messages')}
                      className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-100 text-start cursor-pointer"
                    >
                      <div className="relative w-8 h-8 rounded-full bg-teal-50 border border-teal-200 text-[#0F766E] flex items-center justify-center text-[11px] font-semibold shrink-0">
                        {getInitials(u.name)}
                        <span
                          className="absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-900 truncate">{u.name}</p>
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
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={() => onOpenMessenger('messages')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F766E] bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{lang === 'fr' ? 'Ouvrir Messenger' : 'فتح المحادثة'}</span>
            </button>
          </section>

          {/* Latest Instant Chat Messages */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-700">
                {lang === 'fr' ? 'Discussion instantanée' : 'المحادثة الفورية'}
              </h2>
              <button
                type="button"
                onClick={() => onOpenMessenger('messages')}
                className="text-[11px] font-semibold text-[#0F766E] hover:underline cursor-pointer"
              >
                {lang === 'fr' ? 'Tout voir' : 'الكل'}
              </button>
            </div>
            {latestChat.length === 0 ? (
              <p className="text-xs text-slate-500">
                {lang === 'fr' ? 'Aucun message récent.' : 'لا توجد رسائل حديثة.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {latestChat.map((m) => (
                  <button
                    key={m.messageId}
                    type="button"
                    onClick={() => onOpenMessenger('messages')}
                    className="w-full text-start p-2 rounded-lg bg-[#F0F2F5] hover:bg-slate-200/70 transition-colors cursor-pointer space-y-0.5"
                  >
                    <p className="text-[11px] font-semibold text-slate-900 truncate">
                      {m.senderName}
                      {m.lotNumber ? ` · Lot #${m.lotNumber}` : ''}
                    </p>
                    <p className="text-xs text-slate-700 line-clamp-2">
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
                ? 'Créer une publication'
                : 'إنشاء منشور جديد'}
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
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleImagePick(e.target.files?.[0])}
                  />
                </label>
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
