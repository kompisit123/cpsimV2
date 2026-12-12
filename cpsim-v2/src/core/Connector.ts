import type { ConnectorStatus } from '../types/ocpp';
import type { ConnectorState, MeterSampling } from '../types/chargepoint';
import { MeterValueSampling } from './MeterValueSampling';

export class Connector {
  public readonly id: number;
  public readonly chargePointId: string;

  private _status: ConnectorStatus = 'Available';
  private _idTag: string | null = null;
  private _transactionId: number | null = null;
  private _isCharging: boolean = false;
  private _meterStart: number | null = null;
  private _countdownSeconds: number | null = null;
  private _targetSoC: number = 100;

  private meterSampling: MeterValueSampling;
  private meterValueInterval: ReturnType<typeof setInterval> | null = null;
  private countdownInterval: ReturnType<typeof setInterval> | null = null;

  private onStatusChange: ((connectorId: number, status: ConnectorStatus) => void) | null = null;
  private onMeterValue: ((connectorId: number, meterValue: MeterSampling) => void) | null = null;
  private onCountdownTick: ((connectorId: number, seconds: number | null) => void) | null = null;
  private onTargetReached: ((connectorId: number) => void) | null = null;

  constructor(
    id: number,
    chargePointId: string,
    batteryCapacityKwh: number = 60,
    meterValueIntervalSec: number = 5
  ) {
    this.id = id;
    this.chargePointId = chargePointId;
    this.meterSampling = new MeterValueSampling(chargePointId, id, batteryCapacityKwh, meterValueIntervalSec);
  }

  // Getters
  public get status(): ConnectorStatus {
    return this._status;
  }

  public get idTag(): string | null {
    return this._idTag;
  }

  public get transactionId(): number | null {
    return this._transactionId;
  }

  public get isCharging(): boolean {
    return this._isCharging;
  }

  public get meterStart(): number | null {
    return this._meterStart;
  }

  public get countdownSeconds(): number | null {
    return this._countdownSeconds;
  }

  public get targetSoC(): number {
    return this._targetSoC;
  }

  public get currentSoC(): number {
    return this.meterSampling.SoC;
  }

  public get currentEnergy(): number {
    return this.meterSampling.EnergyActive;
  }

  public get chargedEnergy(): number {
    if (this._meterStart === null) return 0;
    return this.meterSampling.EnergyActive - this._meterStart;
  }

  public getMeterValues(): MeterSampling {
    return this.meterSampling.getMeterSampledValue();
  }

  public getState(): ConnectorState {
    return {
      id: this.id,
      status: this._status,
      idTag: this._idTag,
      transactionId: this._transactionId,
      isCharging: this._isCharging,
      meterStart: this._meterStart,
      meterSampling: this.meterSampling.getMeterSampledValue(),
      countdownSeconds: this._countdownSeconds,
      targetSoC: this._targetSoC,
    };
  }

  // Status management
  public setStatus(status: ConnectorStatus): void {
    this._status = status;
    this.onStatusChange?.(this.id, status);
  }

  // Plug In / Out simulation
  public plugIn(): void {
    if (this._status === 'Available') {
      this.setStatus('Preparing');
    }
  }

  public plugOut(): boolean {
    if (this._status === 'Finishing' || this._status === 'Faulted') {
      this.setStatus('Available');
      return true;
    }
    return false;
  }

  public canPlugOut(): boolean {
    return this._status === 'Finishing' || this._status === 'Faulted';
  }

  // Transaction management
  public startTransaction(
    idTag: string,
    transactionId: number,
    initialSoC: number,
    targetSoC: number,
    powerKw: number,
    onChargingStart: () => void
  ): void {
    this._idTag = idTag;
    this._transactionId = transactionId;
    this._isCharging = true;
    this._meterStart = Math.floor(this.meterSampling.EnergyActive);
    this._targetSoC = Math.min(Math.max(targetSoC, initialSoC), 100);

    // Reset meter sampling with initial values
    this.meterSampling.reset(initialSoC, powerKw);

    // Start countdown
    this._countdownSeconds = 5;
    this.onCountdownTick?.(this.id, this._countdownSeconds);

    this.countdownInterval = setInterval(() => {
      if (this._countdownSeconds !== null && this._countdownSeconds > 0) {
        this._countdownSeconds--;
        this.onCountdownTick?.(this.id, this._countdownSeconds);

        if (this._countdownSeconds === 0) {
          this.clearCountdown();
          this.setStatus('Charging');
          onChargingStart();
        }
      }
    }, 1000);
  }

  public stopTransaction(): { meterStop: number; idTag: string | null; transactionId: number | null } {
    const result = {
      meterStop: Math.floor(this.meterSampling.EnergyActive),
      idTag: this._idTag,
      transactionId: this._transactionId,
    };

    this.stopMeterValueSending();
    this.clearCountdown();

    this._isCharging = false;
    this._idTag = null;
    this._transactionId = null;
    this._meterStart = null;

    this.setStatus('Finishing');

    return result;
  }

  public triggerFault(): { wasCharging: boolean; transactionId: number | null } {
    const wasCharging = this._isCharging;
    const transactionId = this._transactionId;

    if (wasCharging) {
      this.stopMeterValueSending();
      this.clearCountdown();
      this._isCharging = false;
    }

    this.setStatus('Faulted');

    return { wasCharging, transactionId };
  }

  // Meter value management
  public startMeterValueSending(powerKw: number, intervalMs: number, onMeterValue: () => void): void {
    this.stopMeterValueSending();

    this.meterValueInterval = setInterval(() => {
      this.meterSampling.updateMeterSampledValue(powerKw);
      this.onMeterValue?.(this.id, this.meterSampling.getMeterSampledValue());
      onMeterValue();

      // Check if target SoC reached
      if (this.meterSampling.SoC >= this._targetSoC) {
        this.onTargetReached?.(this.id);
      }
    }, intervalMs);
  }

  public stopMeterValueSending(): void {
    if (this.meterValueInterval) {
      clearInterval(this.meterValueInterval);
      this.meterValueInterval = null;
    }
  }

  public updateMeterValue(powerKw: number): void {
    this.meterSampling.updateMeterSampledValue(powerKw);
  }

  private clearCountdown(): void {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
    this._countdownSeconds = null;
    this.onCountdownTick?.(this.id, null);
  }

  // Event handlers
  public setOnStatusChange(handler: (connectorId: number, status: ConnectorStatus) => void): void {
    this.onStatusChange = handler;
  }

  public setOnMeterValue(handler: (connectorId: number, meterValue: MeterSampling) => void): void {
    this.onMeterValue = handler;
  }

  public setOnCountdownTick(handler: (connectorId: number, seconds: number | null) => void): void {
    this.onCountdownTick = handler;
  }

  public setOnTargetReached(handler: (connectorId: number) => void): void {
    this.onTargetReached = handler;
  }

  // Cleanup
  public destroy(): void {
    this.stopMeterValueSending();
    this.clearCountdown();
  }
}
