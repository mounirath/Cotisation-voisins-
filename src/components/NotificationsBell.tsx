import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Inbox,
  Megaphone,
  MessageCircle,
  Trash2,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import type { LangCode } from '../types/condo';
import type { AppNotification, AppNotificationKind } from '../hooks/useNotifications';

interface NotificationsBellProps {
  lang: LangCode;
  notifications: AppNotification[];
  unreadCount: number;
  permission: NotificationPermission | 'unsupported';
  soundEnabled: boolean;
  align?: 'start' | 'end';
  onRequestPermission: () => Promise<NotificationPermission | 'unsupported'>;
  onToggleSound: () => void;
  onSelect: (notification: AppNotification) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
}

function formatRelativeTime(iso: string, lang: LangCode): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return lang === 'fr' ? 'À l’instant' : 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'fr' ? `Il y a ${diffMin} min` : `قبل ${diffMin} د`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'fr' ? `Il y a ${diffHr} h` : `قبل ${diffHr} س`;
  const diffDay = Math.floor(diffHr / 24);
  return lang === 'fr' ? `Il y a ${diffDay} j` : `قبل ${diffDay} ي`;
}

function getKindIcon(kind: AppNotificationKind) {
  switch (kind) {
    case 'chat':
      return { Icon: MessageCircle, cls: 'bg-teal-50 text-[#0F766E]' };
    case 'inbox':
      return { Icon: Inbox, cls: 'bg-sky-50 text-sky-700' };
    case 'announcement':
      return { Icon: Megaphone, cls: 'bg-amber-50 text-amber-700' };
    case 'cotisation':
      return { Icon: Wallet, cls: 'bg-emerald-50 text-emerald-700' };
    default:
      return { Icon: Bell, cls: 'bg-slate-100 text-slate-700' };
  }
}

export function NotificationsBell({
  lang,
  notifications,
  unreadCount,
  permission,
  soundEnabled,
  align = 'end',
  onRequestPermission,
  onToggleSound,
  onSelect,
  onMarkAllRead,
  onClearAll,
}: NotificationsBellProps) {
  const [open, setOpen] = useState(false);
  const [, setBridgeTick] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const BellIcon = unreadCount > 0 ? BellRing : Bell;

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={lang === 'fr' ? 'Notifications' : 'الإشعارات'}
        title={lang === 'fr' ? 'Notifications' : 'الإشعارات'}
        className={`relative p-2 rounded-lg transition-colors cursor-pointer ${
          open
            ? 'bg-teal-50 text-[#0F766E]'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <BellIcon className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute top-0.5 end-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums border-2 border-white leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className={`fixed sm:absolute top-14 sm:top-full sm:mt-2 inset-x-3 sm:inset-x-auto ${
            align === 'start' ? 'sm:start-0' : 'sm:end-0'
          } sm:w-[340px] max-h-[72vh] bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 flex flex-col overflow-hidden`}
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'fr' ? 'Notifications' : 'الإشعارات'}
              </h3>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {unreadCount > 0
                  ? lang === 'fr'
                    ? `${unreadCount} non lue${unreadCount > 1 ? 's' : ''}`
                    : `${unreadCount} غير مقروءة`
                  : lang === 'fr'
                  ? 'Tout est à jour'
                  : 'كل شيء مقروء'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleSound}
                title={
                  soundEnabled
                    ? lang === 'fr'
                      ? 'Couper le son'
                      : 'كتم الصوت'
                    : lang === 'fr'
                    ? 'Activer le son'
                    : 'تفعيل الصوت'
                }
                aria-label={lang === 'fr' ? 'Son' : 'الصوت'}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  soundEnabled
                    ? 'text-[#0F766E] bg-teal-50 hover:bg-teal-100'
                    : 'text-slate-400 hover:bg-slate-100'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  title={lang === 'fr' ? 'Tout marquer comme lu' : 'تحديد الكل كمقروء'}
                  aria-label={lang === 'fr' ? 'Tout marquer comme lu' : 'تحديد الكل كمقروء'}
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4" />
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  title={lang === 'fr' ? 'Effacer' : 'مسح الكل'}
                  aria-label={lang === 'fr' ? 'Effacer' : 'مسح الكل'}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Browser push permission strip */}
          {permission === 'default' && (
            <div className="px-4 py-2.5 bg-teal-50 border-b border-teal-100 flex items-center justify-between gap-2 shrink-0">
              <p className="text-[11px] text-teal-900 leading-snug">
                {lang === 'fr'
                  ? 'Recevoir les alertes même en arrière-plan'
                  : 'استلم التنبيهات حتى في الخلفية'}
              </p>
              <button
                type="button"
                onClick={() => void onRequestPermission()}
                className="px-2.5 py-1 text-[11px] font-semibold bg-[#0F766E] hover:bg-[#0D625B] text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                {lang === 'fr' ? 'Activer' : 'تفعيل'}
              </button>
            </div>
          )}

          {permission === 'denied' && (
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-[11px] text-slate-600 shrink-0">
              <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                {lang === 'fr'
                  ? 'Notifications navigateur bloquées dans les réglages du site.'
                  : 'إشعارات المتصفح محظورة في إعدادات الموقع.'}
              </span>
            </div>
          )}

          {typeof window !== 'undefined' &&
            (window as unknown as {
              ResidenceBubble?: {
                isEnabled?: () => boolean;
                canDrawOverlays?: () => boolean;
                setEnabled?: (v: boolean) => void;
                openOverlaySettings?: () => void;
              };
            }).ResidenceBubble && (
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <p className="text-[11px] text-slate-700 leading-snug">
                  {lang === 'fr'
                    ? 'Bulle flottante sur l’écran Android'
                    : 'فقاعة المحادثة العائمة على الشاشة'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const bridge = (
                      window as unknown as {
                        ResidenceBubble?: {
                          isEnabled?: () => boolean;
                          canDrawOverlays?: () => boolean;
                          setEnabled?: (v: boolean) => void;
                          openOverlaySettings?: () => void;
                        };
                      }
                    ).ResidenceBubble;
                    if (!bridge) return;
                    if (bridge.canDrawOverlays && !bridge.canDrawOverlays()) {
                      bridge.openOverlaySettings?.();
                      return;
                    }
                    const next = !(bridge.isEnabled?.() ?? false);
                    bridge.setEnabled?.(next);
                    setBridgeTick((n) => n + 1);
                  }}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#0F766E] hover:bg-[#0D625B] text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {(() => {
                    const bridge = (
                      window as unknown as {
                        ResidenceBubble?: {
                          isEnabled?: () => boolean;
                          canDrawOverlays?: () => boolean;
                        };
                      }
                    ).ResidenceBubble;
                    if (bridge?.canDrawOverlays && !bridge.canDrawOverlays()) {
                      return lang === 'fr' ? 'Autoriser' : 'السماح';
                    }
                    return bridge?.isEnabled?.()
                      ? lang === 'fr'
                        ? 'Activée'
                        : 'مفعّلة'
                      : lang === 'fr'
                      ? 'Activer'
                      : 'تفعيل';
                  })()}
                </button>
              </div>
            )}

          {/* List */}
          <div className="flex-1 overflow-y-auto clean-scroll divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2">
                <Bell className="w-7 h-7 mx-auto text-slate-300" />
                <p className="text-xs text-slate-500">
                  {lang === 'fr'
                    ? 'Aucune notification pour le moment.'
                    : 'لا توجد إشعارات حالياً.'}
                </p>
              </div>
            ) : (
              notifications.map((n) => {
                const { Icon, cls } = getKindIcon(n.kind);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onSelect(n);
                      setOpen(false);
                    }}
                    className={`w-full text-start px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      n.read ? 'bg-white hover:bg-slate-50' : 'bg-teal-50/45 hover:bg-teal-50/80'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${cls}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 truncate">{n.title}</p>
                        {!n.read && (
                          <span className="w-2 h-2 rounded-full bg-[#0F766E] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2 leading-snug">{n.body}</p>
                      <p className="text-[10px] text-slate-400 tabular-nums">
                        {formatRelativeTime(n.createdAt, lang)}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
