import type { ConnectorStatus, SuspendKind, ChargePointErrorCode } from '../types/ocpp';
import type { ConnectorState, MeterSampling, VehicleProfile } from '../types/chargepoint';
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
  private _suspendKind: SuspendKind | null = null;
  private _warningCode: ChargePointErrorCode | null = null;
  private _vehicle: VehicleProfile | null = null;

  private meterSampling: MeterValueSampling;
  private meterValueInterval: ReturnType<typeof setInterval> | null = null;
  private meterValueTimeout: ReturnType<typeof setTimeout> | null = null;
  private countdownInterval: ReturnType<typeof setInterval> | null = null;

  private onStatusChange: ((connectorId: number, status: ConnectorStatus) => void) | null = null;
  private onMeterValue: ((connectorId: number, meterValue: MeterSampling) => void) | null = null;
  private onCountdownTick: ((connectorId: number, seconds: number | null) => void) | null = null;
  private onTargetReached: ((connectorId: number) => void) | null = null;

  constructor(
    id: number,
    chargePointId: string,
    batteryCapacityKwh: number = 60
  ) {
    this.id = id;
    this.chargePointId = chargePointId;
    this.meterSampling = new MeterValueSampling(chargePointId, id, batteryCapacityKwh);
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
      suspendKind: this._suspendKind,
      warningCode: this._warningCode,
      vehicle: this._vehicle,
    };
  }

  // Status management
  public setStatus(status: ConnectorStatus): void {
    this._status = status;
    this.onStatusChange?.(this.id, status);
  }

  // Plug In / Out simulation
  public plugIn(vehicle?: VehicleProfile): void {
    if (this._status === 'Available') {
      if (vehicle) this.setVehicle(vehicle);
      this.setStatus('Preparing');
    }
  }

  public get vehicle(): VehicleProfile | null {
    return this._vehicle;
  }

  private setVehicle(vehicle: VehicleProfile): void {
    this._vehicle = vehicle;
    this.meterSampling.setBatteryCapacity(vehicle.batteryCapacityKwh);
  }

  public plugOut(): boolean {
    if (!this.canPlugOut()) return false;
    this._vehicle = null;
    this.setStatus('Available');
    return true;
  }

  // Preparing without a transaction means the EV is plugged in but nothing started yet
  public canPlugOut(): boolean {
    return (
      this._status === 'Finishing' ||
      this._status === 'Faulted' ||
      (this._status === 'Preparing' && !this._isCharging)
    );
  }

  // Transaction management
  public startTransaction(
    idTag: string,
    transactionId: number,
    vehicle: VehicleProfile,
    powerKw: number,
    startDelaySec: number,
    onChargingStart: () => void
  ): void {
    this.setVehicle(vehicle);
    const { initialSoC, targetSoC } = vehicle;
    this._idTag = idTag;
    this._transactionId = transactionId;
    this._isCharging = true;
    this._suspendKind = null;
    this._warningCode = null;
    this._meterStart = Math.floor(this.meterSampling.EnergyActive);
    this._targetSoC = Math.min(Math.max(targetSoC, initialSoC), 100);

    // Reset meter sampling with initial values
    this.meterSampling.reset(initialSoC, powerKw, Math.min(powerKw, vehicle.maxPowerKw));

    // No delay configured: go to Charging immediately
    const delaySec = Math.max(0, Math.floor(startDelaySec));
    if (delaySec === 0) {
      this._countdownSeconds = null;
      this.setStatus('Charging');
      onChargingStart();
      return;
    }

    // Start countdown
    this._countdownSeconds = delaySec;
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

  public stopTransaction(
    finalStatus: ConnectorStatus = 'Finishing'
  ): { meterStop: number; idTag: string | null; transactionId: number | null } {
    const result = {
      meterStop: Math.floor(this.meterSampling.EnergyActive),
      idTag: this._idTag,
      transactionId: this._transactionId,
    };

    this.stopMeterValueSending();
    this.clearCountdown();

    this._isCharging = false;
    this._suspendKind = null;
    this._warningCode = null;
    this._idTag = null;
    this._transactionId = null;
    this._meterStart = null;

    this.setStatus(finalStatus);

    return result;
  }

  public triggerFault(): { wasCharging: boolean; transactionId: number | null } {
    const wasCharging = this._isCharging;
    const transactionId = this._transactionId;

    if (wasCharging) {
      this.stopMeterValueSending();
      this.clearCountdown();
      this._isCharging = false;
      this._suspendKind = null;
    }
    this._warningCode = null;

    this.setStatus('Faulted');

    return { wasCharging, transactionId };
  }

  // Suspend / resume during a charging session
  public get suspendKind(): SuspendKind | null {
    return this._suspendKind;
  }

  public suspend(kind: SuspendKind): boolean {
    if (!this._isCharging || this._status !== 'Charging') return false;
    this._suspendKind = kind;
    this.setStatus(kind === 'EV' ? 'SuspendedEV' : 'SuspendedEVSE');
    return true;
  }

  // Non-fatal error reported while the session continues (status unchanged)
  public get warningCode(): ChargePointErrorCode | null {
    return this._warningCode;
  }

  public canWarn(): boolean {
    return this._isCharging &&
      (this._status === 'Charging' || this._status === 'SuspendedEV' || this._status === 'SuspendedEVSE');
  }

  public setWarning(code: ChargePointErrorCode): boolean {
    if (!this.canWarn()) return false;
    this._warningCode = code === 'NoError' ? null : code;
    return true;
  }

  public clearWarning(): boolean {
    if (this._warningCode === null) return false;
    this._warningCode = null;
    return true;
  }

  public resume(): boolean {
    if (!this._isCharging || this._suspendKind === null) return false;
    this._suspendKind = null;
    this.setStatus('Charging');
    return true;
  }

  // Meter value management
  public startMeterValueSending(
    powerKw: number,
    intervalSec: number,
    firstDelaySec: number,
    onMeterValue: () => void
  ): void {
    this.stopMeterValueSending();

    const tick = (elapsedSec: number) => {
      // Suspended by EV: power is offered but not drawn. Suspended by EVSE: nothing offered.
      const offeredKw = this._suspendKind === 'EVSE' ? 0 : powerKw;
      // The EV draws at most its own max power, even if the charger offers more
      const evLimitKw = this._vehicle?.maxPowerKw ?? powerKw;
      const activeKw = this._suspendKind === null ? Math.min(powerKw, evLimitKw) : 0;
      this.meterSampling.updateMeterSampledValue(offeredKw, activeKw, elapsedSec);
      this.onMeterValue?.(this.id, this.meterSampling.getMeterSampledValue());
      onMeterValue();

      // Check if target SoC reached
      if (this.meterSampling.SoC >= this._targetSoC) {
        this.onTargetReached?.(this.id);
      }
    };

    // First MeterValues after firstDelaySec, then every intervalSec
    this.meterValueTimeout = setTimeout(() => {
      this.meterValueTimeout = null;
      tick(firstDelaySec);
      this.meterValueInterval = setInterval(() => tick(intervalSec), intervalSec * 1000);
    }, firstDelaySec * 1000);
  }

  public stopMeterValueSending(): void {
    if (this.meterValueTimeout) {
      clearTimeout(this.meterValueTimeout);
      this.meterValueTimeout = null;
    }
    if (this.meterValueInterval) {
      clearInterval(this.meterValueInterval);
      this.meterValueInterval = null;
    }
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
