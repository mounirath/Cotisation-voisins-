import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  CATEGORY_LABELS,
  METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  STATUS_LABELS,
  formatMoney,
} from '../i18n/translations';
import type {
  Campaign,
  CondoSettings,
  EnrichedUnit,
  Expense,
  LangCode,
  Payment,
} from '../types/condo';
import type { GeneratedNeighborPassword, PortalUnit } from '../types/portal';

type AnyCampaign = Omit<Campaign, 'createdAt'> & { createdAt?: unknown };
type AnyCondoSettings = Omit<CondoSettings, 'updatedAt'> & { updatedAt?: unknown };
type AnyPayment = Omit<Payment, 'createdAt'> & { createdAt?: unknown };

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes(';')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportNeighborsCsv(
  rows: EnrichedUnit[],
  settings: AnyCondoSettings | null,
  campaign: AnyCampaign | null
) {
  const header = [
    'Lot',
    'Copropriétaire',
    'Bâtiment',
    'Étage',
    'Téléphone',
    'Email',
    'Statut',
    'Montant dû',
    'Montant versé',
    'Reste à payer',
    'Dernier dépôt',
    'Rappels',
  ];
  const lines = [header.join(';')];
  for (const r of rows) {
    const rest = Math.max(0, r.status.amountDue - r.status.amountPaid);
    lines.push(
      [
        `#${r.unit.lotNumber}`,
        r.unit.ownerName,
        r.unit.building,
        r.unit.floor,
        r.unit.phone,
        r.unit.email,
        STATUS_LABELS.fr[r.status.status],
        r.status.amountDue,
        r.status.amountPaid,
        rest,
        r.status.lastPaymentDate || '',
        r.status.reminderCount,
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }
  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const slug = (campaign?.campaignId || settings?.name || 'copro').replace(/[^a-zA-Z0-9_-]/g, '_');
  downloadBlob(blob, `suivi_40_voisins_${slug}.csv`);
}

export function exportNeighborsExcel(
  rows: EnrichedUnit[],
  campaign: AnyCampaign | null
) {
  const data = rows.map((r) => ({
    Lot: `#${r.unit.lotNumber}`,
    Copropriétaire: r.unit.ownerName,
    Bâtiment: r.unit.building,
    Étage: r.unit.floor,
    Téléphone: r.unit.phone,
    Email: r.unit.email,
    Statut: STATUS_LABELS.fr[r.status.status],
    'Montant dû': r.status.amountDue,
    'Montant versé': r.status.amountPaid,
    'Reste à payer': Math.max(0, r.status.amountDue - r.status.amountPaid),
    'Dernier dépôt': r.status.lastPaymentDate || '—',
    Rappels: r.status.reminderCount,
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '40 Voisins');
  const slug = (campaign?.campaignId || 'copro40').replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `suivi_40_voisins_${slug}.xlsx`);
}

export function exportNeighborsPdf(
  rows: EnrichedUnit[],
  settings: AnyCondoSettings | null,
  campaign: AnyCampaign | null
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const currency = settings?.currency || 'DA';
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(`${settings?.name || 'Résidence 40'} — Suivi des 40 voisins`, 40, 42);
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Campagne : ${campaign?.title || '—'}  |  Échéance : ${campaign?.dueDate || '—'}  |  Généré le ${new Date().toLocaleDateString('fr-FR')}`,
    40,
    60
  );

  const totalDue = rows.reduce((s, r) => s + r.status.amountDue, 0);
  const totalPaid = rows.reduce((s, r) => s + r.status.amountPaid, 0);
  const paidUnits = rows.filter((r) => r.status.status === 'paid').length;

  autoTable(doc, {
    startY: 78,
    head: [['Lot', 'Nom', 'Bloc / Étage', 'Téléphone', 'Statut', 'Dû', 'Versé', 'Reste', 'Dernier dépôt']],
    body: rows.map((r) => [
      `#${r.unit.lotNumber}`,
      r.unit.ownerName,
      `${r.unit.building} · ${r.unit.floor}`,
      r.unit.phone || '—',
      STATUS_LABELS.fr[r.status.status],
      formatMoney(r.status.amountDue, currency),
      formatMoney(r.status.amountPaid, currency),
      formatMoney(Math.max(0, r.status.amountDue - r.status.amountPaid), currency),
      r.status.lastPaymentDate || '—',
    ]),
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 480;
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Récapitulatif : ${paidUnits} / 40 voisins à jour   |   Total collecté : ${formatMoney(totalPaid, currency)}   |   Reste à percevoir : ${formatMoney(Math.max(0, totalDue - totalPaid), currency)}`,
    40,
    Math.min(finalY + 24, 560)
  );
  doc.save(`suivi_40_voisins_${campaign?.campaignId || 'copro'}.pdf`);
}

export function exportExpensesCsv(expenses: Expense[]) {
  const header = ['Date', 'Catégorie', 'Motif / Objet', 'Détails', 'Fournisseur', 'Référence', 'Montant'];
  const lines = [header.join(';')];
  for (const e of expenses) {
    lines.push(
      [
        e.expenseDate,
        CATEGORY_LABELS.fr[e.category],
        e.title,
        e.description,
        e.vendor,
        e.receiptRef,
        e.amount,
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, 'journal_depenses_copropriete.csv');
}

export function exportExpensesExcel(expenses: Expense[]) {
  const data = expenses.map((e) => ({
    Date: e.expenseDate,
    Catégorie: CATEGORY_LABELS.fr[e.category],
    'Motif / Objet': e.title,
    Détails: e.description,
    Fournisseur: e.vendor,
    Référence: e.receiptRef,
    Montant: e.amount,
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Dépenses');
  XLSX.writeFile(wb, 'journal_depenses_copropriete.xlsx');
}

export function exportExpensesPdf(
  expenses: Expense[],
  settings: AnyCondoSettings | null,
  totalCollected: number
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const currency = settings?.currency || 'DA';
  const totalSpent = expenses.reduce((s, e) => s + e.amount, 0);

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(`${settings?.name || 'Résidence 40'} — Journal des dépenses`, 40, 44);
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Édité le ${new Date().toLocaleDateString('fr-FR')}`, 40, 62);

  autoTable(doc, {
    startY: 80,
    head: [['Date', 'Catégorie', 'Motif / Objet', 'Fournisseur', 'Réf.', 'Montant']],
    body: expenses.map((e) => [
      e.expenseDate,
      CATEGORY_LABELS.fr[e.category],
      e.title,
      e.vendor || '—',
      e.receiptRef || '—',
      formatMoney(e.amount, currency),
    ]),
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 600;
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Total collecté : ${formatMoney(totalCollected, currency)}`, 40, finalY + 26);
  doc.text(`Total dépenses : ${formatMoney(totalSpent, currency)}`, 40, finalY + 44);
  doc.setFontSize(11);
  doc.text(`Solde net en caisse : ${formatMoney(totalCollected - totalSpent, currency)}`, 40, finalY + 66);
  doc.save('journal_depenses_copropriete.pdf');
}

export function downloadReceiptPdf(
  payment: AnyPayment,
  settings: AnyCondoSettings | null,
  campaignTitle: string,
  lang: LangCode = 'fr'
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a5' });
  const currency = settings?.currency || 'DA';

  // Header band
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 82, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(settings?.name || 'Résidence 40', 32, 36);
  doc.setFontSize(9);
  doc.text('REÇU NUMÉRIQUE DE COTISATION', 32, 56);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text(`N° de reçu : ${payment.receiptNumber || 'EN ATTENTE'}`, 32, 118);
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Date d'émission : ${payment.paymentDate}`, 32, 136);
  doc.text(`Statut : ${PAYMENT_STATUS_LABELS.fr[payment.status]}`, 32, 152);

  doc.setDrawColor(226, 232, 240);
  doc.line(32, 168, doc.internal.pageSize.getWidth() - 32, 168);

  const rows = [
    ['Lot / Appartement', `Lot #${payment.lotNumber}`],
    ['Copropriétaire', payment.payerName],
    ['Appel de fonds', campaignTitle || payment.campaignId],
    ['Mode de règlement', METHOD_LABELS.fr[payment.method]],
    ['Référence', payment.reference || '—'],
    ['Montant réglé', formatMoney(payment.amount, currency, lang)],
  ];

  autoTable(doc, {
    startY: 184,
    body: rows,
    theme: 'plain',
    styles: { fontSize: 10, cellPadding: 7 },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: [71, 85, 105], cellWidth: 135 },
      1: { textColor: [15, 23, 42] },
    },
  });

  const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 360;
  doc.setFillColor(240, 253, 250);
  doc.rect(32, finalY + 14, doc.internal.pageSize.getWidth() - 64, 48, 'F');
  doc.setTextColor(15, 118, 110);
  doc.setFontSize(13);
  doc.text(
    `Total reçu : ${formatMoney(payment.amount, currency, lang)}`,
    48,
    finalY + 43
  );

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Syndic : ${settings?.syndicName || 'Gestionnaire de la copropriété'}`,
    32,
    finalY + 96
  );
  if (settings?.address) {
    doc.text(settings.address, 32, finalY + 112);
  }
  doc.text(
    'Ce document électronique vaut justificatif de versement au registre de la copropriété.',
    32,
    finalY + 136
  );

  doc.save(`recu_${payment.receiptNumber || payment.paymentId}_lot_${payment.lotNumber}.pdf`);
}

export function exportNeighborPasswordsCsv(rows: GeneratedNeighborPassword[]) {
  const sorted = [...rows].sort((a, b) => a.lotNumber - b.lotNumber);
  const header = ['Lot', 'Voisin', 'Mot de passe', 'Date'];
  const lines = [
    header.join(';'),
    ...sorted.map((g) =>
      [
        `#${g.lotNumber}`,
        g.ownerName || `Voisin Lot #${g.lotNumber}`,
        g.password,
        g.createdAt ? g.createdAt.slice(0, 10) : '',
      ]
        .map(escapeCsvCell)
        .join(';')
    ),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, 'mots_de_passe_batiment54.csv');
}

export function exportNeighborPasswordsExcel(rows: GeneratedNeighborPassword[]) {
  const sorted = [...rows].sort((a, b) => a.lotNumber - b.lotNumber);
  const data = sorted.map((g) => ({
    Lot: `#${g.lotNumber}`,
    Voisin: g.ownerName || `Voisin Lot #${g.lotNumber}`,
    'Mot de passe': g.password,
    'Créé le': g.createdAt ? g.createdAt.slice(0, 10) : '',
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Mots de passe');
  XLSX.writeFile(wb, 'mots_de_passe_batiment54.xlsx');
}

export function exportNeighborPasswordsPdf(
  rows: GeneratedNeighborPassword[],
  condoName = 'Résidence Bâtiment 54'
) {
  const sorted = [...rows].sort((a, b) => a.lotNumber - b.lotNumber);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text(condoName, 32, 30);
  doc.setFontSize(10.5);
  doc.text('Liste des mots de passe voisins — Document confidentiel Administration', 32, 49);

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(9);
  doc.text(
    `Généré le ${new Date().toLocaleDateString('fr-FR')} · ${sorted.length} lot(s) inclus`,
    32,
    84
  );

  autoTable(doc, {
    startY: 96,
    head: [['Lot', 'Voisin', 'Mot de passe', 'Date']],
    body: sorted.map((g) => [
      `#${g.lotNumber}`,
      g.ownerName || `Voisin Lot #${g.lotNumber}`,
      g.password,
      g.createdAt ? g.createdAt.slice(0, 10) : '',
    ]),
    styles: { fontSize: 10, cellPadding: 7 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: 'bold' },
      2: { font: 'courier', fontStyle: 'bold', textColor: [15, 118, 110] },
      3: { cellWidth: 85, textColor: [100, 116, 139] },
    },
  });

  doc.save('mots_de_passe_batiment54.pdf');
}

interface RegisteredPasswordRow {
  lotNumber: number;
  ownerName: string;
  phone: string;
  hasPassword: boolean;
  password: string;
  createdAt: string;
}

function buildRegisteredRows(
  units: PortalUnit[],
  sessionPasswords: Record<number, GeneratedNeighborPassword>
): RegisteredPasswordRow[] {
  return [...units]
    .filter((u) => u.hasPassword || Boolean(sessionPasswords[u.lotNumber]))
    .sort((a, b) => a.lotNumber - b.lotNumber)
    .map((u) => {
      const saved = sessionPasswords[u.lotNumber];
      return {
        lotNumber: u.lotNumber,
        ownerName: u.ownerName || `Voisin Lot #${u.lotNumber}`,
        phone: u.phone || '',
        hasPassword: Boolean(u.hasPassword || saved),
        password: saved?.password || '',
        createdAt: saved?.createdAt ? saved.createdAt.slice(0, 10) : '',
      };
    });
}

export function exportRegisteredPasswordsCsv(
  units: PortalUnit[],
  sessionPasswords: Record<number, GeneratedNeighborPassword>
) {
  const rows = buildRegisteredRows(units, sessionPasswords);
  const header = ['Lot', 'Voisin', 'Téléphone', 'Statut', 'Mot de passe', 'Date'];
  const lines = [
    header.join(';'),
    ...rows.map((r) =>
      [
        `#${r.lotNumber}`,
        r.ownerName,
        r.phone,
        r.hasPassword ? 'Enregistré' : 'À créer',
        r.password || 'Chiffré (non récupérable)',
        r.createdAt,
      ]
        .map(escapeCsvCell)
        .join(';')
    ),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, 'mots_de_passe_enregistres_batiment54.csv');
}

export function exportRegisteredPasswordsExcel(
  units: PortalUnit[],
  sessionPasswords: Record<number, GeneratedNeighborPassword>
) {
  const rows = buildRegisteredRows(units, sessionPasswords);
  const data = rows.map((r) => ({
    Lot: `#${r.lotNumber}`,
    Voisin: r.ownerName,
    Téléphone: r.phone || '—',
    Statut: r.hasPassword ? 'Enregistré' : 'À créer',
    'Mot de passe': r.password || 'Chiffré (non récupérable)',
    Date: r.createdAt || '—',
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MDP Enregistrés');
  XLSX.writeFile(wb, 'mots_de_passe_enregistres_batiment54.xlsx');
}

export function exportRegisteredPasswordsPdf(
  units: PortalUnit[],
  sessionPasswords: Record<number, GeneratedNeighborPassword>,
  condoName = 'Résidence Bâtiment 54'
) {
  const rows = buildRegisteredRows(units, sessionPasswords);
  const withPlain = rows.filter((r) => Boolean(r.password)).length;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text(condoName, 32, 30);
  doc.setFontSize(10.5);
  doc.text('Mots de passe voisins enregistrés — Document confidentiel Administration', 32, 49);

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(9);
  doc.text(
    `Exporté le ${new Date().toLocaleDateString('fr-FR')} · ${rows.length} compte(s) enregistré(s) (${withPlain} mot(s) de passe en clair de la session)`,
    32,
    84
  );

  autoTable(doc, {
    startY: 96,
    head: [['Lot', 'Voisin', 'Téléphone', 'Mot de passe', 'Date']],
    body: rows.map((r) => [
      `#${r.lotNumber}`,
      r.ownerName,
      r.phone || '—',
      r.password || 'Chiffré (renouveler via Auto)',
      r.createdAt || '—',
    ]),
    styles: { fontSize: 9.5, cellPadding: 6.5 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold' },
      2: { cellWidth: 92 },
      3: { font: 'courier', fontStyle: 'bold', textColor: [15, 118, 110] },
      4: { cellWidth: 72, textColor: [100, 116, 139] },
    },
  });

  doc.save('mots_de_passe_enregistres_batiment54.pdf');
}


