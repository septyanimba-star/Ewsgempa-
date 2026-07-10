export interface BMKGGempa {
  Tanggal: string;
  Jam: string;
  DateTime: string;
  Coordinates: string;
  Lintang: string;
  Bujur: string;
  Magnitude: string;
  Kedalaman: string;
  Wilayah: string;
  Potensi?: string;
  Dirasakan?: string;
  Shakemap?: string;
}

export interface BMKGResponse {
  Infogempa: {
    gempa: BMKGGempa | BMKGGempa[];
  };
}

export interface EWSAlert {
  active: boolean;
  magnitude: number;
  wilayah: string;
  tanggal: string;
  jam: string;
  kedalaman: string;
  koordinat: { lat: number; lng: number };
  potensi?: string;
  dirasakan?: string;
  isSimulation: boolean;
}

export interface SimulationPreset {
  name: string;
  magnitude: number;
  wilayah: string;
  kedalaman: string;
  lat: number;
  lng: number;
  potensi: string;
  dirasakan?: string;
}

export type MapStyle = "dark" | "streets" | "satellite";
