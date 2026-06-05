'use client';

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useState } from 'react';
import clsx from 'clsx';
import type { HistoryPoint } from '@/lib/api';
import { useHistory } from '@/lib/hooks';

const DAY = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const dayLabel = (ts: number) => DAY[new Date(ts).getDay()];
const timeLabel = (ts: number) =>
  new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });

type Metric = 'price' | 'apy' | 'sui';

const TIME_RANGES = [
  { key: '24h', label: 'Hour' },
  { key: '1w', label: 'Day' },
  { key: '1m', label: 'Week' },
];

const RANGES: Record<Metric, { key: string; label: string }[]> = {
  price: TIME_RANGES,
  sui: TIME_RANGES,
  apy: [
    { key: '24h', label: '24h' },
    { key: '1w', label: '1W' },
    { key: '1m', label: '1M' },
    { key: '3m', label: '3M' },
    { key: 'all', label: 'ALL' },
  ],
};

export function HistoryChart({
  vaultId,
  metric,
  title,
  unit = 'SUI',
}: {
  vaultId: string;
  metric: Metric;
  title: string;
  unit?: string;
}) {
  const [range, setRange] = useState(metric === 'price' ? '1w' : '1w');
  const { data } = useHistory(vaultId, range);
  const points = data ?? [];

  const accessor = (p: HistoryPoint) =>
    metric === 'price' ? p.priceUsd : metric === 'sui' ? p.sharePrice : p.apr * 100;
  const values = points.map(accessor);
  const peak = values.length ? Math.max(...values) : 0;
  // Span the data covers; if under ~36h, label ticks by time instead of weekday.
  const span = points.length ? points[points.length - 1]!.ts - points[0]!.ts : 0;
  const tickFmt = span > 0 && span < 36 * 3600e3 ? timeLabel : dayLabel;

  return (
    <SectionCard
      title={title}
      action={
        <div className="flex gap-1 text-[11px]">
          {RANGES[metric].map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={clsx(
                'px-2.5 py-1 rounded',
                range === r.key
                  ? 'bg-[var(--color-surface-3)] text-[var(--color-fg)]'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]',
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      }
    >
      {metric === 'apy' && peak > 0 && (
        <div className="px-5 pt-4 text-2xl font-semibold text-[var(--color-fg)]">{peak.toFixed(2)}%</div>
      )}
      <div className="h-[260px] px-2 pb-2 pt-2">
        {points.length < 2 ? (
          <div className="h-full flex items-center justify-center text-xs text-[var(--color-muted)]">
            Collecting data… the indexer builds history as it runs.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id={`g-${metric}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#86efac" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#86efac" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="ts"
                tickFormatter={tickFmt}
                tick={{ fill: '#7c7c7c', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                minTickGap={50}
              />
              <YAxis
                orientation="right"
                domain={['auto', 'auto']}
                tick={{ fill: '#7c7c7c', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={64}
                tickFormatter={(v) =>
                  metric === 'price'
                    ? `$${Number(v).toFixed(2)}`
                    : metric === 'sui'
                      ? Number(v).toFixed(6)
                      : `${Number(v).toFixed(1)}%`
                }
              />
              <Tooltip
                contentStyle={{
                  background: '#141414',
                  border: '1px solid #303030',
                  borderRadius: 8,
                  fontSize: 12,
                  fontFamily: 'var(--font-geist-mono)',
                }}
                labelFormatter={(ts) => new Date(ts as number).toLocaleString()}
                formatter={(v: number) => [
                  metric === 'price' ? `$${v.toFixed(4)}` : metric === 'sui' ? `${v.toFixed(7)} ${unit}` : `${v.toFixed(2)}%`,
                  title,
                ]}
              />
              <Area
                type="monotone"
                dataKey={accessor}
                stroke="#86efac"
                strokeWidth={2}
                fill={`url(#g-${metric})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </SectionCard>
  );
}

export function SectionCard({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="glass rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--color-border)]">
        <h3 className="text-xs tracking-[0.15em] text-[var(--color-muted)]">{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}
