export interface Z440Part {
  id: string;
  name: string;
  partNumber: string;
  condition: 'Nova' | 'Usada / Recondicionada';
  category:
    | 'Placa-mãe'
    | 'Alimentação'
    | 'Processador'
    | 'Memória'
    | 'Armazenamento'
    | 'Vídeo'
    | 'Refrigeração';
  priceMin: number;
  priceMax: number;
  averagePrice: number;
  relatedSymptoms: string[];
}

export const HP_Z440_SPECS = {
  model: 'HP Z440 Workstation',
  chipset: 'Intel C612',
  socket: 'LGA 2011-3 (R3)',
  supportedCpus: 'Intel Xeon E5-1600 / E5-2600 v3 e v4 (até 8 núcleos / 16 threads)',
  memory: '8 slots DIMM · DDR4 ECC Registered (RDIMM) 2133/2400 MHz até 128 GB',
  storage: '6x SATA 6 Gb/s (RAID 0/1/5/10) + suporte M.2 PCIe via adaptador',
  psu: '525W (85% eff.) ou 700W (90% eff. Active PFC)',
  expansion: '2x PCIe Gen3 x16, 1x PCIe Gen3 x8, 1x PCIe Gen2 x4, 1x PCIe Gen2 x1, 1x PCI',
};

export const HP_Z440_PARTS: Z440Part[] = [
  {
    id: 'z440-mobo',
    name: 'Placa-mãe HP Z440 (Intel C612 / LGA 2011-3)',
    partNumber: '761514-001 / 710324-001',
    condition: 'Usada / Recondicionada',
    category: 'Placa-mãe',
    priceMin: 500,
    priceMax: 1050,
    averagePrice: 780,
    relatedSymptoms: ['Não liga', 'Desliga sozinho', 'Porta USB / HDMI com falha', 'Sem rede / Wi-Fi'],
  },
  {
    id: 'z440-psu-700',
    name: 'Fonte HP Z440 700W 90% (Delta DPS-700AB-1)',
    partNumber: '719795-001 / 809053-001',
    condition: 'Usada / Recondicionada',
    category: 'Alimentação',
    priceMin: 350,
    priceMax: 700,
    averagePrice: 525,
    relatedSymptoms: ['Não liga', 'Desliga sozinho'],
  },
  {
    id: 'z440-psu-525',
    name: 'Fonte HP Z440 525W Padrão (85% Eficiência)',
    partNumber: '719794-001',
    condition: 'Usada / Recondicionada',
    category: 'Alimentação',
    priceMin: 300,
    priceMax: 460,
    averagePrice: 380,
    relatedSymptoms: ['Não liga', 'Desliga sozinho'],
  },
  {
    id: 'z440-cpu',
    name: 'Processador Intel Xeon E5-1650 v4 / E5-2680 v4',
    partNumber: 'LGA 2011-3 (v3/v4)',
    condition: 'Usada / Recondicionada',
    category: 'Processador',
    priceMin: 60,
    priceMax: 150,
    averagePrice: 110,
    relatedSymptoms: ['Lentidão extrema', 'Tela azul (BSOD)', 'Superaquecimento'],
  },
  {
    id: 'z440-ram-16',
    name: 'Memória 16GB DDR4 ECC Registered (RDIMM)',
    partNumber: '2133 / 2400 MHz ECC',
    condition: 'Usada / Recondicionada',
    category: 'Memória',
    priceMin: 150,
    priceMax: 350,
    averagePrice: 250,
    relatedSymptoms: ['Tela azul (BSOD)', 'Não liga', 'Lentidão extrema'],
  },
  {
    id: 'z440-cooler',
    name: 'Cooler / Dissipador HP Z440 (Heatsink + Fan)',
    partNumber: '749554-001',
    condition: 'Usada / Recondicionada',
    category: 'Refrigeração',
    priceMin: 200,
    priceMax: 450,
    averagePrice: 325,
    relatedSymptoms: ['Superaquecimento', 'Barulho no cooler', 'Desliga sozinho'],
  },
  {
    id: 'z440-gpu-p5000',
    name: 'Placa de Vídeo NVIDIA Quadro P5000 16GB',
    partNumber: 'Quadro P5000 16GB',
    condition: 'Usada / Recondicionada',
    category: 'Vídeo',
    priceMin: 2500,
    priceMax: 4500,
    averagePrice: 3500,
    relatedSymptoms: ['Sem vídeo', 'Porta USB / HDMI com falha'],
  },
  {
    id: 'z440-gpu-k5200',
    name: 'Placa de Vídeo NVIDIA Quadro K5200 8GB',
    partNumber: 'Quadro K5200 8GB',
    condition: 'Usada / Recondicionada',
    category: 'Vídeo',
    priceMin: 750,
    priceMax: 1850,
    averagePrice: 1300,
    relatedSymptoms: ['Sem vídeo', 'Porta USB / HDMI com falha'],
  },
  {
    id: 'z440-ssd-nvme',
    name: 'SSD NVMe M.2 500GB (Kingston NV3) + Adaptador PCIe x4',
    partNumber: 'NV3 500GB + PCIe x4',
    condition: 'Nova',
    category: 'Armazenamento',
    priceMin: 700,
    priceMax: 930,
    averagePrice: 810,
    relatedSymptoms: ['SSD / HD com erro', 'Lentidão extrema', 'Tela azul (BSOD)'],
  },
];

export function calculateZ440RepairEstimate(selectedPartIds: string[]): {
  partsTotal: number;
  totalCost: number;
  selectedParts: Z440Part[];
} {
  const selectedParts = HP_Z440_PARTS.filter((p) =>
    selectedPartIds.includes(p.id)
  );
  const partsTotal = selectedParts.reduce((sum, p) => sum + p.averagePrice, 0);
  return {
    partsTotal,
    totalCost: partsTotal,
    selectedParts,
  };
}

export function suggestZ440PartsFromSymptoms(symptoms: string[]): string[] {
  if (symptoms.length === 0) return [];
  const matched = new Set<string>();
  for (const part of HP_Z440_PARTS) {
    if (part.relatedSymptoms.some((s) => symptoms.includes(s))) {
      matched.add(part.id);
    }
  }
  return Array.from(matched);
}
