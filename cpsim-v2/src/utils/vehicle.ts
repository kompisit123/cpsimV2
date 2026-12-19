import { ref } from 'vue';
import type { VehicleProfile } from '../types/chargepoint';

export interface EvPreset {
  name: string;
  batteryCapacityKwh: number;
  maxPowerKw: number;
  builtIn?: boolean;
}

export const BUILTIN_EV_PRESETS: EvPreset[] = [
  { name: 'Small EV (40 kWh)', batteryCapacityKwh: 40, maxPowerKw: 50, builtIn: true },
  { name: 'Mid EV (60 kWh)', batteryCapacityKwh: 60, maxPowerKw: 100, builtIn: true },
  { name: 'Large EV (100 kWh)', batteryCapacityKwh: 100, maxPowerKw: 150, builtIn: true },
];

const STORAGE_KEY = 'cpsim.evPresets';

function clamp(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

// Keep values inside sane ranges; used for anything coming from the UI
export function sanitizeVehicle(v: VehicleProfile): VehicleProfile {
  const initialSoC = clamp(v.initialSoC, 0, 100, 10);
  return {
    name: v.name?.trim() || 'Custom',
    batteryCapacityKwh: clamp(v.batteryCapacityKwh, 1, 1000, 60),
    initialSoC,
    targetSoC: clamp(v.targetSoC, initialSoC, 100, 100),
    maxPowerKw: clamp(v.maxPowerKw, 1, 1000, 350),
  };
}

function loadUserPresets(): EvPreset[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => typeof p?.name === 'string' && p.name.trim() !== '')
      .map((p) => ({
        name: p.name.trim(),
        batteryCapacityKwh: clamp(Number(p.batteryCapacityKwh), 1, 1000, 60),
        maxPowerKw: clamp(Number(p.maxPowerKw), 1, 1000, 350),
      }));
  } catch {
    return [];
  }
}

// Shared across all connector cards so a saved preset shows up everywhere
const userPresets = ref<EvPreset[]>(loadUserPresets());

function persist(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(userPresets.value));
}

export function useEvPresets() {
  function savePreset(name: string, batteryCapacityKwh: number, maxPowerKw: number): boolean {
    const trimmed = name.trim();
    if (!trimmed || BUILTIN_EV_PRESETS.some((p) => p.name === trimmed)) return false;

    const preset: EvPreset = {
      name: trimmed,
      batteryCapacityKwh: clamp(batteryCapacityKwh, 1, 1000, 60),
      maxPowerKw: clamp(maxPowerKw, 1, 1000, 350),
    };
    userPresets.value = [...userPresets.value.filter((p) => p.name !== trimmed), preset];
    persist();
    return true;
  }

  function deletePreset(name: string): void {
    userPresets.value = userPresets.value.filter((p) => p.name !== name);
    persist();
  }

  return { userPresets, savePreset, deletePreset };
}
