import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellOff,
  Image as ImageIcon,
  Inbox,
  Maximize2,
  MessageCircle,
  Minus,
  RefreshCw,
  Send,
  Smile,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../services/apiClient';
import { TranslatedText } from './TranslatedText';
import type { LangCode } from '../types/condo';
import {
  safeRenderUrl,
  type ChatAttachment,
  type OnlineUser,
  type PortalChatMessage,
  type PortalUser,
} from '../types/portal';

interface FloatingMessengerBubbleProps {
  currentUser: PortalUser;
  lang: LangCode;
  open: boolean;
  initialTab?: 'messages' | 'online';
  onToggleOpen: (next: boolean) => void;
  chatMessages: PortalChatMessage[];
  onlineUsers: OnlineUser[];
  unreadInboxCount: number;
  onChatSent: (msg: PortalChatMessage) => void;
  onChatDeleted: (id: string) => void;
  onRefreshChat: () => Promise<void>;
  onOpenFullChat: () => void;
  onOpenInbox: () => void;
  notificationPermission?: NotificationPermission | 'unsupported';
  soundEnabled?: boolean;
  onRequestNotifications?: () => Promise<NotificationPermission | 'unsupported'>;
  onToggleSound?: () => void;
}

const QUICK_EMOJIS = [
  '😀', '😊', '😂', '🙏', '🤝', '👍', '❤️', '🥳',
  '🏠', '🏢', '🔑', '💡', '💧', '🛠️', '✅', '⚠️',
];

function formatShortTime(iso: string, lang: LangCode): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(lang === 'fr' ? 'fr-FR' : 'ar-DZ', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function renderMessageText(text: string) {
  if (!text) return null;
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('http://') || part.startsWith('https://')) {
      const safe = safeRenderUrl(part);
      if (safe) {
        return (
          <a
            key={idx}
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            className="underline break-all font-medium"
          >
            {part}
          </a>
        );
      }
    }
    return <span key={idx}>{part}</span>;
  });
}

export function FloatingMessengerBubble({
  currentUser,
  lang,
  open,
  initialTab = 'messages',
  onToggleOpen,
  chatMessages,
  onlineUsers,
  unreadInboxCount,
  onChatSent,
  onChatDeleted,
  onRefreshChat,
  onOpenFullChat,
  onOpenInbox,
  notificationPermission = 'unsupported',
  soundEnabled = true,
  onRequestNotifications,
  onToggleSound,
}: FloatingMessengerBubbleProps) {
  const [tab, setTab] = useState<'messages' | 'online'>(initialTab);
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [lastSeenMessageId, setLastSeenMessageId] = useState<string | null>(null);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [livePreview, setLivePreview] = useState<PortalChatMessage | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  // Restore bubble automatically whenever explicitly opened by the app
  useEffect(() => {
    if (open) {
      setDismissed(false);
    }
  }, [open]);

  // Clear pending long-press timer on unmount
  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleBubblePointerDown = () => {
    longPressTriggeredRef.current = false;
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      longPressTimerRef.current = null;
      try {
        navigator.vibrate?.(40);
      } catch {
        // Ignore vibrate failures
      }
      setLivePreview(null);
      onToggleOpen(false);
      setDismissed(true);
    }, 600);
  };

  const sortedMessages = useMemo(
    () => [...chatMessages].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')),
    [chatMessages]
  );

  const onlineNeighborsCount = useMemo(
    () => onlineUsers.filter((u) => u.role === 'tenant').length,
    [onlineUsers]
  );

  const sortedOnlineUsers = useMemo(() => {
    return [...onlineUsers].sort((a, b) => {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return (a.lotNumber ?? 999) - (b.lotNumber ?? 999);
    });
  }, [onlineUsers]);

  // Sync requested tab when parent explicitly opens the bubble
  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  // Track new messages arriving while the bubble is collapsed
  const prevNewestIdRef = useRef<string | null>(null);
  useEffect(() => {
    const newest = sortedMessages[sortedMessages.length - 1];
    if (!newest) return;
    const prevNewestId = prevNewestIdRef.current;
    prevNewestIdRef.current = newest.messageId;

    if (lastSeenMessageId === null) {
      setLastSeenMessageId(newest.messageId);
      return;
    }
    if (open && tab === 'messages') {
      setLastSeenMessageId(newest.messageId);
      setUnreadChatCount(0);
      setLivePreview(null);
      return;
    }
    const lastIdx = sortedMessages.findIndex((m) => m.messageId === lastSeenMessageId);
    if (lastIdx === -1) {
      const fromOthers = sortedMessages.filter((m) => m.senderId !== currentUser.id).length;
      setUnreadChatCount(Math.min(fromOthers, 99));
    } else {
      const newerFromOthers = sortedMessages
        .slice(lastIdx + 1)
        .filter((m) => m.senderId !== currentUser.id).length;
      setUnreadChatCount(newerFromOthers);
    }

    if (
      prevNewestId !== null &&
      prevNewestId !== newest.messageId &&
      newest.senderId !== currentUser.id
    ) {
      setLivePreview(newest);
    }
  }, [sortedMessages, open, tab, lastSeenMessageId, currentUser.id]);

  // Auto-hide incoming message preview pill after 6s
  useEffect(() => {
    if (!livePreview) return;
    const timer = window.setTimeout(() => setLivePreview(null), 6000);
    return () => window.clearTimeout(timer);
  }, [livePreview]);

  // Auto-scroll to latest message when opened or new message arrives
  useEffect(() => {
    if (open && tab === 'messages') {
      window.requestAnimationFrame(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
    }
  }, [open, tab, sortedMessages.length]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshChat();
    } finally {
      setRefreshing(false);
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    const el = inputRef.current;
    if (!el) {
      setText((prev) => prev + emoji);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setSendError(null);
    try {
      const res = await api.uploadImage(file);
      setAttachment({ type: 'image', url: res.url, label: file.name });
    } catch (err) {
      setSendError(
        err instanceof Error
          ? err.message
          : lang === 'fr'
          ? 'Impossible de joindre la photo.'
          : 'تعذر إرفاق الصورة.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !attachment) return;
    setSending(true);
    setSendError(null);
    try {
      const msg = await api.sendChat(text.trim(), attachment);
      onChatSent(msg);
      setLastSeenMessageId(msg.messageId);
      setText('');
      setAttachment(null);
      setEmojiOpen(false);
    } catch (err) {
      setSendError(
        err instanceof Error
          ? err.message
          : lang === 'fr'
          ? 'Impossible d’envoyer le message.'
          : 'تعذر إرسال الرسالة.'
      );
    } finally {
      setSending(false);
    }
  };

  const badgeCount = unreadChatCount + unreadInboxCount;

  const handleHeaderBellClick = () => {
    if (notificationPermission === 'default' && onRequestNotifications) {
      void onRequestNotifications();
      return;
    }
    onToggleSound?.();
  };

  const portalTarget = typeof document !== 'undefined' ? document.body : null;
  if (!portalTarget || (dismissed && !open)) return null;

  return createPortal(
    <>
      <div className="floating-chat-anchor no-print">
        {open && (
          <section
            aria-label={lang === 'fr' ? 'Bulle de discussion des voisins' : 'محادثة الجيران السريعة'}
            className="w-[min(360px,calc(100vw-32px))] h-[520px] max-h-[75vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-opacity duration-200"
          >
            {/* Header */}
            <header className="px-3.5 py-2.5 bg-[#0F766E] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative shrink-0">
                  <img
                    src="/assets/aistudio/1798732418279_74a01c28.png"
                    alt=""
                    className="w-8 h-8 rounded-full bg-white object-contain p-0.5"
                  />
                  <span
                    className={`absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0F766E] ${
                      onlineUsers.length > 0 ? 'bg-emerald-400' : 'bg-slate-300'
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold leading-tight truncate">
                    {lang === 'fr' ? 'Voisins en direct' : 'الجيران مباشرة'}
                  </h2>
                  <p className="text-[11px] text-teal-100 tabular-nums truncate">
                    {lang === 'fr'
                      ? `${onlineNeighborsCount} voisin${onlineNeighborsCount > 1 ? 's' : ''} en ligne`
                      : `${onlineNeighborsCount} جار متصل`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {(onRequestNotifications || onToggleSound) && (
                  <button
                    type="button"
                    onClick={handleHeaderBellClick}
                    title={
                      notificationPermission === 'default'
                        ? lang === 'fr'
                          ? 'Activer les notifications'
                          : 'تفعيل الإشعارات'
                        : soundEnabled
                        ? lang === 'fr'
                          ? 'Notifications sonores actives (cliquer pour couper)'
                          : 'صوت الإشعارات مفعل'
                        : lang === 'fr'
                        ? 'Notifications muettes (cliquer pour activer)'
                        : 'صوت الإشعارات مكتوم'
                    }
                    aria-label={lang === 'fr' ? 'Notifications' : 'الإشعارات'}
                    className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                  >
                    {soundEnabled && notificationPermission !== 'denied' ? (
                      <Bell className="w-3.5 h-3.5" />
                    ) : (
                      <BellOff className="w-3.5 h-3.5 opacity-80" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleRefresh()}
                  disabled={refreshing}
                  title={lang === 'fr' ? 'Actualiser' : 'تحديث'}
                  aria-label={lang === 'fr' ? 'Actualiser' : 'تحديث'}
                  className="p-1.5 rounded-lg hover:bg-white/15 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onToggleOpen(false);
                    onOpenFullChat();
                  }}
                  title={lang === 'fr' ? 'Agrandir' : 'تكبير'}
                  aria-label={lang === 'fr' ? 'Agrandir' : 'تكبير'}
                  className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleOpen(false)}
                  title={lang === 'fr' ? 'Réduire' : 'تصغير'}
                  aria-label={lang === 'fr' ? 'Réduire' : 'تصغير'}
                  className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Segmented tabs */}
            <div className="px-3 pt-2 pb-1.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setTab('messages')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                  tab === 'messages'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{lang === 'fr' ? 'Discussion' : 'المحادثة'}</span>
                {unreadChatCount > 0 && (
                  <span className="min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab('online')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors tabular-nums ${
                  tab === 'online'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {lang === 'fr'
                    ? `En ligne (${onlineUsers.length})`
                    : `متصلون (${onlineUsers.length})`}
                </span>
              </button>
            </div>

            {tab === 'messages' ? (
              <>
                {/* Message feed */}
                <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5 bg-[#F8FAFC] clean-scroll">
                  {sortedMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center px-4 text-xs text-slate-500 gap-2">
                      <MessageCircle className="w-7 h-7 text-slate-300" />
                      <p>
                        {lang === 'fr'
                          ? 'Aucun message pour le moment. Dites bonjour à vos voisins !'
                          : 'لا توجد رسائل بعد. ألقِ التحية على جيرانك!'}
                      </p>
                    </div>
                  ) : (
                    sortedMessages.slice(-80).map((msg) => {
                      const isMine = msg.senderId === currentUser.id;
                      const safeImg =
                        msg.attachment?.type === 'image' ? safeRenderUrl(msg.attachment.url) : null;
                      const safeLink =
                        msg.attachment?.type === 'link' ? safeRenderUrl(msg.attachment.url) : null;
                      return (
                        <div
                          key={msg.messageId}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          {!isMine && (
                            <span className="text-[11px] text-slate-500 mb-0.5 px-1">
                              {msg.senderName}
                              {msg.lotNumber ? ` · Lot #${msg.lotNumber}` : ''}
                            </span>
                          )}
                          <div className="group flex items-end gap-1.5 max-w-[85%]">
                            {currentUser.role === 'admin' && isMine && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.deleteChat(msg.messageId);
                                  onChatDeleted(msg.messageId);
                                }}
                                aria-label={lang === 'fr' ? 'Supprimer' : 'حذف'}
                                className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                            <div
                              className={`px-3 py-2 rounded-2xl text-xs leading-relaxed break-words ${
                                isMine
                                  ? 'bg-[#0F766E] text-white rounded-ee-sm'
                                  : 'bg-white border border-slate-200 text-slate-900 rounded-es-sm'
                              }`}
                            >
                              {msg.text && (
                                <p className="whitespace-pre-wrap">
                                  {lang === 'ar' && !isMine ? (
                                    <TranslatedText text={msg.text} lang={lang} />
                                  ) : (
                                    renderMessageText(msg.text)
                                  )}
                                </p>
                              )}
                              {safeImg && (
                                <img
                                  src={safeImg}
                                  alt={msg.attachment?.label || ''}
                                  referrerPolicy="no-referrer"
                                  onClick={() => setPreviewImage(safeImg)}
                                  className="mt-1.5 rounded-lg max-h-40 w-full object-cover cursor-pointer border border-black/10"
                                />
                              )}
                              {safeLink && (
                                <a
                                  href={safeLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={`mt-1 block underline break-all font-medium ${
                                    isMine ? 'text-teal-50' : 'text-[#0F766E]'
                                  }`}
                                >
                                  {msg.attachment?.label || safeLink}
                                </a>
                              )}
                            </div>
                            {currentUser.role === 'admin' && !isMine && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.deleteChat(msg.messageId);
                                  onChatDeleted(msg.messageId);
                                }}
                                aria-label={lang === 'fr' ? 'Supprimer' : 'حذف'}
                                className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-400 mt-0.5 px-1 tabular-nums">
                            {formatShortTime(msg.createdAt, lang)}
                          </span>
                        </div>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                {/* Composer */}
                <form
                  onSubmit={(e) => void handleSend(e)}
                  className="p-2.5 bg-white border-t border-slate-200 space-y-2 shrink-0"
                >
                  {sendError && (
                    <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2 py-1">
                      {sendError}
                    </p>
                  )}

                  {attachment && attachment.type === 'image' && (
                    <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={safeRenderUrl(attachment.url)}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0"
                        />
                        <span className="truncate text-slate-700">{attachment.label || 'Photo'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAttachment(null)}
                        aria-label={lang === 'fr' ? 'Retirer' : 'إزالة'}
                        className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {emojiOpen && (
                    <div className="p-1.5 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-8 gap-0.5">
                      {QUICK_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleInsertEmoji(emoji)}
                          className="h-7 w-7 flex items-center justify-center text-base rounded-md hover:bg-white cursor-pointer"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    <label
                      title={lang === 'fr' ? 'Envoyer une photo' : 'إرسال صورة'}
                      className={`p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0 ${
                        uploading ? 'opacity-50 pointer-events-none' : ''
                      }`}
                    >
                      <ImageIcon className="w-4 h-4" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          void handleFilePick(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setEmojiOpen((v) => !v)}
                      title={lang === 'fr' ? 'Émojis' : 'رموز تعبيرية'}
                      aria-label={lang === 'fr' ? 'Émojis' : 'رموز تعبيرية'}
                      className={`p-2 rounded-lg cursor-pointer shrink-0 ${
                        emojiOpen
                          ? 'bg-teal-50 text-[#0F766E]'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Smile className="w-4 h-4" />
                    </button>
                    <input
                      ref={inputRef}
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder={lang === 'fr' ? 'Écrire un message...' : 'اكتب رسالة...'}
                      className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-slate-100 border border-transparent focus:bg-white focus:border-[#0F766E] rounded-full focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || uploading || (!text.trim() && !attachment)}
                      aria-label={lang === 'fr' ? 'Envoyer' : 'إرسال'}
                      className="p-2 rounded-full bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-45 text-white shrink-0 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              </>
            ) : (
              /* Online neighbors list */
              <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-white clean-scroll">
                <p className="text-[11px] font-medium text-slate-500 px-1">
                  {lang === 'fr'
                    ? 'Voisins actuellement connectés sur le portail'
                    : 'الجيران المتصلون حالياً في البوابة'}
                </p>

                {sortedOnlineUsers.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                    <Users className="w-6 h-6 mx-auto text-slate-300" />
                    <p>
                      {lang === 'fr'
                        ? 'Aucun autre voisin connecté en ce moment.'
                        : 'لا يوجد جيران آخرون متصلون حالياً.'}
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {sortedOnlineUsers.map((u) => {
                      const isMe = u.id === currentUser.id;
                      return (
                        <li
                          key={u.id}
                          className="py-2.5 px-1.5 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative w-9 h-9 rounded-full bg-teal-50 border border-teal-200 text-[#0F766E] flex items-center justify-center text-xs font-semibold shrink-0">
                              {getInitials(u.name)}
                              <span
                                className="absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                                aria-hidden="true"
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {u.name}
                                {isMe ? (lang === 'fr' ? ' (vous)' : ' (أنت)') : ''}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate tabular-nums">
                                {u.role === 'admin'
                                  ? lang === 'fr'
                                    ? 'Administration · En ligne'
                                    : 'الإدارة · متصل'
                                  : lang === 'fr'
                                  ? `Lot #${u.lotNumber ?? '-'} · En ligne`
                                  : `الشقة #${u.lotNumber ?? '-'} · متصل`}
                              </p>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleOpen(false);
                      onOpenInbox();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#0F766E] bg-teal-50 hover:bg-teal-100 rounded-xl cursor-pointer"
                  >
                    <Inbox className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'fr'
                        ? `Messages privés${unreadInboxCount > 0 ? ` (${unreadInboxCount})` : ''}`
                        : `الرسائل الخاصة${unreadInboxCount > 0 ? ` (${unreadInboxCount})` : ''}`}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Collapsed / Toggle Bubble + Live Message Preview */}
        <div className="flex items-end gap-2.5">
          {!open && livePreview && (
            <div className="max-w-[260px] bg-white border border-slate-200 rounded-2xl rounded-ee-sm shadow-xl p-2.5 flex items-start gap-2">
              <button
                type="button"
                onClick={() => {
                  setTab('messages');
                  setLivePreview(null);
                  onToggleOpen(true);
                }}
                className="flex-1 min-w-0 text-start cursor-pointer"
              >
                <p className="text-[11px] font-bold text-[#0F766E] truncate">
                  {livePreview.senderName}
                  {livePreview.lotNumber ? ` · #${livePreview.lotNumber}` : ''}
                </p>
                <p className="text-xs text-slate-700 line-clamp-2 leading-snug">
                  {livePreview.text || (lang === 'fr' ? 'Photo partagée' : 'صورة مرفقة')}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setLivePreview(null)}
                aria-label={lang === 'fr' ? 'Fermer' : 'إغلاق'}
                className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onPointerDown={handleBubblePointerDown}
            onPointerUp={clearLongPress}
            onPointerLeave={clearLongPress}
            onPointerCancel={clearLongPress}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => {
              if (longPressTriggeredRef.current) {
                longPressTriggeredRef.current = false;
                return;
              }
              setLivePreview(null);
              onToggleOpen(!open);
            }}
            aria-label={lang === 'fr' ? 'Ouvrir la discussion des voisins' : 'فتح محادثة الجيران'}
            title={
              lang === 'fr'
                ? `Discussion des voisins (${onlineNeighborsCount} en ligne) · Appui long pour fermer`
                : `محادثة الجيران (${onlineNeighborsCount} متصل) · اضغط مطولاً للإغلاق`
            }
            className="relative h-14 min-w-[56px] px-4 sm:px-5 rounded-full bg-[#0F766E] hover:bg-[#0D625B] active:scale-95 text-white shadow-xl ring-2 ring-white flex items-center justify-center gap-2 transition-transform duration-150 hover:scale-105 cursor-pointer shrink-0 select-none touch-none"
          >
            {open ? <X className="w-6 h-6 shrink-0" /> : <MessageCircle className="w-6 h-6 shrink-0" />}
            {!open && (
              <span className="hidden sm:inline text-sm font-semibold whitespace-nowrap">
                {lang === 'fr' ? 'Discussion' : 'المحادثة'}
              </span>
            )}

            {!open && badgeCount > 0 && (
              <span className="absolute -top-1.5 -end-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center tabular-nums border-2 border-white">
                {badgeCount > 9 ? '9+' : badgeCount}
              </span>
            )}

            {!open && badgeCount === 0 && onlineNeighborsCount > 0 && (
              <span className="absolute -top-1.5 -end-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center tabular-nums border-2 border-white">
                {onlineNeighborsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Image Lightbox */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            aria-label={lang === 'fr' ? 'Fermer' : 'إغلاق'}
            className="absolute top-4 end-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImage}
            alt=""
            referrerPolicy="no-referrer"
            className="max-h-[85vh] max-w-[92vw] rounded-xl object-contain"
          />
        </div>
      )}
    </>,
    portalTarget
  );
}
