import React from 'react';
import {
  Clock,
  SearchCheck,
  AlertTriangle,
  CheckCircle2,
  Banknote,
  ShieldAlert,
  BadgeCheck,
} from 'lucide-react';
import { useLanguage } from '../utils/i18n';

const STATUS_STYLES = {
  Submitted: {
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    border: 'border-slate-200',
    icon: Clock,
  },
  'Under Review': {
    bg: 'bg-amber-50',
    text: 'text-[#D97706]',
    border: 'border-amber-200',
    icon: SearchCheck,
  },
  'Objection Raised': {
    bg: 'bg-red-50',
    text: 'text-[#DC2626]',
    border: 'border-red-200',
    icon: AlertTriangle,
  },
  'Verified & Approved': {
    bg: 'bg-indigo-50',
    text: 'text-[#1E3A8A]',
    border: 'border-indigo-200',
    icon: CheckCircle2,
  },
  Disbursed: {
    bg: 'bg-emerald-50',
    text: 'text-[#059669]',
    border: 'border-emerald-200',
    icon: Banknote,
  },
};

const CONFIRMATION_STYLES = {
  Pending: {
    bg: 'bg-amber-50',
    text: 'text-[#D97706]',
    border: 'border-amber-200',
    icon: Clock,
  },
  Received: {
    bg: 'bg-emerald-50',
    text: 'text-[#059669]',
    border: 'border-emerald-200',
    icon: BadgeCheck,
  },
  'Not Received': {
    bg: 'bg-red-50',
    text: 'text-[#DC2626]',
    border: 'border-red-200',
    icon: ShieldAlert,
  },
};

export function StatusBadge({ status }) {
  const { tStatus } = useLanguage();
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.Submitted;
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{tStatus(status)}</span>
    </span>
  );
}

export function ConfirmationBadge({ status }) {
  const { tConfirm } = useLanguage();
  const cfg = CONFIRMATION_STYLES[status] || CONFIRMATION_STYLES.Pending;
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{tConfirm(status)}</span>
    </span>
  );
}
