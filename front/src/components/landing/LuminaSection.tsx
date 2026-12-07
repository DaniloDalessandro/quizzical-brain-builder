'use client';

import { useInView } from '@/hooks/useInView';
import { LuminaMark } from '@/components/brand/LuminaMark';

/**
 * Secao institucional "Um produto Lumina", ultima secao da landing.
 */
export function LuminaSection() {
  const { ref, inView } = useInView();

  return (
    <section id="lumina" aria-label="Um produto Lumina" className="pb-14">
      <div className="container">
        <div
          ref={ref}
          className="flex flex-col items-center gap-6 rounded-3xl border border-border bg-card p-6 text-center transition-all duration-700 sm:p-10 md:flex-row md:gap-10 md:text-left"
          style={{ opacity: inView ? 1 : 0, transform: inView ? 'translateY(0)' : 'translateY(16px)' }}
        >
          <div className="flex shrink-0 items-center gap-3">
            <LuminaMark variant="light" className="h-14 w-14 dark:hidden" />
            <LuminaMark variant="dark" className="hidden h-14 w-14 dark:block" />
            <div className="leading-none">
              <div className="text-2xl font-extrabold tracking-[0.16em] text-[#0F1B3D] dark:text-white">
                LUMINA
              </div>
              <div className="mt-1.5 text-[10px] font-medium tracking-[0.32em] text-[#6E7480] dark:text-[#A8AEBD]">
                TECNOLOGIA
              </div>
            </div>
          </div>

          <div className="hidden h-16 w-px bg-border md:block" />

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#1442C8] dark:text-[#3D7BFF]">
              Um produto Lumina
            </p>
            <p className="text-lg font-semibold leading-snug text-foreground sm:text-xl">
              O NexusIA é desenvolvido pela Lumina, indústria de software e inteligência de negócio.
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Tecnologia e dados a serviço de quem estuda para conquistar a aprovação.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
