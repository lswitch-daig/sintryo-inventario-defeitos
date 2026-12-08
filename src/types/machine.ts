export type Severity = 'critica' | 'alta' | 'media' | 'baixa';

export type MachineStatus =
  | 'em_triagem'
  | 'aguardando_peca'
  | 'em_reparo'
  | 'condenada';

export interface DefectiveMachine {
  id: string;
  asset_tag: string;
  name: string;
  category: string;
  sector: string;
  defect_summary: string;
  defect_details: string;
  severity: Severity;
  status: MachineStatus;
  downtime_hours: number;
  estimated_cost: number;
  reported_by: string;
  reported_at: string;
  updated_at: string;
}

export interface NewMachineInput {
  asset_tag: string;
  name: string;
  category: string;
  sector: string;
  defect_summary: string;
  defect_details: string;
  severity: Severity;
  status: MachineStatus;
  downtime_hours: number;
  estimated_cost: number;
  reported_by: string;
}

export type DataSourceMode = 'supabase' | 'node-api' | 'local-demo';
