import type { ConnectorStatus, ChargePointStatus } from './ocpp';

export interface MeterSampling {
  SoC: number;
  Voltage: number;
  CurrentImport: number;
  EnergyActive: number;
  PowerActive: number;
  PowerOffered: number;
}

export const MAX_CONNECTORS = 12;

// The EV plugged into a connector
export interface VehicleProfile {
  name: string; // Preset name, or 'Custom'
  batteryCapacityKwh: number;
  initialSoC: number;
  targetSoC: number;
  maxPowerKw: number; // Highest power the EV accepts; actual power is min(charger, EV)
}

export interface ConnectorConfig {
  id: number;
  chargePointId: string;
}

export interface ConnectorState {
  id: number;
  status: ConnectorStatus;
  idTag: string | null;
  transactionId: number | null;
  isCharging: boolean;
  meterStart: number | null;
  meterSampling: MeterSampling;
  countdownSeconds: number | null;
  targetSoC: number; // Target SoC for this session
  suspendKind: 'EV' | 'EVSE' | null; // Set while the user-triggered suspend is active
  warningCode: string | null; // Non-fatal errorCode being reported while the status is unchanged
  vehicle: VehicleProfile | null; // EV currently plugged into this connector
}

export interface ChargePointConfig {
  id: string;
  endpointUrl: string;
  vendor: string;
  model: string;
  serialNumber?: string;
  firmwareVersion?: string;
  connectorCount: number;
  chargingPowerKw: number;
  initialSoC: number;
  targetSoC: number; // Target SoC to stop charging
  batteryCapacityKwh: number; // Default EV: used when no EV was chosen at plug-in (e.g. RemoteStartTransaction)
  maxEvPowerKw: number; // Default EV max power
  startDelaySec: number; // Delay from StartTransaction accepted until status Charging
  firstMeterValueDelaySec: number; // Delay from status Charging until first MeterValues
  meterValueIntervalSec: number; // Interval between MeterValues (MeterValueSampleInterval)
}

export interface ChargePointState {
  id: string;
  config: ChargePointConfig;
  status: ChargePointStatus;
  connectors: Map<number, ConnectorState>;
  heartbeatInterval: number | null;
  reconnectAttempts: number;
}

export type LogDirection = 'send' | 'receive' | 'info';

export interface LogEntry {
  timestamp: Date;
  chargePointId: string;
  connectorId?: number;
  level: 'info' | 'warn' | 'error' | 'debug';
  direction?: LogDirection; // send = CP→CS, receive = CS→CP, info = internal
  action?: string; // OCPP action name (e.g., BootNotification, Authorize)
  message: string;
  data?: any;
}
