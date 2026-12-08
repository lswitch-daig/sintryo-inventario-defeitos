import type { DefectiveMachine, MachineStatus, Severity } from '../types/machine';

export const TEST_USER = {
  email: 'inventario@sintryo.com',
  name: 'Operador Inventário Sintryo',
};

export const SEVERITY_META: Record<
  Severity,
  { label: string; badgeClass: string; dotColor: string; rank: number }
> = {
  critica: {
    label: 'Crítica',
    badgeClass: 'sev-critica',
    dotColor: '#ff4d6d',
    rank: 4,
  },
  alta: {
    label: 'Alta',
    badgeClass: 'sev-alta',
    dotColor: '#ff9f1c',
    rank: 3,
  },
  media: {
    label: 'Média',
    badgeClass: 'sev-media',
    dotColor: '#eab308',
    rank: 2,
  },
  baixa: {
    label: 'Baixa',
    badgeClass: 'sev-baixa',
    dotColor: '#38bdf8',
    rank: 1,
  },
};

export const STATUS_META: Record<
  MachineStatus,
  { label: string; badgeClass: string }
> = {
  em_triagem: { label: 'Em Triagem', badgeClass: 'st-triagem' },
  aguardando_peca: { label: 'Aguardando Peça', badgeClass: 'st-peca' },
  em_reparo: { label: 'Em Reparo', badgeClass: 'st-reparo' },
  condenada: { label: 'Condenada / Baixa', badgeClass: 'st-condenada' },
};

export const CATEGORIES = [
  'Desktop',
  'Notebook',
  'Workstation',
  'Servidor',
  'All-in-One',
  'Mini PC',
];

export const INITIAL_MOCK_MACHINES: DefectiveMachine[] = [];
