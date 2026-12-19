import type { MeterSampling } from '../types/chargepoint';

export class MeterValueSampling {
  private chargePointId: string;
  private connectorId: number;
  private batteryCapacity: number; // Wh

  public SoC: number = 10;
  public Voltage: number = 400;
  public CurrentImport: number = 125;
  public EnergyActive: number = 0;
  public PowerActive: number = 50000;
  public PowerOffered: number = 50000;

  constructor(
    chargePointId: string,
    connectorId: number,
    batteryCapacityKwh: number = 60
  ) {
    this.chargePointId = chargePointId;
    this.connectorId = connectorId;
    this.batteryCapacity = batteryCapacityKwh * 1000; // Convert to Wh
    this.EnergyActive = this.loadEnergy();
  }

  private getStorageKey(): string {
    return `cpsim.${encodeURIComponent(this.chargePointId)}.connector-${this.connectorId}.energyActive`;
  }

  public persistEnergy(): void {
    localStorage.setItem(this.getStorageKey(), String(this.EnergyActive));
  }

  public loadEnergy(): number {
    const savedEnergy = localStorage.getItem(this.getStorageKey());
    const parsedEnergy = Number(savedEnergy);
    return savedEnergy !== null && Number.isFinite(parsedEnergy) && parsedEnergy >= 0
      ? parsedEnergy
      : 0;
  }

  public getMeterSampledValue(): MeterSampling {
    return {
      SoC: this.SoC,
      Voltage: this.Voltage,
      CurrentImport: this.CurrentImport,
      EnergyActive: this.EnergyActive,
      PowerActive: this.PowerActive,
      PowerOffered: this.PowerOffered,
    };
  }

  // offeredKw: power the charger offers, activeKw: power the EV actually draws (0 when suspended)
  // elapsedSec: time since the previous sample (seconds)
  public updateMeterSampledValue(offeredKw: number, activeKw: number, elapsedSec: number): void {
    if (this.SoC >= 100) return;

    this.PowerOffered = offeredKw * 1000;

    // Add small random variation for realism (±1%)
    const randGap = (Math.random() - 0.5) * 0.02;
    this.PowerActive = activeKw > 0 ? activeKw * 1000 * (1 + randGap) : 0;

    // Voltage stays relatively stable around 400V for DC charging
    this.Voltage = 400 + (Math.random() - 0.5) * 10; // 395-405V

    // Current = Power / Voltage
    this.CurrentImport = this.PowerActive / this.Voltage;

    // Energy increases based on power and time interval
    const energyIncrement = (this.PowerActive * elapsedSec) / 3600; // Wh
    this.EnergyActive = this.EnergyActive + energyIncrement;
    this.persistEnergy();

    // SoC increases based on energy added relative to battery capacity
    const socIncrement = (energyIncrement / this.batteryCapacity) * 100;
    this.SoC = Math.min(this.SoC + socIncrement, 100);
  }

  public setBatteryCapacity(batteryCapacityKwh: number): void {
    this.batteryCapacity = batteryCapacityKwh * 1000; // Convert to Wh
  }

  // powerKw: offered by the charger, activePowerKw: what the EV actually draws
  public reset(initialSoC: number = 10, powerKw: number = 50, activePowerKw: number = powerKw): void {
    this.SoC = Math.max(0, Math.min(initialSoC, 100));
    this.PowerOffered = powerKw * 1000;
    this.PowerActive = activePowerKw * 1000;
    this.Voltage = 400;
    this.CurrentImport = this.PowerActive / this.Voltage;
  }

  public clearDisplayValues(): void {
    this.SoC = 0;
    this.Voltage = 0;
    this.CurrentImport = 0;
    this.PowerActive = 0;
    this.PowerOffered = 0;
  }
}
