import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Clock, Cpu, DollarSign, Flame } from 'lucide-react';
import type { DefectiveMachine } from '../types/machine';

interface KpiCardsProps {
  machines: DefectiveMachine[];
}

export function KpiCards({ machines }: KpiCardsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const totalRef = useRef<HTMLDivElement>(null);
  const criticalRef = useRef<HTMLDivElement>(null);
  const hoursRef = useRef<HTMLDivElement>(null);
  const costRef = useRef<HTMLDivElement>(null);

  const totalCount = machines.length;
  const criticalHighCount = machines.filter(
    (m) => m.severity === 'critica' || m.severity === 'alta'
  ).length;
  const totalHours = machines.reduce((acc, m) => acc + Number(m.downtime_hours || 0), 0);
  const totalCost = machines.reduce((acc, m) => acc + Number(m.estimated_cost || 0), 0);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.kpi-card',
        { y: 18, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.55,
          stagger: 0.08,
          ease: 'power3.out',
        }
      );

      const animateCounter = (
        el: HTMLDivElement | null,
        target: number,
        formatter: (val: number) => string
      ) => {
        if (!el) return;
        const obj = { val: 0 };
        gsap.to(obj, {
          val: target,
          duration: 0.9,
          ease: 'power2.out',
          onUpdate: () => {
            el.textContent = formatter(obj.val);
          },
        });
      };

      animateCounter(totalRef.current, totalCount, (v) => Math.round(v).toString());
      animateCounter(criticalRef.current, criticalHighCount, (v) =>
        Math.round(v).toString()
      );
      animateCounter(hoursRef.current, totalHours, (v) => `${Math.round(v)}h`);
      animateCounter(costRef.current, totalCost, (v) =>
        new Intl.NumberFormat('pt-BR', {
          style: 'currency',
          currency: 'BRL',
          maximumFractionDigits: 0,
        }).format(v)
      );
    }, containerRef);

    return () => ctx.revert();
  }, [totalCount, criticalHighCount, totalHours, totalCost]);

  return (
    <div ref={containerRef} className="kpi-grid">
      <div className="kpi-card">
        <div className="kpi-top">
          <span className="kpi-label">Máquinas Defeituosas</span>
          <span className="kpi-icon" style={{ color: '#f97316' }}>
            <Cpu size={18} />
          </span>
        </div>
        <div ref={totalRef} className="kpi-value">
          {totalCount}
        </div>
        <div className="kpi-foot">Ativos exclusivamente fora de operação</div>
      </div>

      <div className="kpi-card">
        <div className="kpi-top">
          <span className="kpi-label">Críticas &amp; Altas</span>
          <span className="kpi-icon" style={{ color: '#fb7185' }}>
            <Flame size={18} />
          </span>
        </div>
        <div ref={criticalRef} className="kpi-value">
          {criticalHighCount}
        </div>
        <div className="kpi-foot">Prioridade imediata de engenharia</div>
      </div>

      <div className="kpi-card">
        <div className="kpi-top">
          <span className="kpi-label">Downtime Acumulado</span>
          <span className="kpi-icon" style={{ color: '#38bdf8' }}>
            <Clock size={18} />
          </span>
        </div>
        <div ref={hoursRef} className="kpi-value">
          {totalHours}h
        </div>
        <div className="kpi-foot">Horas totais de parada registrada</div>
      </div>

      <div className="kpi-card">
        <div className="kpi-top">
          <span className="kpi-label">Impacto Estimado</span>
          <span className="kpi-icon" style={{ color: '#facc15' }}>
            <DollarSign size={18} />
          </span>
        </div>
        <div ref={costRef} className="kpi-value">
          R$ {totalCost.toLocaleString('pt-BR')}
        </div>
        <div className="kpi-foot">Previsão de peças e mão de obra</div>
      </div>
    </div>
  );
}
