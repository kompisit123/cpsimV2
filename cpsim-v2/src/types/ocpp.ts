// OCPP 1.6 Types

export type ConnectorStatus =
  | 'Available'
  | 'Preparing'
  | 'Charging'
  | 'SuspendedEVSE'
  | 'SuspendedEV'
  | 'Finishing'
  | 'Reserved'
  | 'Unavailable'
  | 'Faulted';

// errorCode values selectable for a fault (OCPP 1.6 ChargePointErrorCode, without NoError)
export const FAULT_ERROR_CODES = [
  'OtherError',
  'ConnectorLockFailure',
  'EVCommunicationError',
  'GroundFailure',
  'HighTemperature',
  'InternalError',
  'LocalListConflict',
  'OverCurrentFailure',
  'OverVoltage',
  'UnderVoltage',
  'PowerMeterFailure',
  'PowerSwitchFailure',
  'ReaderFailure',
  'ResetFailure',
  'WeakSignal',
  'Mode3Error',
] as const;

export type ChargePointErrorCode = (typeof FAULT_ERROR_CODES)[number] | 'NoError';

export type SuspendKind = 'EV' | 'EVSE';

export type ChargePointStatus = 'Disconnected' | 'Connecting' | 'Connected';

export type AuthorizationStatus = 'Accepted' | 'Blocked' | 'Expired' | 'Invalid' | 'ConcurrentTx';

export type OCPPMessageType = 2 | 3 | 4; // Call, CallResult, CallError

export interface OCPPMessage {
  messageTypeId: OCPPMessageType;
  uniqueId: string;
  action?: string;
  payload?: any;
  errorCode?: string;
  errorDescription?: string;
}

export interface BootNotificationRequest {
  chargePointVendor: string;
  chargePointModel: string;
  chargePointSerialNumber?: string;
  chargeBoxSerialNumber?: string;
  firmwareVersion?: string;
  iccid?: string;
  imsi?: string;
  meterType?: string;
  meterSerialNumber?: string;
}

export interface BootNotificationResponse {
  status: 'Accepted' | 'Pending' | 'Rejected';
  currentTime: string;
  interval: number;
}

export interface AuthorizeRequest {
  idTag: string;
}

export interface AuthorizeResponse {
  idTagInfo: {
    status: AuthorizationStatus;
    expiryDate?: string;
    parentIdTag?: string;
  };
}

export interface StartTransactionRequest {
  connectorId: number;
  idTag: string;
  meterStart: number;
  timestamp: string;
  reservationId?: number;
}

export interface StartTransactionResponse {
  transactionId: number;
  idTagInfo: {
    status: AuthorizationStatus;
    expiryDate?: string;
    parentIdTag?: string;
  };
}

export interface StopTransactionRequest {
  transactionId: number;
  meterStop: number;
  timestamp: string;
  idTag?: string;
  reason?: string;
  transactionData?: MeterValue[];
}

export interface StopTransactionResponse {
  idTagInfo?: {
    status: AuthorizationStatus;
  };
}

export interface MeterValue {
  timestamp: string;
  sampledValue: SampledValue[];
}

export interface SampledValue {
  value: string;
  context?: string;
  format?: string;
  measurand?: string;
  phase?: string;
  location?: string;
  unit?: string;
}

export interface StatusNotificationRequest {
  connectorId: number;
  status: ConnectorStatus;
  errorCode: string;
  info?: string;
  timestamp?: string;
  vendorId?: string;
  vendorErrorCode?: string;
}

export interface HeartbeatResponse {
  currentTime: string;
}

export interface MeterValuesRequest {
  connectorId: number;
  transactionId?: number;
  meterValue: MeterValue[];
}

// Remote commands from Central System
export interface RemoteStartTransactionRequest {
  connectorId?: number;
  idTag: string;
}

export interface RemoteStopTransactionRequest {
  transactionId: number;
}

export interface ResetRequest {
  type: 'Hard' | 'Soft';
}

export interface ChangeAvailabilityRequest {
  connectorId: number;
  type: 'Operative' | 'Inoperative';
}

export interface TriggerMessageRequest {
  requestedMessage: string;
  connectorId?: number;
}
