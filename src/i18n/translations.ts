import type {
  CurrencyCode,
  ExpenseCategory,
  LangCode,
  PaymentMethod,
  PaymentRecordStatus,
  PaymentUnitStatus,
} from '../types/condo';

export const CATEGORY_LABELS: Record<LangCode, Record<ExpenseCategory, string>> = {
  fr: {
    ascenseur: 'Ascenseur',
    eclairage: 'Éclairage',
    entretien: 'Entretien',
    plomberie: 'Plomberie',
    securite: 'Sécurité',
    jardinage: 'Jardinage',
    administratif: 'Administratif',
    autre: 'Autre',
  },
  ar: {
    ascenseur: 'المصعد',
    eclairage: 'الإنارة',
    entretien: 'الصيانة والنظافة',
    plomberie: 'السباكة',
    securite: 'الأمن والحراسة',
    jardinage: 'الحدائق',
    administratif: 'مصاريف إدارية',
    autre: 'أخرى',
  },
};

export const STATUS_LABELS: Record<LangCode, Record<PaymentUnitStatus, string>> = {
  fr: {
    paid: 'Payé',
    partial: 'Partiel',
    pending: 'En attente',
    overdue: 'En retard',
  },
  ar: {
    paid: 'مدفوع',
    partial: 'جزئي',
    pending: 'قيد الانتظار',
    overdue: 'متأخر',
  },
};

export const PAYMENT_STATUS_LABELS: Record<LangCode, Record<PaymentRecordStatus, string>> = {
  fr: {
    pending_validation: 'À valider',
    validated: 'Validé',
    rejected: 'Refusé',
  },
  ar: {
    pending_validation: 'بانتظار التأكيد',
    validated: 'مؤكد',
    rejected: 'مرفوض',
  },
};

export const METHOD_LABELS: Record<LangCode, Record<PaymentMethod, string>> = {
  fr: {
    cash: 'Espèces',
    transfer: 'Virement',
    check: 'Chèque',
  },
  ar: {
    cash: 'نقداً',
    transfer: 'تحويل بنكي',
    check: 'شيك',
  },
};

export const DICTIONARY = {
  fr: {
    brand: 'Résidence 40',
    subtitle: 'Gestion transparente des 40 copropriétaires et de la caisse',
    signInTitle: 'Connexion à votre espace copropriété',
    signInDesc: 'Accès sécurisé par compte Google pour le Syndic et les 40 voisins (lots #1 à #40).',
    signInBtn: 'Continuer avec Google',
    signingIn: 'Connexion...',
    heroTitle: 'Transparence complète pour vos 40 voisins',
    heroBody:
      'Suivez individuellement les cotisations du lot #1 au lot #40, consignez chaque dépense avec motif précis et justificatif, et délivrez des reçus numériques instantanément.',
    heroFeature1: 'Grille interactive des 40 lots (#1 à #40)',
    heroFeature2: 'Journal des dépenses et solde net en temps réel',
    heroFeature3: 'Reçus PDF et exports Excel / CSV',
    roleSyndic: 'Espace Syndic',
    roleResident: 'Espace Voisin',
    logout: 'Déconnexion',
    navDashboard: 'Tableau de bord',
    navNeighbors: '40 Voisins',
    navCampaigns: 'Appels de fonds',
    navPayments: 'Contributions',
    navExpenses: 'Dépenses',
    navAudit: 'Audit & Réglages',
    navMySpace: 'Mon espace',
    navNotifications: 'Alertes',
    // KPIs
    kpiCollected: 'Total collecté',
    kpiPaidUnits: 'Voisins à jour',
    kpiSpent: 'Total des dépenses',
    kpiNetBalance: 'Solde net en caisse',
    kpiRecoveryRate: 'Taux de recouvrement',
    kpiRemaining: 'Reste à percevoir',
    kpiPendingDeclarations: 'Déclarations à valider',
    // Grid
    gridTitle: 'Grille des 40 voisins',
    gridSubtitle: 'Sélectionnez un lot (#1 à #40) pour consulter ou enregistrer un versement.',
    viewGrid: 'Grille',
    viewTable: 'Tableau',
    searchNeighbors: 'Rechercher n°, nom, téléphone...',
    filterAll: 'Tous',
    lotPrefix: 'Lot',
    amountPaid: 'Montant versé',
    amountDue: 'Montant dû',
    balance: 'Solde',
    lastDeposit: 'Dernier dépôt',
    noDeposit: 'Aucun dépôt',
    reminders: 'Rappels',
    sendBulkReminder: 'Rappeler les retardataires',
    exportCsv: 'CSV',
    exportExcel: 'Excel',
    exportPdf: 'PDF',
    // Setup
    setupTitle: 'Initialiser votre copropriété de 40 lots',
    setupBody:
      'Créez la structure des 40 voisins numérotés de #1 à #40 pour commencer immédiatement la gestion.',
    setupDemoBtn: 'Charger un jeu de démonstration (40 lots)',
    setupBlankBtn: 'Démarrer avec 40 lots vierges',
    setupWorking: 'Initialisation en cours...',
    // Modals & forms
    save: 'Enregistrer',
    cancel: 'Annuler',
    close: 'Fermer',
    delete: 'Supprimer',
    edit: 'Modifier',
    confirm: 'Confirmer',
    validate: 'Valider',
    reject: 'Refuser',
    downloadReceipt: 'Reçu PDF',
    recordPayment: 'Enregistrer un dépôt',
    declarePayment: 'Déclarer un paiement',
    addExpense: 'Nouvelle dépense',
    createCampaign: 'Nouvel appel de fonds',
    sendReminder: 'Envoyer un rappel',
    loading: 'Chargement des données...',
    noData: 'Aucune donnée enregistrée pour le moment.',
    // Resident onboarding
    claimLotTitle: 'Associer votre compte à votre lot (#1 à #40)',
    claimLotDesc:
      'Indiquez votre numéro de lot et votre téléphone. Le syndic validera votre rattachement afin de protéger vos données.',
    claimLotSubmit: 'Envoyer la demande',
    claimPendingTitle: 'Demande de rattachement en cours',
    claimPendingDesc: 'Le syndic va vérifier et valider votre association au lot',
    // Transparency
    publicTreasuryTitle: 'Situation globale de la caisse',
    publicTreasuryNote:
      'Données agrégées uniquement : les coordonnées personnelles des autres voisins restent confidentielles.',
    // Audit & Settings
    auditTitle: "Journal d'audit immuable",
    auditSubtitle: 'Traçabilité complète des cotisations, validations, rappels et dépenses.',
    settingsTitle: 'Paramètres de la copropriété',
    saveSettings: 'Enregistrer les paramètres',
    condoName: 'Nom de la résidence',
    condoAddress: 'Adresse',
    currency: 'Devise',
    syndicName: 'Nom du syndic',
    bankName: 'Banque',
    ibanLabel: 'RIB / IBAN',
    defaultAmount: 'Cotisation par défaut',
  },
  ar: {
    brand: 'إقامة 40',
    subtitle: 'تسيير شفاف لاشتراكات 40 جاراً ومصاريف الصندوق',
    signInTitle: 'تسجيل الدخول إلى فضاء الإقامة',
    signInDesc: 'ولوج آمن عبر حساب Google للمسير وجميع الجيران (الشقق #1 إلى #40).',
    signInBtn: 'المتابعة عبر Google',
    signingIn: 'جارٍ تسجيل الدخول...',
    heroTitle: 'شفافية كاملة لجميع الجيران الأربعين',
    heroBody:
      'تابع اشتراكات كل جار من #1 إلى #40، وسجل كل المصاريف بالتفصيل مع التبرير والتاريخ، وأصدر وصولات رقمية فورية.',
    heroFeature1: 'شبكة تفاعلية لـ 40 شقة (#1 إلى #40)',
    heroFeature2: 'سجل مصاريف شفاف ورصيد الصندوق المباشر',
    heroFeature3: 'وصولات PDF وتصدير Excel / CSV',
    roleSyndic: 'فضاء المسير',
    roleResident: 'فضاء الجار',
    logout: 'تسجيل الخروج',
    navDashboard: 'لوحة القيادة',
    navNeighbors: '40 جاراً',
    navCampaigns: 'طلبات المساهمة',
    navPayments: 'المساهمات',
    navExpenses: 'المصاريف',
    navAudit: 'السجل والإعدادات',
    navMySpace: 'حسابي',
    navNotifications: 'الإشعارات',
    kpiCollected: 'إجمالي المحصل',
    kpiPaidUnits: 'الجيران المسددون',
    kpiSpent: 'إجمالي المصاريف',
    kpiNetBalance: 'الرصيد الصافي للصندوق',
    kpiRecoveryRate: 'نسبة التحصيل',
    kpiRemaining: 'المتبقي للتحصيل',
    kpiPendingDeclarations: 'تصريحات قيد التأكيد',
    gridTitle: 'شبكة الجيران (1 إلى 40)',
    gridSubtitle: 'اضغط على أي شقة (#1 إلى #40) لعرض التفاصيل أو تسجيل دفعة.',
    viewGrid: 'شبكة',
    viewTable: 'جدول',
    searchNeighbors: 'ابحث بالرقم أو الاسم أو الهاتف...',
    filterAll: 'الكل',
    lotPrefix: 'شقة',
    amountPaid: 'المبلغ المدفوع',
    amountDue: 'المبلغ المستحق',
    balance: 'الرصيد',
    lastDeposit: 'آخر دفعة',
    noDeposit: 'لا توجد دفعات',
    reminders: 'تذكيرات',
    sendBulkReminder: 'تذكير المتأخرين',
    exportCsv: 'CSV',
    exportExcel: 'Excel',
    exportPdf: 'PDF',
    setupTitle: 'تهيئة الإقامة (40 شقة)',
    setupBody: 'قم بإنشاء قائمة الجيران المرقمين من 1 إلى 40 لبدء التسيير فوراً.',
    setupDemoBtn: 'تحميل بيانات تجريبية (40 جاراً)',
    setupBlankBtn: 'البدء بـ 40 شقة فارغة',
    setupWorking: 'جارٍ التهيئة...',
    save: 'حفظ',
    cancel: 'إلغاء',
    close: 'إغلاق',
    delete: 'حذف',
    edit: 'تعديل',
    confirm: 'تأكيد',
    validate: 'اعتماد',
    reject: 'رفض',
    downloadReceipt: 'وصل PDF',
    recordPayment: 'تسجيل دفعة',
    declarePayment: 'التصريح بدفع',
    addExpense: 'إضافة مصروف',
    createCampaign: 'طلب مساهمة جديد',
    sendReminder: 'إرسال تذكير',
    loading: 'جارٍ تحميل البيانات...',
    noData: 'لا توجد بيانات مسجلة حالياً.',
    claimLotTitle: 'ربط حسابك برقم شقتك (#1 إلى #40)',
    claimLotDesc: 'أدخل رقم شقتك ورقم هاتفك. سيقوم المسير بتأكيد الربط لحماية خصوصيتك.',
    claimLotSubmit: 'إرسال الطلب',
    claimPendingTitle: 'طلب الربط قيد المراجعة',
    claimPendingDesc: 'سيقوم المسير بمراجعة وتأكيد ربط حسابك بالشقة رقم',
    publicTreasuryTitle: 'الوضعية العامة للصندوق',
    publicTreasuryNote: 'بيانات إجمالية فقط: تبقى المعطيات الشخصية لباقي الجيران سرية.',
    auditTitle: 'سجل التدقيق غير القابل للتعديل',
    auditSubtitle: 'تتبع كامل لجميع المساهمات، التأكيدات، التذكيرات والمصاريف.',
    settingsTitle: 'إعدادات الإقامة',
    saveSettings: 'حفظ الإعدادات',
    condoName: 'اسم الإقامة',
    condoAddress: 'العنوان',
    currency: 'العملة',
    syndicName: 'اسم المسير',
    bankName: 'البنك',
    ibanLabel: 'رقم الحساب البنكي',
    defaultAmount: 'مبلغ الاشتراك الافتراضي',
  },
} as const;

export function formatMoney(amount: number, currency: CurrencyCode, lang: LangCode = 'fr'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat(lang === 'ar' ? 'fr-DZ' : 'fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(safe);

  if (currency === 'EUR') return `${formatted} €`;
  if (currency === 'USD') return `$${formatted}`;
  return `${formatted} ${currency}`;
}

export function formatDate(dateStr: string | undefined, lang: LangCode = 'fr'): string {
  if (!dateStr) return '—';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-DZ' : 'fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}
