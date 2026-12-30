import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { api } from '../services/apiClient';
import type { LangCode } from '../types/condo';

export function AdminCredentialsCard({
  currentUsername,
  envOverrideActive,
  lang,
  onUpdated,
}: {
  currentUsername: string;
  envOverrideActive: boolean;
  lang: LangCode;
  onUpdated: (newUsername: string) => void;
}) {
  const [newUsername, setNewUsername] = useState(currentUsername || 'admin54');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex items-center gap-2 mb-4">
        <KeyRound className="w-4 h-4 text-[#0F766E]" />
        <h2 className="text-base font-semibold text-slate-900">
          {lang === 'fr' ? 'Identifiants Administrateur' : 'بيانات دخول الإدارة'}
        </h2>
      </div>

      {envOverrideActive ? (
        <p className="text-xs text-slate-600 leading-relaxed">
          {lang === 'fr'
            ? 'Les identifiants administrateur sont actuellement gérés par les variables d’environnement serveur (ADMIN_USERNAME / ADMIN_PASSWORD).'
            : 'تُدار بيانات دخول الإدارة حالياً عبر متغيرات البيئة في الخادم.'}
        </p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMsg(null);
            try {
              const res = await api.updateAdminCredentials(currentPassword, newUsername, newPassword);
              setCurrentPassword('');
              setNewPassword('');
              onUpdated(res.username);
              setMsg({
                type: 'ok',
                text: lang === 'fr' ? 'Identifiants modifiés avec succès.' : 'تم تحديث بيانات الدخول بنجاح.',
              });
            } catch (err) {
              setMsg({
                type: 'err',
                text: err instanceof Error ? err.message : 'Erreur',
              });
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4"
        >
          <div className="grid sm:grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Nouvel identifiant' : 'اسم المستخدم الجديد'}
              <input
                required
                dir="ltr"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Mot de passe actuel *' : 'كلمة المرور الحالية *'}
              <input
                required
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {lang === 'fr' ? 'Nouveau mot de passe (optionnel)' : 'كلمة المرور الجديدة (اختياري)'}
              <input
                type="password"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {msg ? (
              <span className={`text-xs font-medium ${msg.type === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>
                {msg.text}
              </span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {busy ? '...' : lang === 'fr' ? 'Mettre à jour' : 'تحديث'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
