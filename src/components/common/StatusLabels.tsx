import React from 'react';
import { BookingStatus, PaymentStatus } from '../../types';
import {
  Clock,
  CheckCircle2,
  PlayCircle,
  XCircle,
  Ban,
  AlertTriangle,
  Receipt,
  RefreshCcw,
} from 'lucide-react';

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; bg: string; text: string; border: string; icon: React.FC<{ className?: string }> }
> = {
  PENDING: {
    label: 'Menunggu Persetujuan',
    bg: 'bg-[#F6F2E9]',
    text: 'text-[#173C32]',
    border: 'border-[#173C32]/20',
    icon: Clock,
  },
  APPROVED: {
    label: 'Disetujui',
    bg: 'bg-[#A6E3C6]/35',
    text: 'text-[#173C32]',
    border: 'border-[#245746]/25',
    icon: CheckCircle2,
  },
  IN_PROGRESS: {
    label: 'Sedang Dikerjakan',
    bg: 'bg-amber-50',
    text: 'text-[#9A5B13]',
    border: 'border-amber-300/60',
    icon: PlayCircle,
  },
  COMPLETED: {
    label: 'Selesai',
    bg: 'bg-[#173C32]',
    text: 'text-white',
    border: 'border-[#173C32]',
    icon: CheckCircle2,
  },
  REJECTED: {
    label: 'Ditolak',
    bg: 'bg-red-50',
    text: 'text-[#B42318]',
    border: 'border-[#B42318]/25',
    icon: XCircle,
  },
  CANCELLED: {
    label: 'Dibatalkan',
    bg: 'bg-neutral-100',
    text: 'text-neutral-700',
    border: 'border-neutral-300',
    icon: Ban,
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; bg: string; text: string; border: string; icon: React.FC<{ className?: string }> }
> = {
  UNPAID: {
    label: 'Belum Dibayar',
    bg: 'bg-neutral-100',
    text: 'text-neutral-700',
    border: 'border-neutral-300',
    icon: Receipt,
  },
  WAITING_VERIFICATION: {
    label: 'Menunggu Verifikasi',
    bg: 'bg-amber-50',
    text: 'text-[#9A5B13]',
    border: 'border-amber-300/60',
    icon: Clock,
  },
  PAID: {
    label: 'Lunas Terverifikasi',
    bg: 'bg-[#A6E3C6]/40',
    text: 'text-[#173C32]',
    border: 'border-[#245746]/30',
    icon: CheckCircle2,
  },
  REJECTED: {
    label: 'Pembayaran Ditolak',
    bg: 'bg-red-50',
    text: 'text-[#B42318]',
    border: 'border-[#B42318]/25',
    icon: AlertTriangle,
  },
  REFUNDED: {
    label: 'Dana Dikembalikan',
    bg: 'bg-neutral-100',
    text: 'text-neutral-700',
    border: 'border-neutral-300',
    icon: RefreshCcw,
  },
};

export const BookingStatusBadge: React.FC<{ status: BookingStatus }> = ({ status }) => {
  const meta = BOOKING_STATUS_META[status] || BOOKING_STATUS_META.PENDING;
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${meta.bg} ${meta.text} ${meta.border}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
};

export const PaymentStatusBadge: React.FC<{ status: PaymentStatus }> = ({ status }) => {
  const meta = PAYMENT_STATUS_META[status] || PAYMENT_STATUS_META.UNPAID;
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${meta.bg} ${meta.text} ${meta.border}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
};
