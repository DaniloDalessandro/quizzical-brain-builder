'use client';

import { Brain, Zap, BookOpen, BarChart2 } from 'lucide-react';
import { useInView } from '@/hooks/useInView';

const items = [
  { value: '2',     label: 'módulos principais',          icon: Brain,    color: 'text-primary'   },
  { value: 'IA',    label: 'para simulados e quizzes',    icon: Zap,      color: 'text-accent'    },
  { value: '100%',  label: 'gratuito para sempre',         icon: BookOpen, color: 'text-green-500' },
  { value: '∞',     label: 'questões e sessões',          icon: BarChart2,color: 'text-blue-500'  },
];

export function StatsSection() {
  const { ref, inView } = useInView();

  return (
    <section className="py-16 border-y border-border/50 bg-muted/20">
      <div ref={ref} className="container">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
          {items.map((item, i) => (
            <div
              key={item.label}
              className="text-center transition-all duration-700"
              style={{
                opacity: inView ? 1 : 0,
                transform: inView ? 'translateY(0)' : 'translateY(24px)',
                transitionDelay: `${i * 100}ms`,
              }}
            >
              <div className="flex justify-center mb-3">
                <div className="w-12 h-12 rounded-xl bg-background border flex items-center justify-center shadow-sm">
                  <item.icon className={`h-6 w-6 ${item.color}`} />
                </div>
              </div>
              <p className={`text-4xl font-black ${item.color}`}>{item.value}</p>
              <p className="text-sm text-muted-foreground mt-1">{item.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
