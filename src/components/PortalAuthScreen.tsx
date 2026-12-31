import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  MessageSquare,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { ApiError, api } from '../services/apiClient';
import type { LangCode } from '../types/condo';
import type { PortalUser } from '../types/portal';
import { PWAInstallButton } from './PWAInstallButton';

const HERO_IMAGE = '/assets/aistudio/image_d1caa98a-00ae-4c79-864a-8a75f984e09c_ad459900.jpg';

interface PortalAuthScreenProps {
  lang: LangCode;
  condoName: string;
  heroImageUrl?: string;
  adminSetupRequired: boolean;
  onToggleLang: () => void;
  onAuthenticated: (token: string, user: PortalUser) => void;
}

const FIREBASE_AUTH_PROVIDERS_URL =
  'https://console.firebase.google.com/project/elegant-impulse-s53bd/authentication/providers';

export function PortalAuthScreen({
  lang,
  condoName,
  heroImageUrl,
  adminSetupRequired,
  onToggleLang,
  onAuthenticated,
}: PortalAuthScreenProps) {
  const [roleTab, setRoleTab] = useState<'tenant' | 'admin'>('tenant');
  const [tenantMode, setTenantMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [activeHeroSrc, setActiveHeroSrc] = useState<string>(heroImageUrl?.trim() || HERO_IMAGE);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setActiveHeroSrc(heroImageUrl?.trim() || HERO_IMAGE);
    setImgFailed(false);
  }, [heroImageUrl]);

  // Admin state (non-secret username suggestion only; password is never hardcoded)
  const [adminUsername, setAdminUsername] = useState('admin54');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState('');
  const [showAdminPwd, setShowAdminPwd] = useState(false);
  const [showAdminConfirmPwd, setShowAdminConfirmPwd] = useState(false);

  // Tenant state
  const [lotNumber, setLotNumber] = useState(1);
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [tenantAccessKey, setTenantAccessKey] = useState('');
  const [tenantPassword, setTenantPassword] = useState('');
  const [showTenantPwd, setShowTenantPwd] = useState(false);

  // Forgot-password state
  const [forgotContact, setForgotContact] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotSent, setForgotSent] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (adminSetupRequired && adminPassword !== adminPasswordConfirm) {
      setError(
        lang === 'fr'
          ? 'Les deux mots de passe ne correspondent pas.'
          : 'كلمتا المرور غير متطابقتين.'
      );
      return;
    }
    setBusy(true);
    try {
      const res = adminSetupRequired
        ? await api.adminSetup(adminUsername, adminPassword)
        : await api.adminLogin(adminUsername, adminPassword);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      if (err instanceof Error && err.message === 'FIREBASE_EMAIL_DISABLED') {
        setError('FIREBASE_EMAIL_DISABLED');
      } else if (err instanceof ApiError && err.isBackendMissing) {
        setError(
          lang === 'fr'
            ? `Connexion temporairement indisponible sur ${window.location.hostname}. Réessayez dans un instant.`
            : `تعذر الاتصال مؤقتاً على ${window.location.hostname}.`
        );
      } else {
        setError(err instanceof Error ? err.message : 'Erreur de connexion.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTenantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (tenantMode === 'forgot') {
      const contact = forgotContact.trim();
      if (contact.length < 3) {
        setError(
          lang === 'fr'
            ? 'Veuillez indiquer votre nom ou numéro de téléphone.'
            : 'يرجى إدخال اسمك أو رقم هاتفك.'
        );
        return;
      }
      setBusy(true);
      try {
        await api.requestPasswordReset({
          lotNumber,
          contact,
          note: forgotNote.trim(),
        });
        setForgotSent(true);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : lang === 'fr'
            ? 'Impossible d’envoyer la demande.'
            : 'تعذر إرسال الطلب.'
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      const res =
        tenantMode === 'register'
          ? await api.tenantRegister({
              lotNumber,
              fullName: tenantName,
              phone: tenantPhone,
              accessKey: tenantAccessKey,
              password: tenantPassword,
            })
          : await api.tenantLogin(lotNumber, tenantPassword);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      if (err instanceof Error && err.message === 'FIREBASE_EMAIL_DISABLED') {
        setError('FIREBASE_EMAIL_DISABLED');
      } else if (err instanceof ApiError && err.isBackendMissing) {
        setError(
          lang === 'fr'
            ? `Connexion temporairement indisponible sur ${window.location.hostname}. Réessayez dans un instant.`
            : `تعذر الاتصال مؤقتاً على ${window.location.hostname}.`
        );
      } else {
        setError(err instanceof Error ? err.message : 'Erreur de connexion.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-slate-900 flex flex-col">
      <header className="h-16 bg-white border-b border-slate-200 px-6 lg:px-10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <img
            src="/assets/aistudio/1798732418279_74a01c28.png"
            alt={condoName || 'Résidence Bâtiment 54'}
            className="w-10 h-10 object-contain shrink-0"
          />
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            {condoName || 'Résidence Bâtiment 54'}
          </span>
        </div>

        <div className="hidden md:flex items-center gap-5 text-sm text-slate-600">
          <span>40 Lots</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>{lang === 'fr' ? 'Travaux & Dépenses' : 'الأشغال والمصاريف'}</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>{lang === 'fr' ? 'Discussion en direct' : 'محادثة مباشرة'}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton lang={lang} compact />
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            {lang === 'fr' ? 'العربية' : 'Français'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-14 grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        {/* Hero Column */}
        <section className="lg:col-span-7 relative rounded-2xl overflow-hidden bg-slate-900 min-h-[340px] lg:min-h-[540px] border border-slate-200">
          {!imgFailed ? (
            <img
              src={activeHeroSrc}
              alt={condoName || 'Résidence Bâtiment 54'}
              referrerPolicy="no-referrer"
              onError={() => {
                if (activeHeroSrc !== HERO_IMAGE) {
                  setActiveHeroSrc(HERO_IMAGE);
                } else {
                  setImgFailed(true);
                }
              }}
              className="absolute inset-0 w-full h-full object-cover object-[center_20%]"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-teal-900 to-slate-900" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/20" />

          <div className="relative z-10 h-full flex flex-col justify-end p-6 sm:p-8 lg:p-12 text-white">
            <p className="text-xs font-medium text-teal-200 mb-3 tracking-wide">
              {lang === 'fr'
                ? 'Copropriété transparente — 40 voisins (#1 à #40)'
                : 'إقامة شفافة — 40 جاراً (#1 إلى #40)'}
            </p>
            <h1 className="text-3xl lg:text-5xl font-bold leading-tight mb-4 max-w-2xl [text-wrap:balance]">
              {lang === 'fr'
                ? 'Pour plus de transparence — Gestion des travaux, cotisations et vie du bâtiment'
                : 'لمزيد من الشفافية — تسيير الأشغال والاشتراكات والتواصل بين الجيران'}
            </h1>
            <p className="text-sm lg:text-base text-slate-200 leading-relaxed max-w-xl mb-8">
              {lang === 'fr'
                ? 'Suivez les dépenses accomplies et les futurs travaux prévus, consultez les annonces utiles et échangez instantanément entre voisins avec photos et liens.'
                : 'تابع المصاريف المنجزة والأشغال المستقبلية المبرمجة، واطلع على الإعلانات الهامة وتواصل فوراً مع جيرانك مع مشاركة الصور والروابط.'}
            </p>

            <div className="grid sm:grid-cols-3 gap-4 border-t border-white/20 pt-6">
              <div className="flex items-start gap-2.5">
                <Wrench className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
                <span className="text-xs lg:text-sm text-white/95">
                  {lang === 'fr' ? 'Travaux accomplis & futurs prévus' : 'الأشغال المنجزة والمستقبلية'}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <MessageSquare className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
                <span className="text-xs lg:text-sm text-white/95">
                  {lang === 'fr' ? 'Chat temps réel & boîte privée' : 'محادثة فورية وبريد خاص'}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
                <span className="text-xs lg:text-sm text-white/95">
                  {lang === 'fr' ? 'Sessions Admin & Locataire sécurisées' : 'جلسات آمنة للمسير والسكان'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Auth Form Column */}
        <section className="lg:col-span-5 flex flex-col justify-center">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
            {/* Role Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-6">
              <button
                type="button"
                onClick={() => {
                  setRoleTab('tenant');
                  setError(null);
                }}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  roleTab === 'tenant'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-4 h-4" />
                {lang === 'fr' ? 'Session Locataire' : 'حساب الساكن'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleTab('admin');
                  setError(null);
                }}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  roleTab === 'admin'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-4 h-4" />
                {lang === 'fr' ? 'Session Admin' : 'حساب الإدارة'}
              </button>
            </div>

            {error === 'FIREBASE_EMAIL_DISABLED' ? (
              <div className="mb-5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="font-semibold">
                    {lang === 'fr'
                      ? 'Activez la connexion E-mail/Mot de passe dans Firebase (1 clic)'
                      : 'فعّل خيار البريد وكلمة المرور في Firebase (نقرة واحدة)'}
                  </p>
                  <p>
                    {lang === 'fr'
                      ? 'Pour faire fonctionner les sessions Admin54 et Locataire directement sur Vercel sans erreur 404, activez le fournisseur « Adresse e-mail/Mot de passe » :'
                      : 'لتشغيل حساب Admin54 وحسابات السكان مباشرة على Vercel، فعّل خيار Email/Password في Firebase:'}
                  </p>
                  <a
                    href={FIREBASE_AUTH_PROVIDERS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block font-semibold text-[#0F766E] underline"
                  >
                    {lang === 'fr'
                      ? 'Ouvrir Firebase Authentication →'
                      : 'فتح إعدادات Firebase Authentication ←'}
                  </a>
                </div>
              </div>
            ) : error ? (
              <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
                {error}
              </div>
            ) : null}

            {roleTab === 'admin' ? (
              <form onSubmit={handleAdminSubmit} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {adminSetupRequired
                      ? lang === 'fr'
                        ? 'Configurer l’accès Administrateur'
                        : 'تهيئة حساب الإدارة'
                      : lang === 'fr'
                      ? 'Connexion Administration'
                      : 'دخول الإدارة'}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    {adminSetupRequired
                      ? lang === 'fr'
                        ? 'Première ouverture : définissez le mot de passe sécurisé pour votre session administrateur (modifiable ensuite dans les paramètres).'
                        : 'التهيئة الأولى: حدد كلمة المرور الآمنة لحساب الإدارة (قابلة للتعديل لاحقاً من الإعدادات).'
                      : lang === 'fr'
                      ? 'Connectez-vous avec votre identifiant administrateur (modifiable dans les paramètres).'
                      : 'قم بتسجيل الدخول باسم المستخدم وكلمة المرور الخاصة بالإدارة.'}
                  </p>
                </div>

                <label className="block text-xs font-medium text-slate-700">
                  {lang === 'fr' ? 'Identifiant' : 'اسم المستخدم'}
                  <input
                    required
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    autoComplete="username"
                    dir="ltr"
                    className="mt-1 w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </label>

                <div className="space-y-1">
                  <label htmlFor="admin-password-input" className="block text-xs font-medium text-slate-700">
                    {lang === 'fr' ? 'Mot de passe' : 'كلمة المرور'}
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password-input"
                      required
                      type={showAdminPwd ? 'text' : 'password'}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      autoComplete={adminSetupRequired ? 'new-password' : 'current-password'}
                      className="w-full pe-10 ps-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPwd((v) => !v)}
                      aria-label={
                        showAdminPwd
                          ? lang === 'fr' ? 'Masquer le mot de passe' : 'إخفاء كلمة المرور'
                          : lang === 'fr' ? 'Afficher le mot de passe' : 'إظهار كلمة المرور'
                      }
                      className="absolute inset-y-0 end-0 px-3 text-slate-400 hover:text-slate-700 cursor-pointer flex items-center"
                    >
                      {showAdminPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {adminSetupRequired && (
                  <div className="space-y-1">
                    <label htmlFor="admin-password-confirm" className="block text-xs font-medium text-slate-700">
                      {lang === 'fr' ? 'Confirmer le mot de passe' : 'تأكيد كلمة المرور'}
                    </label>
                    <div className="relative">
                      <input
                        id="admin-password-confirm"
                        required
                        type={showAdminConfirmPwd ? 'text' : 'password'}
                        value={adminPasswordConfirm}
                        onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                        autoComplete="new-password"
                        className="w-full pe-10 ps-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminConfirmPwd((v) => !v)}
                        aria-label={
                          showAdminConfirmPwd
                            ? lang === 'fr' ? 'Masquer le mot de passe' : 'إخفاء كلمة المرور'
                            : lang === 'fr' ? 'Afficher le mot de passe' : 'إظهار كلمة المرور'
                        }
                        className="absolute inset-y-0 end-0 px-3 text-slate-400 hover:text-slate-700 cursor-pointer flex items-center"
                      >
                        {showAdminConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  {busy
                    ? '...'
                    : adminSetupRequired
                    ? lang === 'fr' ? 'Activer et se connecter' : 'تفعيل والدخول'
                    : lang === 'fr' ? 'Ouvrir la session Admin' : 'دخول الإدارة'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleTenantSubmit} className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">
                      {tenantMode === 'login'
                        ? lang === 'fr' ? 'Connexion Locataire' : 'دخول الساكن'
                        : tenantMode === 'forgot'
                        ? lang === 'fr' ? 'Mot de passe oublié' : 'نسيت كلمة المرور'
                        : lang === 'fr' ? 'Activer mon lot (#1–#40)' : 'تفعيل شقتي (#1–#40)'}
                    </h2>
                    <p className="text-xs text-slate-600 mt-1">
                      {tenantMode === 'login'
                        ? lang === 'fr'
                          ? 'Connectez-vous avec votre numéro de lot et le mot de passe remis par l’administration.'
                          : 'سجّل الدخول برقم الشقة وكلمة المرور المسلّمة من الإدارة.'
                        : tenantMode === 'forgot'
                        ? lang === 'fr'
                          ? 'Envoyez une demande de récupération : l’administration vous transmettra un nouveau mot de passe.'
                          : 'أرسل طلباً للإدارة لاستعادة كلمة مرور جديدة لشقتك.'
                        : lang === 'fr'
                        ? 'Accédez aux travaux accomplis, futurs travaux, annonces et discussion.'
                        : 'اطلع على الأشغال المنجزة والمستقبلية والإعلانات والمحادثة.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setTenantMode('login');
                      setForgotSent(false);
                      setError(null);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      tenantMode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {lang === 'fr' ? 'Se connecter' : 'دخول'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTenantMode('register');
                      setForgotSent(false);
                      setError(null);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      tenantMode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {lang === 'fr' ? 'Activer mon lot' : 'تفعيل حسابي'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTenantMode('forgot');
                      setForgotSent(false);
                      setError(null);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      tenantMode === 'forgot' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {lang === 'fr' ? 'Mot de passe oublié' : 'نسيت كلمة المرور'}
                  </button>
                </div>

                {tenantMode === 'forgot' && forgotSent ? (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3 text-xs text-emerald-900 leading-relaxed">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">
                          {lang === 'fr'
                            ? `Demande enregistrée pour le Lot #${lotNumber}`
                            : `تم تسجيل طلبك للشقة #${lotNumber}`}
                        </p>
                        <p className="mt-1">
                          {lang === 'fr'
                            ? 'L’administration a bien été prévenue et vous transmettra un nouveau mot de passe au contact indiqué (ou en main propre). Si vous avez déjà reçu une nouvelle clé d’accès, utilisez « Activer mon lot ».'
                            : 'تم إبلاغ الإدارة وسترسل لك كلمة مرور جديدة عبر وسيلة الاتصال المسجّلة.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTenantMode('login');
                        setForgotSent(false);
                        setForgotNote('');
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-lg cursor-pointer"
                    >
                      {lang === 'fr' ? 'Retour à la connexion' : 'العودة إلى تسجيل الدخول'}
                    </button>
                  </div>
                ) : (
                  <>
                    <label className="block text-xs font-medium text-slate-700">
                      {lang === 'fr' ? 'Numéro de lot / voisin (1 à 40)' : 'رقم الشقة (1 إلى 40)'}
                      <select
                        value={lotNumber}
                        onChange={(e) => setLotNumber(Number(e.target.value))}
                        className="mt-1 w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600 tabular-nums"
                      >
                        {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {lang === 'fr' ? `Lot #${n}` : `شقة #${n}`}
                          </option>
                        ))}
                      </select>
                    </label>

                    {tenantMode === 'forgot' ? (
                      <div className="space-y-3">
                        <label className="block text-xs font-medium text-slate-700">
                          {lang === 'fr'
                            ? 'Votre nom ou téléphone (pour vérification)'
                            : 'اسمك أو رقم هاتفك (للتحقق)'}
                          <input
                            required
                            minLength={3}
                            maxLength={120}
                            value={forgotContact}
                            onChange={(e) => setForgotContact(e.target.value)}
                            placeholder={lang === 'fr' ? 'Ex. Karim Benali — 0550 XX XX XX' : 'مثال: الاسم ورقم الهاتف'}
                            className="mt-1 w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                          />
                        </label>
                        <label className="block text-xs font-medium text-slate-700">
                          {lang === 'fr' ? 'Message (optionnel)' : 'رسالة للإدارة (اختياري)'}
                          <textarea
                            rows={2}
                            maxLength={300}
                            value={forgotNote}
                            onChange={(e) => setForgotNote(e.target.value)}
                            placeholder={
                              lang === 'fr'
                                ? 'Ex. Mot de passe perdu, merci de me le renvoyer par SMS/WhatsApp.'
                                : 'مثال: فقدت كلمة المرور، يرجى إرسالها لي.'
                            }
                            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                          />
                        </label>
                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
                        >
                          {busy
                            ? '...'
                            : lang === 'fr'
                            ? 'Envoyer la demande à l’administration'
                            : 'إرسال طلب استعادة كلمة المرور'}
                        </button>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          {lang === 'fr'
                            ? 'Astuce : si l’administration vous a déjà remis une clé d’accès neuve, cliquez sur « Activer mon lot ».'
                            : 'ملاحظة: إذا كنت تملك مفتاح دخول جديداً من الإدارة، استخدم تبويب « تفعيل حسابي ».'}
                        </p>
                      </div>
                    ) : (
                      <>
                        {tenantMode === 'register' && (
                          <div className="space-y-3">
                            <label className="block text-xs font-medium text-slate-700">
                              {lang === 'fr'
                                ? 'Clé d’accès remise par l’administration'
                                : 'مفتاح الدخول المسلّم من الإدارة'}
                              <input
                                required
                                value={tenantAccessKey}
                                onChange={(e) => setTenantAccessKey(e.target.value.toUpperCase())}
                                placeholder={`B54-${String(lotNumber).padStart(2, '0')}-XXXXXXXX`}
                                dir="ltr"
                                className="mt-1 w-full px-3 py-2.5 text-sm font-mono uppercase tracking-wider border border-teal-300 bg-teal-50/40 rounded-lg focus:outline-none focus:border-teal-700"
                              />
                            </label>
                            <div className="grid sm:grid-cols-2 gap-3">
                              <label className="block text-xs font-medium text-slate-700">
                                {lang === 'fr' ? 'Votre nom' : 'الاسم'}
                                <input
                                  value={tenantName}
                                  onChange={(e) => setTenantName(e.target.value)}
                                  placeholder={lang === 'fr' ? 'Nom & prénom' : 'الاسم الكامل'}
                                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                                />
                              </label>
                              <label className="block text-xs font-medium text-slate-700">
                                {lang === 'fr' ? 'Téléphone' : 'الهاتف'}
                                <input
                                  value={tenantPhone}
                                  onChange={(e) => setTenantPhone(e.target.value)}
                                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:border-teal-600"
                                />
                              </label>
                            </div>
                          </div>
                        )}

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="tenant-password-input"
                              className="text-xs font-medium text-slate-700"
                            >
                              {lang === 'fr' ? 'Mot de passe' : 'كلمة المرور'}
                            </label>
                            {tenantMode === 'login' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTenantMode('forgot');
                                  setForgotSent(false);
                                  setError(null);
                                }}
                                className="text-[11px] font-semibold text-[#0F766E] hover:underline cursor-pointer"
                              >
                                {lang === 'fr' ? 'Mot de passe oublié ?' : 'نسيت كلمة المرور؟'}
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              id="tenant-password-input"
                              required
                              type={showTenantPwd ? 'text' : 'password'}
                              minLength={tenantMode === 'register' ? 6 : 4}
                              value={tenantPassword}
                              onChange={(e) => setTenantPassword(e.target.value)}
                              autoComplete={tenantMode === 'register' ? 'new-password' : 'current-password'}
                              className="w-full pe-10 ps-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                            />
                            <button
                              type="button"
                              onClick={() => setShowTenantPwd((v) => !v)}
                              aria-label={
                                showTenantPwd
                                  ? lang === 'fr' ? 'Masquer le mot de passe' : 'إخفاء كلمة المرور'
                                  : lang === 'fr' ? 'Afficher le mot de passe' : 'إظهار كلمة المرور'
                              }
                              className="absolute inset-y-0 end-0 px-3 text-slate-400 hover:text-slate-700 cursor-pointer flex items-center"
                            >
                              {showTenantPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
                        >
                          {busy
                            ? '...'
                            : tenantMode === 'register'
                            ? lang === 'fr' ? 'Créer mon accès Locataire' : 'إنشاء حساب الساكن'
                            : lang === 'fr' ? 'Entrer dans mon espace' : 'الدخول إلى حسابي'}
                        </button>
                      </>
                    )}
                  </>
                )}
              </form>
            )}

            <div className="mt-6 pt-5 border-t border-slate-100 space-y-2 text-xs text-slate-600">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  {lang === 'fr'
                    ? 'Aucun compte Google requis : connexion immédiate sur mobile et ordinateur.'
                    : 'دخول فوري على الهاتف والكمبيوتر بدون الحاجة لحساب Google.'}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  {lang === 'fr'
                    ? 'Mots de passe chiffrés côté serveur et modifiables à tout moment.'
                    : 'كلمات المرور مشفرة على الخادم وقابلة للتعديل في أي وقت.'}
                </span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
