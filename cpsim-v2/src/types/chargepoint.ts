import type { ConnectorStatus, ChargePointStatus } from './ocpp';

export interface MeterSampling {
  SoC: number;
  Voltage: number;
  CurrentImport: number;
  EnergyActive: number;
  PowerActive: number;
  PowerOffered: number;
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
  batteryCapacityKwh: number;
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
