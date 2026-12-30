import { CheckCircle2, Clock, AlertCircle, PieChart, XCircle } from 'lucide-react';
import { PAYMENT_STATUS_LABELS, STATUS_LABELS } from '../i18n/translations';
import type { LangCode, PaymentRecordStatus, PaymentUnitStatus } from '../types/condo';

export function UnitStatusIndicator({ status, lang }: { status: PaymentUnitStatus; lang: LangCode }) {
  if (status === 'paid') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{STATUS_LABELS[lang].paid}</span>
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <PieChart className="w-3.5 h-3.5 shrink-0" />
        <span>{STATUS_LABELS[lang].partial}</span>
      </span>
    );
  }
  if (status === 'overdue') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{STATUS_LABELS[lang].overdue}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>{STATUS_LABELS[lang].pending}</span>
    </span>
  );
}

export function PaymentStatusIndicator({
  status,
  lang,
}: {
  status: PaymentRecordStatus;
  lang: LangCode;
}) {
  if (status === 'validated') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{PAYMENT_STATUS_LABELS[lang].validated}</span>
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{PAYMENT_STATUS_LABELS[lang].rejected}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>{PAYMENT_STATUS_LABELS[lang].pending_validation}</span>
    </span>
  );
}

export function unitTileClasses(status: PaymentUnitStatus): string {
  switch (status) {
    case 'paid':
      return 'bg-emerald-50/80 border-emerald-200 hover:border-emerald-400 text-emerald-950';
    case 'partial':
      return 'bg-amber-50/80 border-amber-200 hover:border-amber-400 text-amber-950';
    case 'overdue':
      return 'bg-red-50/80 border-red-200 hover:border-red-400 text-red-950';
    default:
      return 'bg-white border-slate-200 hover:border-slate-400 text-slate-900';
  }
}
