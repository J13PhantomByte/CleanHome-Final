import React from 'react';
import { formatRupiah } from '../../lib/supabase';

export interface ChartDataPoint {
  label: string;
  value: number;
  count?: number;
}

interface BarChartProps {
  title: string;
  subtitle: string;
  data: ChartDataPoint[];
  valueFormatter?: (val: number) => string;
  emptyMessage?: string;
}

export const CleanBarChart: React.FC<BarChartProps> = ({
  title,
  subtitle,
  data,
  valueFormatter = (v) => formatRupiah(v),
  emptyMessage = 'Belum ada transaksi terverifikasi untuk ditampilkan pada grafik ini.',
}) => {
  const hasValues = data.some((d) => d.value > 0);
  const maxVal = Math.max(...data.map((d) => d.value), 1);

  return (
    <div className="clean-card p-5 sm:p-6 space-y-5">
      <div>
        <h3 className="text-base sm:text-lg font-serif-luxury font-bold text-[#173C32]">{title}</h3>
        <p className="text-xs text-[#56665E] mt-0.5">{subtitle}</p>
      </div>

      {!hasValues ? (
        <div className="py-10 px-4 text-center rounded-xl bg-[#F6F2E9] border border-dashed border-[#173C32]/15">
          <p className="text-xs font-medium text-[#56665E]">{emptyMessage}</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-end gap-2 sm:gap-3 h-48 pt-6 pb-2 px-1 border-b border-[#173C32]/10 overflow-x-auto">
            {data.map((item) => {
              const heightPct = Math.max(4, Math.round((item.value / maxVal) * 100));
              return (
                <div
                  key={item.label}
                  className="flex-1 min-w-[44px] flex flex-col items-center justify-end h-full group"
                >
                  <span className="text-[10px] font-semibold text-[#173C32] num-tabular mb-1 opacity-80 group-hover:opacity-100 whitespace-nowrap">
                    {item.value > 0 ? valueFormatter(item.value) : '-'}
                  </span>
                  <div
                    className="w-full max-w-[40px] rounded-t-md bg-[#245746] group-hover:bg-[#173C32] transition-colors"
                    style={{ height: `${heightPct}%` }}
                    role="img"
                    aria-label={`${item.label}: ${valueFormatter(item.value)}`}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 sm:gap-3 px-1 overflow-x-auto">
            {data.map((item) => (
              <div
                key={item.label}
                className="flex-1 min-w-[44px] text-center text-[11px] font-medium text-[#56665E] truncate"
                title={item.label}
              >
                {item.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface HorizontalMetricBarProps {
  title: string;
  subtitle: string;
  data: Array<{ label: string; value: number; bookingsCount: number }>;
  emptyMessage?: string;
}

export const ServicePerformanceChart: React.FC<HorizontalMetricBarProps> = ({
  title,
  subtitle,
  data,
  emptyMessage = 'Belum ada performa layanan tercatat dari transaksi.',
}) => {
  const maxVal = Math.max(...data.map((d) => d.value), 1);

  return (
    <div className="clean-card p-5 sm:p-6 space-y-5">
      <div>
        <h3 className="text-base sm:text-lg font-serif-luxury font-bold text-[#173C32]">{title}</h3>
        <p className="text-xs text-[#56665E] mt-0.5">{subtitle}</p>
      </div>

      {data.length === 0 ? (
        <div className="py-10 px-4 text-center rounded-xl bg-[#F6F2E9] border border-dashed border-[#173C32]/15">
          <p className="text-xs font-medium text-[#56665E]">{emptyMessage}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {data.map((item) => {
            const widthPct = Math.max(6, Math.round((item.value / maxVal) * 100));
            return (
              <div key={item.label} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-[#173C32] truncate">{item.label}</span>
                  <span className="text-[#56665E] num-tabular whitespace-nowrap shrink-0">
                    {item.bookingsCount} pesanan ·{' '}
                    <strong className="text-[#173C32]">{formatRupiah(item.value)}</strong>
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[#F6F2E9] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#245746]"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
