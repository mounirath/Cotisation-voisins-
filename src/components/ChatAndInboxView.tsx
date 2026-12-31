import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Image as ImageIcon,
  Inbox,
  Link2,
  MessageSquare,
  RefreshCw,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../services/apiClient';
import type { LangCode } from '../types/condo';
import {
  safeRenderUrl,
  type ChatAttachment,
  type InboxContact,
  type OnlineUser,
  type PortalChatMessage,
  type PortalInboxMessage,
  type PortalUser,
} from '../types/portal';

interface ChatAndInboxViewProps {
  currentUser: PortalUser;
  lang: LangCode;
  mode: 'chat' | 'inbox';
  chatMessages: PortalChatMessage[];
  inboxMessages: PortalInboxMessage[];
  contacts: InboxContact[];
  onlineUsers: OnlineUser[];
  onChatSent: (msg: PortalChatMessage) => void;
  onChatDeleted: (id: string) => void;
  onInboxSent: (msg: PortalInboxMessage) => void;
  onInboxMarkedRead: (partnerId: string) => void;
  onRefreshInbox?: () => Promise<void>;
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

function AttachmentComposer({
  attachment,
  onChange,
  lang,
}: {
  attachment: ChatAttachment | null;
  onChange: (att: ChatAttachment | null) => void;
  lang: LangCode;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setErr(null);
    try {
      const res = await api.uploadImage(file);
      onChange({ type: 'image', url: res.url, label: file.name });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Erreur upload image');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      {err && <p className="text-xs text-red-700">{err}</p>}

      {attachment && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {attachment.type === 'image' ? (
              <img
                src={safeRenderUrl(attachment.url)}
                alt=""
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <Link2 className="w-4 h-4 text-[#0F766E] shrink-0" />
            )}
            <span className="truncate text-slate-700">
              {attachment.label || attachment.url}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
            aria-label="Retirer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {linkOpen && (
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center gap-2">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://..."
            dir="ltr"
            className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          />
          <input
            type="text"
            value={linkLabel}
            onChange={(e) => setLinkLabel(e.target.value)}
            placeholder={lang === 'fr' ? 'Titre (optionnel)' : 'العنوان (اختياري)'}
            className="flex-1 min-w-[120px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          />
          <button
            type="button"
            onClick={() => {
              const safe = safeRenderUrl(linkUrl);
              if (!safe) {
                setErr(lang === 'fr' ? 'Lien http/https invalide.' : 'رابط غير صالح.');
                return;
              }
              setErr(null);
              onChange({ type: 'link', url: safe, label: linkLabel || safe });
              setLinkUrl('');
              setLinkLabel('');
              setLinkOpen(false);
            }}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F766E] rounded-md cursor-pointer"
          >
            {lang === 'fr' ? 'Ajouter' : 'إضافة'}
          </button>
          <button
            type="button"
            onClick={() => setLinkOpen(false)}
            className="px-2 py-1.5 text-xs text-slate-600 cursor-pointer"
          >
            {lang === 'fr' ? 'Annuler' : 'إلغاء'}
          </button>
        </div>
      )}

      <div className="flex items-center gap-2">
        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
          <ImageIcon className="w-3.5 h-3.5" />
          <span>{uploading ? '...' : lang === 'fr' ? 'Photo' : 'صورة'}</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => setLinkOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
        >
          <Link2 className="w-3.5 h-3.5" />
          <span>{lang === 'fr' ? 'Lien' : 'رابط'}</span>
        </button>
      </div>
    </div>
  );
}

function MessageAttachmentView({
  attachment,
  isMine,
  onPreviewImage,
}: {
  attachment?: ChatAttachment | null;
  isMine: boolean;
  onPreviewImage: (url: string) => void;
}) {
  if (!attachment?.url) return null;
  const safe = safeRenderUrl(attachment.url);
  if (!safe) return null;

  if (attachment.type === 'image') {
    return (
      <button
        type="button"
        onClick={() => onPreviewImage(safe)}
        className="block mt-2 rounded-lg overflow-hidden border border-black/10 cursor-pointer max-w-[260px]"
      >
        <img
          src={safe}
          alt={attachment.label || 'Photo'}
          referrerPolicy="no-referrer"
          className="max-h-60 w-auto object-cover"
        />
      </button>
    );
  }
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium break-all ${
        isMine ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-slate-100 text-[#0F766E] hover:bg-slate-200'
      }`}
    >
      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
      <span>{attachment.label || safe}</span>
    </a>
  );
}

export function ChatAndInboxView({
  currentUser,
  lang,
  mode,
  chatMessages,
  inboxMessages,
  contacts,
  onlineUsers,
  onChatSent,
  onChatDeleted,
  onInboxSent,
  onInboxMarkedRead,
  onRefreshInbox,
}: ChatAndInboxViewProps) {
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedContactId, setSelectedContactId] = useState<string>(
    currentUser.role === 'admin' ? (contacts[0]?.id || 'lot_01') : 'admin'
  );
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (contacts.length > 0 && !contacts.some((c) => c.id === selectedContactId)) {
      setSelectedContactId(contacts[0].id);
    }
  }, [contacts, selectedContactId]);

  const activeThread = useMemo(() => {
    if (mode !== 'inbox') return [];
    return inboxMessages
      .filter(
        (m) =>
          (m.senderId === currentUser.id && m.recipientId === selectedContactId) ||
          (m.senderId === selectedContactId && m.recipientId === currentUser.id)
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [mode, inboxMessages, currentUser.id, selectedContactId]);

  const unreadByContact = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of inboxMessages) {
      if (m.recipientId === currentUser.id && !m.read) {
        map.set(m.senderId, (map.get(m.senderId) || 0) + 1);
      }
    }
    return map;
  }, [inboxMessages, currentUser.id]);

  const lastMsgByContact = useMemo(() => {
    const map = new Map<string, PortalInboxMessage>();
    for (const m of inboxMessages) {
      const partnerId = m.senderId === currentUser.id ? m.recipientId : m.senderId;
      const existing = map.get(partnerId);
      if (!existing || m.createdAt > existing.createdAt) {
        map.set(partnerId, m);
      }
    }
    return map;
  }, [inboxMessages, currentUser.id]);

  const sortedContacts = useMemo(() => {
    return [...contacts].sort((a, b) => {
      const ua = unreadByContact.get(a.id) || 0;
      const ub = unreadByContact.get(b.id) || 0;
      if ((ua > 0) !== (ub > 0)) return ub > 0 ? 1 : -1;
      const la = lastMsgByContact.get(a.id)?.createdAt || '';
      const lb = lastMsgByContact.get(b.id)?.createdAt || '';
      if (la !== lb) return lb.localeCompare(la);
      return a.lotNumber - b.lotNumber;
    });
  }, [contacts, unreadByContact, lastMsgByContact]);

  const handleRefresh = async () => {
    if (!onRefreshInbox || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshInbox();
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (mode === 'inbox' && selectedContactId && (unreadByContact.get(selectedContactId) || 0) > 0) {
      void api.markInboxRead(selectedContactId).then(
        () => onInboxMarkedRead(selectedContactId),
        () => {}
      );
    }
  }, [mode, selectedContactId, unreadByContact, onInboxMarkedRead]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length, activeThread.length, mode, selectedContactId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !attachment) return;
    if (mode === 'inbox' && !selectedContactId) return;
    setSending(true);
    setSendError(null);
    try {
      if (mode === 'chat') {
        const msg = await api.sendChat(text.trim(), attachment);
        onChatSent(msg);
      } else {
        const msg = await api.sendInbox(selectedContactId, text.trim(), attachment);
        onInboxSent(msg);
      }
      setText('');
      setAttachment(null);
    } catch (error) {
      setSendError(
        error instanceof Error
          ? error.message
          : lang === 'fr'
          ? 'Impossible d’envoyer le message.'
          : 'تعذر إرسال الرسالة.'
      );
    } finally {
      setSending(false);
    }
  };

  if (mode === 'chat') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 mb-1">
              {lang === 'fr'
                ? 'Salon instantané des voisins — partagez messages, photos et liens utiles'
                : 'محادثة فورية بين الجيران — شارك الرسائل والصور والروابط'}
            </p>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {lang === 'fr' ? 'Discussion des voisins' : 'محادثة الجيران'}
            </h1>
          </div>
          <div className="inline-flex items-center gap-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-1.5 tabular-nums">
            <Users className="w-3.5 h-3.5 text-emerald-700" />
            <span>
              {onlineUsers.length} {lang === 'fr' ? 'en ligne' : 'متصل الآن'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl flex flex-col h-[calc(100vh-230px)] min-h-[460px]">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 clean-scroll">
            {chatMessages.map((m) => {
              const isMine = m.senderId === currentUser.id;
              return (
                <div
                  key={m.messageId}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 mb-1 px-1">
                    <span className="font-semibold text-slate-700">
                      {m.senderRole === 'admin'
                        ? lang === 'fr' ? 'Administration' : 'الإدارة'
                        : m.senderName}
                    </span>
                    <span className="tabular-nums">
                      {new Date(m.createdAt).toLocaleTimeString('fr-FR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {currentUser.role === 'admin' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteChat(m.messageId);
                          onChatDeleted(m.messageId);
                        }}
                        className="text-slate-400 hover:text-red-700 cursor-pointer"
                        aria-label="Supprimer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div
                    className={`max-w-[82%] sm:max-w-[68%] rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      isMine
                        ? 'bg-[#0F766E] text-white'
                        : m.senderRole === 'admin'
                        ? 'bg-teal-50 border border-teal-200 text-slate-900'
                        : 'bg-slate-100 text-slate-900'
                    }`}
                  >
                    {renderMessageText(m.text)}
                    <MessageAttachmentView
                      attachment={m.attachment}
                      isMine={isMine}
                      onPreviewImage={setPreviewImage}
                    />
                  </div>
                </div>
              );
            })}
            {chatMessages.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-sm text-slate-500">
                <MessageSquare className="w-6 h-6 mb-2 text-slate-400" />
                {lang === 'fr' ? 'Démarrez la discussion avec vos voisins.' : 'ابدأ المحادثة مع جيرانك.'}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSend} className="p-4 border-t border-slate-200 space-y-2.5">
            {sendError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {sendError}
              </p>
            )}
            <AttachmentComposer attachment={attachment} onChange={setAttachment} lang={lang} />
            <div className="flex items-center gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  lang === 'fr'
                    ? 'Écrire un message ou coller un lien https://...'
                    : 'اكتب رسالة أو الصق رابطاً...'
                }
                className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
              <button
                type="submit"
                disabled={sending || (!text.trim() && !attachment)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-50 rounded-lg cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{lang === 'fr' ? 'Envoyer' : 'إرسال'}</span>
              </button>
            </div>
          </form>
        </div>

        {previewImage && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
            onClick={() => setPreviewImage(null)}
          >
            <img
              src={previewImage}
              alt=""
              referrerPolicy="no-referrer"
              className="max-h-[90vh] max-w-[90vw] rounded-xl object-contain"
            />
          </div>
        )}
      </div>
    );
  }

  // PRIVATE INBOX MODE
  const selectedContact = contacts.find((c) => c.id === selectedContactId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500 mb-1">
            {lang === 'fr'
              ? 'Messagerie privée par voisin avec partage de photos et liens'
              : 'رسائل خاصة لكل جار مع إمكانية إرسال الصور والروابط'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {lang === 'fr' ? 'Boîte de réception' : 'صندوق الرسائل'}
          </h1>
        </div>
        {onRefreshInbox && (
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{lang === 'fr' ? 'Actualiser' : 'تحديث'}</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl grid md:grid-cols-12 overflow-hidden h-[calc(100vh-230px)] min-h-[480px]">
        {/* Contacts sidebar */}
        <aside className="md:col-span-4 border-b md:border-b-0 md:border-e border-slate-200 overflow-y-auto clean-scroll max-h-56 md:max-h-none">
          {sortedContacts.map((c) => {
            const unread = unreadByContact.get(c.id) || 0;
            const last = lastMsgByContact.get(c.id);
            const active = c.id === selectedContactId;
            const preview = last
              ? last.text.trim()
                ? last.text.trim()
                : last.attachment?.type === 'image'
                ? lang === 'fr' ? 'Photo' : 'صورة'
                : last.attachment?.type === 'link'
                ? lang === 'fr' ? 'Lien' : 'رابط'
                : ''
              : '';
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedContactId(c.id)}
                className={`w-full px-4 py-3 text-start flex items-center justify-between gap-2 border-b border-slate-100 transition-colors cursor-pointer ${
                  active ? 'bg-teal-50 text-[#0F766E]' : 'hover:bg-slate-50 text-slate-800'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <span className="block text-sm font-medium truncate">{c.label}</span>
                  {preview && (
                    <span
                      className={`block text-[11px] truncate mt-0.5 ${
                        unread > 0 ? 'font-semibold text-slate-800' : 'text-slate-500'
                      }`}
                    >
                      {preview}
                    </span>
                  )}
                </div>
                {unread > 0 && (
                  <span className="text-xs font-semibold tabular-nums text-white bg-amber-600 rounded-full px-2 py-0.5 shrink-0">
                    {unread}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Thread panel */}
        <div className="md:col-span-8 flex flex-col min-h-0">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2 shrink-0">
            <Inbox className="w-4 h-4 text-[#0F766E]" />
            <span className="text-sm font-semibold text-slate-900 truncate">
              {selectedContact?.label || '—'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 clean-scroll">
            {activeThread.map((m) => {
              const isMine = m.senderId === currentUser.id;
              return (
                <div key={m.messageId} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                  <span className="text-[11px] text-slate-400 mb-1 px-1 tabular-nums">
                    {new Date(m.createdAt).toLocaleString('fr-FR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <div
                    className={`max-w-[82%] rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      isMine ? 'bg-[#0F766E] text-white' : 'bg-slate-100 text-slate-900'
                    }`}
                  >
                    {renderMessageText(m.text)}
                    <MessageAttachmentView
                      attachment={m.attachment}
                      isMine={isMine}
                      onPreviewImage={setPreviewImage}
                    />
                  </div>
                </div>
              );
            })}
            {activeThread.length === 0 && (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                {lang === 'fr' ? 'Aucun message dans cette conversation.' : 'لا توجد رسائل بعد في هذه المحادثة.'}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSend} className="p-4 border-t border-slate-200 space-y-2.5 shrink-0">
            {sendError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {sendError}
              </p>
            )}
            <AttachmentComposer attachment={attachment} onChange={setAttachment} lang={lang} />
            <div className="flex items-center gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  lang === 'fr' ? 'Votre message privé...' : 'رسالتك الخاصة...'
                }
                className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              />
              <button
                type="submit"
                disabled={sending || (!text.trim() && !attachment)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-50 rounded-lg cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{lang === 'fr' ? 'Envoyer' : 'إرسال'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <img
            src={previewImage}
            alt=""
            referrerPolicy="no-referrer"
            className="max-h-[90vh] max-w-[90vw] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
