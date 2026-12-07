'use client';

import type { CSSProperties, HTMLAttributes } from 'react';
import { Skeleton } from '@/components/ui/skeleton';

/* ─────────────────────────────────────────────────────────────────────────────
   Helpers
───────────────────────────────────────────────────────────────────────────── */

function Sk(props: HTMLAttributes<HTMLDivElement>) {
  return <Skeleton {...props} />;
}

/* ─────────────────────────────────────────────────────────────────────────────
   DashboardSkeleton
   Matches: DashboardHome.tsx layout
   3 KPI cards → quick-access grid → simulado cards grid
───────────────────────────────────────────────────────────────────────────── */

export function DashboardSkeleton() {
  return (
    <div className="container flex flex-col gap-6 py-6">
      {/* KPI row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[0, 1, 2].map(i => (
          <div key={i} className="rounded-xl border border-border/60 bg-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <Sk className="h-4 w-28" />
              <Sk className="h-5 w-5 rounded" />
            </div>
            <Sk className="h-9 w-16" />
            <Sk className="h-3 w-36" />
          </div>
        ))}
      </div>

      {/* Quick access tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {[0, 1, 2, 3, 4, 5].map(i => (
          <div key={i} className="flex flex-col items-center gap-2 p-4 rounded-xl border border-border/60 bg-card">
            <Sk className="w-10 h-10 rounded-lg" />
            <Sk className="h-3.5 w-20" />
            <Sk className="h-3 w-14" />
          </div>
        ))}
      </div>

      {/* Section header */}
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <Sk className="h-7 w-44" />
          <Sk className="h-3.5 w-28" />
        </div>
        <div className="flex items-center gap-2">
          <Sk className="h-8 w-20 rounded-lg" />
          <Sk className="h-8 w-8 rounded-lg" />
          <Sk className="h-8 w-8 rounded-lg" />
        </div>
      </div>

      {/* Quiz cards grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[0, 1, 2, 3, 4, 5].map(i => (
          <div key={i} className="rounded-xl border border-border/60 bg-card p-4 space-y-3 h-[180px]">
            <div className="flex gap-1.5">
              <Sk className="h-5 w-16 rounded-full" />
              <Sk className="h-5 w-12 rounded-full" />
            </div>
            <Sk className="h-4 w-4/5" />
            <Sk className="h-3.5 w-3/5" />
            <Sk className="h-3.5 w-2/5" />
            <Sk className="h-8 w-full rounded-lg mt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   SimuladosSkeleton
   Matches: simulados/page.tsx & meus-simulados/page.tsx
   Header → search → filters → card grid
───────────────────────────────────────────────────────────────────────────── */

export function SimuladosSkeleton() {
  return (
    <div className="container py-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div />
        <div className="flex items-center gap-2">
          <Sk className="h-9 w-40 rounded-lg" />
          <Sk className="h-9 w-32 rounded-lg" />
          <Sk className="h-9 w-20 rounded-lg" />
        </div>
      </div>

      {/* Search */}
      <div className="flex justify-center">
        <Sk className="w-full max-w-2xl h-12 rounded-xl" />
      </div>

      {/* Filters bar */}
      <div className="flex items-center gap-2 p-3 bg-muted/30 border border-border/50 rounded-xl">
        {[32, 32, 36, 32].map((w, i) => (
          <Sk key={i} className={`h-8 w-${w} rounded-lg`} style={{ width: `${w * 4}px` }} />
        ))}
      </div>

      {/* Chips placeholder */}
      <div className="min-h-[28px]" />

      {/* Result count */}
      <Sk className="h-4 w-32" />

      {/* Card grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 9 }).map((_, i) => (
          <MyQuizCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   MyQuizCardSkeleton
   Matches: MyQuizCard.tsx layout
───────────────────────────────────────────────────────────────────────────── */

export function MyQuizCardSkeleton() {
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-4 space-y-3 h-[220px]">
      {/* Status badges */}
      <div className="flex gap-1.5">
        <Sk className="h-5 w-20 rounded-full" />
        <Sk className="h-5 w-14 rounded-full" />
      </div>
      {/* Title */}
      <div className="space-y-1.5">
        <Sk className="h-4 w-full" />
        <Sk className="h-4 w-4/5" />
      </div>
      {/* Meta */}
      <div className="space-y-1">
        <Sk className="h-3 w-2/5" />
        <Sk className="h-3 w-3/5" />
        <Sk className="h-3 w-1/3" />
      </div>
      {/* Actions */}
      <div className="flex gap-2 pt-1">
        <Sk className="h-8 flex-1 rounded-lg" />
        <Sk className="h-8 w-8 rounded-lg" />
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   TableSkeleton
   Matches: DataTable-based pages (perguntas, admin pages)
   Page header → column headers → table rows
───────────────────────────────────────────────────────────────────────────── */

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="container py-8 space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Sk className="h-14 w-14 rounded-xl" />
          <div className="space-y-1.5">
            <Sk className="h-5 w-40" />
            <Sk className="h-3.5 w-28" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Sk className="h-9 w-36 rounded-lg" />
          <Sk className="h-9 w-28 rounded-lg" />
        </div>
      </div>

      {/* Table container */}
      <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
        {/* Column headers */}
        <div className="flex items-center gap-4 px-4 py-3 bg-muted/40 border-b border-border/60">
          {[200, 100, 120, 120, 100, 80, 60].map((w, i) => (
            <Sk key={i} className="h-3.5 rounded" style={{ width: w }} />
          ))}
        </div>

        {/* Rows */}
        <div className="divide-y divide-border/40">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-3.5">
              <Sk className="h-4 rounded" style={{ width: 200, opacity: 1 - i * 0.05 }} />
              <Sk className="h-5 w-24 rounded-full" style={{ opacity: 1 - i * 0.05 }} />
              <Sk className="h-4 w-28" style={{ opacity: 1 - i * 0.05 }} />
              <Sk className="h-4 w-28" style={{ opacity: 1 - i * 0.05 }} />
              <Sk className="h-4 w-24" style={{ opacity: 1 - i * 0.05 }} />
              <Sk className="h-5 w-16 rounded-full ml-auto" style={{ opacity: 1 - i * 0.05 }} />
              <div className="flex gap-1">
                <Sk className="h-7 w-7 rounded-md" />
                <Sk className="h-7 w-7 rounded-md" />
              </div>
            </div>
          ))}
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-border/60 bg-muted/20">
          <Sk className="h-4 w-32" />
          <div className="flex gap-1.5">
            {[0, 1, 2, 3, 4].map(i => (
              <Sk key={i} className="h-8 w-8 rounded-lg" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   RankingSkeleton
   Matches: ranking/page.tsx layout
   Sidebar (stats + nav) | Banner + sort + ranking list
───────────────────────────────────────────────────────────────────────────── */

export function RankingSkeleton() {
  return (
    <div style={{ height: '100%', background: 'hsl(var(--background))' }}>
      <div style={{ height: '100%', width: '100%', maxWidth: 1240, margin: '0 auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>

        {/* Hero */}
        <Sk className="!rounded-[22px]" style={{ height: 110, width: '100%', flexShrink: 0 } as CSSProperties} />

        {/* Stats strip */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3" style={{ flexShrink: 0 }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl border p-3.5" style={{ borderColor: 'hsl(var(--border))', background: 'hsl(var(--card))' }}>
              <Sk className="h-9 w-9 !rounded-[11px]" />
              <div className="space-y-1.5">
                <Sk className="h-5 w-10" />
                <Sk className="h-2.5 w-16" />
              </div>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-between gap-3" style={{ flexShrink: 0 }}>
          <Sk className="h-10 w-72 !rounded-[12px]" />
          <div className="flex items-center gap-2.5">
            <Sk className="h-10 w-64 !rounded-[12px]" />
            {Array.from({ length: 3 }).map((_, i) => (
              <Sk key={i} className="h-10 w-10 !rounded-[12px]" />
            ))}
            <Sk className="h-10 w-28 !rounded-[12px]" />
          </div>
        </div>

        {/* Scroll area */}
        <div className="flex flex-col gap-3.5" style={{ flex: 1, minHeight: 0 }}>
          {/* Podium */}
          <div className="rounded-[22px] border p-5 pb-0" style={{ borderColor: 'hsl(var(--border))', background: 'hsl(var(--card))', flexShrink: 0 }}>
            <Sk className="h-3 w-24 mx-auto mb-5" />
            <div className="grid grid-cols-3 items-end gap-4 max-w-[620px] mx-auto">
              <div className="flex flex-col items-center gap-2">
                <Sk className="!rounded-full" style={{ width: 60, height: 60 } as CSSProperties} />
                <Sk className="h-3.5 w-16" />
                <Sk className="h-5 w-12" />
                <Sk className="!rounded-t-[14px]" style={{ width: '100%', height: 78 } as CSSProperties} />
              </div>
              <div className="flex flex-col items-center gap-2">
                <Sk className="!rounded-full" style={{ width: 78, height: 78 } as CSSProperties} />
                <Sk className="h-4 w-20" />
                <Sk className="h-6 w-14" />
                <Sk className="!rounded-t-[14px]" style={{ width: '100%', height: 116 } as CSSProperties} />
              </div>
              <div className="flex flex-col items-center gap-2">
                <Sk className="!rounded-full" style={{ width: 60, height: 60 } as CSSProperties} />
                <Sk className="h-3.5 w-16" />
                <Sk className="h-5 w-12" />
                <Sk className="!rounded-t-[14px]" style={{ width: '100%', height: 58 } as CSSProperties} />
              </div>
            </div>
          </div>

          {/* Rows */}
          <div className="flex flex-col gap-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-3 px-4.5 py-3 rounded-[14px] border"
                style={{ borderColor: 'hsl(var(--border))', background: 'hsl(var(--card))', opacity: 1 - i * 0.06 }}
              >
                <div className="flex items-center gap-3.5">
                  <Sk className="w-8 h-4" />
                  <Sk className="!rounded-full" style={{ width: 36, height: 36 } as CSSProperties} />
                  <div className="space-y-1.5">
                    <Sk className="h-4 w-40" />
                    <Sk className="h-2.5 w-44" />
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <Sk className="h-2.5 w-24" />
                  <Sk className="h-4 w-12" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   ProfileSkeleton
   Matches: profile/page.tsx layout
───────────────────────────────────────────────────────────────────────────── */

export function ProfileSkeleton() {
  return (
    <div className="container py-8 max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Sk className="h-8 w-8 rounded-lg" />
        <Sk className="h-7 w-40" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
        {/* Left: avatar card */}
        <div className="rounded-xl border border-border/60 bg-card p-6 space-y-4">
          <div className="flex flex-col items-center gap-3">
            <Sk className="w-24 h-24 rounded-full" />
            <Sk className="h-5 w-36" />
            <Sk className="h-4 w-48" />
          </div>
          <div className="space-y-2 pt-2">
            {[0, 1, 2, 3].map(i => (
              <div key={i} className="flex items-center gap-2">
                <Sk className="h-4 w-4 rounded" />
                <Sk className="h-3.5 w-32" />
              </div>
            ))}
          </div>
          <Sk className="h-9 w-full rounded-lg" />
        </div>

        {/* Right: form sections */}
        <div className="space-y-5">
          {[
            { title: 36, fields: [[48, 48], [48, 48], [100]] },
            { title: 36, fields: [[48, 48], [100]] },
            { title: 36, fields: [[48, 48], [48, 48]] },
          ].map((section, si) => (
            <div key={si} className="rounded-xl border border-border/60 bg-card p-5 space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-border/40">
                <Sk className="h-5 w-5 rounded" />
                <Sk className="h-5 w-36" />
              </div>
              {section.fields.map((row, ri) => (
                <div key={ri} className={`grid gap-4 ${row.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {row.map((_, fi) => (
                    <div key={fi} className="space-y-1.5">
                      <Sk className="h-4 w-24" />
                      <Sk className="h-10 w-full rounded-lg" />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}

          {/* Save button */}
          <div className="flex justify-end">
            <Sk className="h-10 w-36 rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}


/* ─────────────────────────────────────────────────────────────────────────────
   InformacoesSkeleton
   Matches: simulados/[id]/informacoes layout
   Header → KPI row → 2-col grid (info + sidebar)
───────────────────────────────────────────────────────────────────────────── */

export function InformacoesSkeleton() {
  return (
    <div className="container py-6 space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Sk className="h-8 w-8 rounded-lg" />
          <div className="space-y-1.5">
            <Sk className="h-6 w-64" />
            <Sk className="h-3.5 w-40" />
          </div>
        </div>
        <div className="flex gap-2">
          <Sk className="h-9 w-28 rounded-lg" />
          <Sk className="h-9 w-28 rounded-lg" />
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
        {[0, 1, 2, 3, 4, 5].map(i => (
          <div key={i} className="rounded-xl border border-border/60 bg-card p-3 space-y-1.5">
            <Sk className="h-3 w-3 rounded" />
            <Sk className="h-6 w-12" />
            <Sk className="h-3 w-16" />
          </div>
        ))}
      </div>

      {/* Main content grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4">
        {/* Left: info cards */}
        <div className="space-y-4">
          {[4, 3, 5].map((lines, ci) => (
            <div key={ci} className="rounded-xl border border-border/60 bg-card p-5 space-y-3">
              <div className="flex items-center gap-2 pb-3 border-b border-border/40">
                <Sk className="h-4 w-4 rounded" />
                <Sk className="h-4 w-32" />
              </div>
              {Array.from({ length: lines }).map((_, li) => (
                <div key={li} className="flex items-center justify-between">
                  <Sk className="h-3.5 w-32" />
                  <Sk className="h-4 w-24" />
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Right: sidebar */}
        <div className="space-y-4">
          {[0, 1].map(i => (
            <div key={i} className="rounded-xl border border-border/60 bg-card p-4 space-y-3">
              <Sk className="h-4 w-28" />
              {Array.from({ length: 3 }).map((_, j) => (
                <div key={j} className="space-y-1.5">
                  <div className="flex justify-between">
                    <Sk className="h-3.5 w-24" />
                    <Sk className="h-3.5 w-10" />
                  </div>
                  <Sk className="h-1.5 w-full rounded-full" />
                </div>
              ))}
            </div>
          ))}
          <Sk className="h-10 w-full rounded-xl" />
          <Sk className="h-10 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   GabaritoSkeleton
   Matches: gabarito/[participationId]/page.tsx layout
───────────────────────────────────────────────────────────────────────────── */

export function GabaritoSkeleton() {
  return (
    <div style={{ height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'hsl(var(--background))' }}>
      {/* Header */}
      <div style={{ flexShrink: 0, background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))', padding: '12px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 13, minWidth: 0 }}>
          <Sk className="!rounded-[14px]" style={{ width: 44, height: 44 } as CSSProperties} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Sk style={{ width: 160, height: 16 } as CSSProperties} />
            <Sk style={{ width: 220, height: 12 } as CSSProperties} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Sk className="!rounded-[11px]" style={{ width: 96, height: 38 } as CSSProperties} />
          <Sk className="!rounded-[11px]" style={{ width: 96, height: 38 } as CSSProperties} />
        </div>
      </div>

      {/* Stats strip */}
      <div style={{ flexShrink: 0, background: 'hsl(var(--card))', borderBottom: '1px solid hsl(var(--border))', padding: '12px 22px', display: 'flex', alignItems: 'center', gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 13, paddingRight: 18, borderRight: '1px solid hsl(var(--border))' }}>
          <Sk className="!rounded-full" style={{ width: 62, height: 62 } as CSSProperties} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Sk style={{ width: 60, height: 10 } as CSSProperties} />
            <Sk style={{ width: 100, height: 20 } as CSSProperties} />
          </div>
        </div>
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '10px 14px', borderRadius: 14, border: '1px solid hsl(var(--border))', background: 'hsl(var(--muted) / 0.4)' }}>
              <Sk className="!rounded-[9px]" style={{ width: 32, height: 32 } as CSSProperties} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Sk style={{ width: 30, height: 18 } as CSSProperties} />
                <Sk style={{ width: 48, height: 10 } as CSSProperties} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Body */}
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 300px', gap: 16, padding: '16px 22px' }} className="!grid-cols-1 lg:!grid-cols-[minmax(0,1fr)_300px]">
        {/* Main */}
        <div style={{ borderRadius: 20, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', boxShadow: 'var(--shadow-sm)', padding: '22px 26px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Sk style={{ width: 180, height: 24 } as CSSProperties} />
            <Sk className="!rounded-full" style={{ width: 110, height: 28 } as CSSProperties} />
          </div>
          <Sk style={{ width: '90%', height: 14 } as CSSProperties} />
          <Sk style={{ width: '70%', height: 14 } as CSSProperties} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 8 }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <Sk key={i} className="!rounded-[13px]" style={{ width: '100%', height: 48 } as CSSProperties} />
            ))}
          </div>
          <Sk className="!rounded-[16px]" style={{ width: '100%', height: 96, marginTop: 8 } as CSSProperties} />
        </div>

        {/* Sidebar */}
        <div style={{ borderRadius: 20, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', boxShadow: 'var(--shadow-sm)', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Sk style={{ width: 140, height: 16 } as CSSProperties} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
            {Array.from({ length: 15 }).map((_, i) => (
              <Sk key={i} className="!rounded-[11px]" style={{ height: 40 } as CSSProperties} />
            ))}
          </div>
          <div style={{ height: 1, background: 'hsl(var(--border))', margin: '4px 0' }} />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Sk className="!rounded-[5px]" style={{ width: 14, height: 14 } as CSSProperties} />
              <Sk style={{ flex: 1, height: 12 } as CSSProperties} />
              <Sk style={{ width: 24, height: 14 } as CSSProperties} />
            </div>
          ))}
          <Sk className="!rounded-[14px]" style={{ width: '100%', height: 70, marginTop: 8 } as CSSProperties} />
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   ParticiparSkeleton
   Matches: participar/page.tsx - quiz taking screen
   Left panel (info) + right area (question)
───────────────────────────────────────────────────────────────────────────── */

export function ParticiparSkeleton() {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-4 py-3 border-b border-border/60 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Sk className="h-8 w-8 rounded-lg" />
          <Sk className="h-5 w-48" />
        </div>
        <div className="flex items-center gap-2">
          <Sk className="h-8 w-24 rounded-lg" />
          <Sk className="h-8 w-20 rounded-lg" />
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Side panel */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-border/60 p-4 gap-3">
          <Sk className="h-4 w-24" />
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: 15 }).map((_, i) => (
              <Sk key={i} className="h-8 w-8 rounded-lg" />
            ))}
          </div>
          <Sk className="h-px w-full mt-2" />
          <div className="space-y-2">
            <Sk className="h-4 w-20" />
            <Sk className="h-2 w-full rounded-full" />
          </div>
        </aside>

        {/* Question area */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-2xl mx-auto space-y-6">
            {/* Question counter */}
            <div className="flex items-center justify-between">
              <Sk className="h-5 w-28" />
              <Sk className="h-5 w-20" />
            </div>

            {/* Question text */}
            <div className="rounded-xl border border-border/60 bg-card p-5 space-y-2">
              <Sk className="h-4 w-full" />
              <Sk className="h-4 w-full" />
              <Sk className="h-4 w-4/5" />
              <Sk className="h-4 w-3/5" />
            </div>

            {/* Options */}
            <div className="space-y-2.5">
              {[0, 1, 2, 3].map(i => (
                <div key={i} className="flex items-center gap-3 p-3.5 rounded-xl border border-border/60 bg-card">
                  <Sk className="h-6 w-6 rounded-full shrink-0" />
                  <Sk className="h-4 flex-1" />
                </div>
              ))}
            </div>

            {/* Navigation */}
            <div className="flex items-center justify-between pt-2">
              <Sk className="h-10 w-28 rounded-lg" />
              <Sk className="h-10 w-32 rounded-lg" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   AdminPageSkeleton
   Matches: admin/* pages - header + table
───────────────────────────────────────────────────────────────────────────── */

export function AdminPageSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <TableSkeleton rows={rows} />
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
   DisponiveisSkeleton
   Matches: simulados/disponiveis/page.tsx
───────────────────────────────────────────────────────────────────────────── */

export function DisponiveisSkeleton() {
  return (
    <div className="container py-8 space-y-6">
      {/* Header */}
      <div className="text-center space-y-2">
        <Sk className="h-8 w-64 mx-auto" />
        <Sk className="h-4 w-80 mx-auto" />
      </div>

      {/* Search + filters */}
      <div className="space-y-3">
        <Sk className="h-12 w-full max-w-xl mx-auto rounded-xl" />
        <div className="flex flex-wrap justify-center gap-2">
          {[0, 1, 2, 3, 4].map(i => (
            <Sk key={i} className="h-8 w-28 rounded-full" />
          ))}
        </div>
      </div>

      {/* Card grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 9 }).map((_, i) => (
          <MyQuizCardSkeleton key={i} />
        ))}
      </div>

      {/* Pagination */}
      <div className="flex justify-center gap-2 pt-2">
        {[0, 1, 2, 3, 4].map(i => (
          <Sk key={i} className="h-8 w-8 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
