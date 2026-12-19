import type {
  ConnectorStatus,
  ChargePointStatus,
  BootNotificationRequest,
  BootNotificationResponse,
  AuthorizeResponse,
  StartTransactionResponse,
  StopTransactionResponse,
  MeterValue,
  SampledValue,
  RemoteStartTransactionRequest,
  RemoteStopTransactionRequest,
  TriggerMessageRequest,
  ChargePointErrorCode,
  SuspendKind,
} from '../types/ocpp';

interface ChangeAvailabilityRequest {
  connectorId: number;
  type: 'Inoperative' | 'Operative';
}
import type { ChargePointConfig, ChargePointState, LogEntry } from '../types/chargepoint';
import { MAX_CONNECTORS } from '../types/chargepoint';
import type { VehicleProfile } from '../types/chargepoint';
import { sanitizeVehicle } from '../utils/vehicle';
import { OCPPClient } from './OCPPClient';
import { Connector } from './Connector';

export class ChargePoint {
  public readonly id: string;
  private config: ChargePointConfig;
  private client: OCPPClient;
  private connectors: Map<number, Connector> = new Map();

  private _status: ChargePointStatus = 'Disconnected';
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private heartbeatIntervalMs: number = 60000;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 10;
  private reconnectDelay: number = 3000;
  private autoReconnect: boolean = true;
  private pendingInoperative: Set<number> = new Set();

  // Event handlers
  private onStatusChangeHandler: ((cpId: string, status: ChargePointStatus) => void) | null = null;
  private onConnectorStatusChangeHandler: ((cpId: string, connectorId: number, status: ConnectorStatus) => void) | null = null;
  private onLogHandler: ((entry: LogEntry) => void) | null = null;
  private onStateUpdateHandler: ((cpId: string) => void) | null = null;

  constructor(config: ChargePointConfig) {
    this.id = config.id;
    this.config = config;
    this.client = new OCPPClient(config.id, config.endpointUrl);

    // Initialize connectors
    for (let i = 1; i <= config.connectorCount; i++) {
      this.createConnector(i);
    }

    this.setupClientHandlers();
  }

  private createConnector(id: number): Connector {
    const connector = new Connector(id, this.id, this.config.batteryCapacityKwh);

    connector.setOnStatusChange((connectorId, status) => {
      this.onConnectorStatusChangeHandler?.(this.id, connectorId, status);
      this.onStateUpdateHandler?.(this.id);
    });

    connector.setOnCountdownTick(() => {
      this.onStateUpdateHandler?.(this.id);
    });

    connector.setOnMeterValue((_connectorId, _meterValue) => {
      this.onStateUpdateHandler?.(this.id);
    });

    connector.setOnTargetReached((connectorId) => {
      this.handleTargetSoCReached(connectorId);
    });

    this.connectors.set(id, connector);
    return connector;
  }

  // Connectors that can be removed: highest ids first, only if idle (Available, no transaction)
  public static canReduceConnectorsTo(
    connectors: Map<number, { status: ConnectorStatus; isCharging: boolean }>,
    count: number
  ): boolean {
    for (const [id, c] of connectors) {
      if (id > count && (c.isCharging || c.status !== 'Available')) return false;
    }
    return true;
  }

  private applyConnectorCount(count: number): void {
    const target = Math.min(MAX_CONNECTORS, Math.max(1, Math.floor(count) || 1));
    const current = this.connectors.size;

    if (target > current) {
      for (let id = current + 1; id <= target; id++) {
        this.createConnector(id);
        this.pendingInoperative.delete(id);
        this.sendStatusNotification(id, 'Available');
      }
    } else if (target < current) {
      const states = new Map(Array.from(this.connectors, ([id, c]) => [id, { status: c.status, isCharging: c.isCharging }]));
      if (!ChargePoint.canReduceConnectorsTo(states, target)) {
        this.log('warn', `Cannot reduce connectors to ${target}: connectors above it are in use`);
        this.config.connectorCount = current;
        return;
      }
      for (let id = current; id > target; id--) {
        this.connectors.get(id)?.destroy();
        this.connectors.delete(id);
        this.pendingInoperative.delete(id);
      }
    }

    this.config.connectorCount = target;
    this.log('info', `Connector count is now ${target}`);
  }

  private setupClientHandlers(): void {
    this.client.onConnect(() => {
      this.setStatus('Connected');
      this.reconnectAttempts = 0;
      this.autoReconnect = true;
      this.sendBootNotification();
    });

    this.client.onDisconnect(() => {
      this.setStatus('Disconnected');
      this.stopHeartbeat();

      if (this.autoReconnect && this.reconnectAttempts < this.maxReconnectAttempts) {
        this.reconnectAttempts++;
        this.log('info', `Reconnecting in ${this.reconnectDelay / 1000}s... (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);

        setTimeout(() => {
          if (this.autoReconnect && this._status === 'Disconnected') {
            this.connect();
          }
        }, this.reconnectDelay);
      }
    });

    this.client.onError((error) => {
      this.log('error', `WebSocket error: ${error}`);
    });

    this.client.onIncomingCall((action, payload, uniqueId) => {
      return this.handleIncomingCall(action, payload, uniqueId);
    });
  }

  private handleIncomingCall(action: string, payload: any, _uniqueId: string): any {
    this.logReceive(action, payload);

    let response: any;
    switch (action) {
      case 'Reset':
        response = { status: 'Accepted' };
        break;

      case 'RemoteStartTransaction':
        response = this.handleRemoteStartTransaction(payload as RemoteStartTransactionRequest);
        break;

      case 'RemoteStopTransaction':
        response = this.handleRemoteStopTransaction(payload as RemoteStopTransactionRequest);
        break;

      case 'UnlockConnector':
        response = { status: 'Unlocked' };
        break;

      case 'ChangeAvailability':
        response = this.handleChangeAvailability(payload as ChangeAvailabilityRequest);
        break;

      case 'ChangeConfiguration':
        response = { status: 'Accepted' };
        break;

      case 'ClearCache':
        response = { status: 'Accepted' };
        break;

      case 'GetConfiguration':
        response = { configurationKey: [], unknownKey: [] };
        break;

      case 'TriggerMessage':
        response = this.handleTriggerMessage(payload as TriggerMessageRequest);
        break;

      default:
        this.log('warn', `Unknown action: ${action}`);
        response = { status: 'NotSupported' };
    }

    this.logSend(action + '.conf', response);
    return response;
  }

  private handleRemoteStartTransaction(payload: RemoteStartTransactionRequest): { status: string } {
    const connectorId = payload.connectorId || 1;
    const connector = this.connectors.get(connectorId);

    if (!connector) {
      return { status: 'Rejected' };
    }

    if (connector.status !== 'Preparing' && connector.status !== 'Available') {
      return { status: 'Rejected' };
    }

    // Start transaction
    this.startTransaction(connectorId, payload.idTag);
    return { status: 'Accepted' };
  }

  private handleRemoteStopTransaction(payload: RemoteStopTransactionRequest): { status: string } {
    // Find connector with this transaction
    for (const [connectorId, connector] of this.connectors) {
      if (connector.transactionId === payload.transactionId) {
        this.stopTransaction(connectorId);
        return { status: 'Accepted' };
      }
    }
    return { status: 'Rejected' };
  }

  private handleTriggerMessage(payload: TriggerMessageRequest): { status: string } {
    const connectorId = payload.connectorId || 1;

    switch (payload.requestedMessage) {
      case 'BootNotification':
        this.sendBootNotification();
        break;
      case 'Heartbeat':
        this.sendHeartbeat();
        break;
      case 'StatusNotification':
        const connector = this.connectors.get(connectorId);
        if (connector) {
          this.sendStatusNotification(connectorId, connector.status);
        }
        break;
      case 'MeterValues':
        this.sendMeterValues(connectorId);
        break;
      default:
        return { status: 'NotImplemented' };
    }

    return { status: 'Accepted' };
  }

  // Connection management
  public async connect(): Promise<void> {
    this.setStatus('Connecting');
    this.log('info', 'Connecting...');
    try {
      await this.client.connect();
    } catch (error) {
      this.setStatus('Disconnected');
      throw error;
    }
  }

  public disconnect(): void {
    this.autoReconnect = false;
    this.client.disconnect();
    this.stopHeartbeat();
    this.setStatus('Disconnected');
    this.log('info', 'Disconnected');
  }

  // OCPP Messages
  private async sendBootNotification(): Promise<void> {
    const request: BootNotificationRequest = {
      chargePointVendor: this.config.vendor,
      chargePointModel: this.config.model,
      chargePointSerialNumber: this.config.serialNumber || '',
      chargeBoxSerialNumber: this.config.serialNumber || '',
      firmwareVersion: this.config.firmwareVersion || '1.0.0',
      iccid: '',
      imsi: '',
      meterType: 'DC',
      meterSerialNumber: '',
    };

    try {
      this.logSend('BootNotification', request);
      const response = await this.client.sendCall<BootNotificationResponse>('BootNotification', request);
      this.logReceive('BootNotification', response);

      if (response.status === 'Accepted' && response.interval > 0) {
        this.heartbeatIntervalMs = response.interval * 1000;
        this.startHeartbeat();
      }

      // Resume charging sessions after reconnect
      this.resumeChargingSessions();
    } catch (error) {
      this.log('error', `BootNotification failed: ${error}`);
    }
  }

  private resumeChargingSessions(): void {
    for (const [connectorId, connector] of this.connectors) {
      if (connector.isCharging && connector.transactionId) {
        this.log('info', `Resuming charging session on connector ${connectorId} (Transaction: ${connector.transactionId})`);

        setTimeout(() => {
          this.sendStatusNotification(connectorId, connector.status);

          // Restart meter value sending
          this.startMeterValueSending(connectorId, connector);
        }, 2000);
      }
    }
  }

  // EV used when nobody chose one at plug-in (e.g. RemoteStartTransaction)
  public getDefaultVehicle(): VehicleProfile {
    return sanitizeVehicle({
      name: 'Default EV',
      batteryCapacityKwh: this.config.batteryCapacityKwh,
      initialSoC: this.config.initialSoC,
      targetSoC: this.config.targetSoC,
      maxPowerKw: this.config.maxEvPowerKw ?? 350,
    });
  }

  private startMeterValueSending(connectorId: number, connector: Connector): void {
    connector.startMeterValueSending(
      this.config.chargingPowerKw,
      Math.max(1, this.config.meterValueIntervalSec),
      Math.max(0, this.config.firstMeterValueDelaySec),
      () => this.sendMeterValues(connectorId)
    );
  }

  public async authorize(connectorId: number, idTag: string): Promise<boolean> {
    try {
      this.logSend('Authorize', { idTag }, connectorId);
      const response = await this.client.sendCall<AuthorizeResponse>('Authorize', { idTag });
      this.logReceive('Authorize', response, connectorId);

      if (response.idTagInfo.status === 'Accepted') {
        return true;
      }
      return false;
    } catch (error) {
      this.log('error', `Authorize failed: ${error}`, undefined, connectorId);
      return false;
    }
  }

  public async startTransaction(connectorId: number, idTag: string): Promise<boolean> {
    const connector = this.connectors.get(connectorId);
    if (!connector) {
      this.log('error', `Connector ${connectorId} not found`);
      return false;
    }

    try {
      const request = {
        connectorId,
        idTag,
        meterStart: Math.floor(connector.currentEnergy),
        timestamp: new Date().toISOString(),
        reservationId: 0,
      };

      this.logSend('StartTransaction', request, connectorId);
      const response = await this.client.sendCall<StartTransactionResponse>('StartTransaction', request);
      this.logReceive('StartTransaction', response, connectorId);

      if (response.idTagInfo.status === 'Accepted') {

        connector.startTransaction(
          idTag,
          response.transactionId,
          connector.vehicle ?? this.getDefaultVehicle(),
          this.config.chargingPowerKw,
          this.config.startDelaySec,
          () => {
            // Called when countdown finishes
            this.sendStatusNotification(connectorId, 'Charging');
            this.startMeterValueSending(connectorId, connector);
          }
        );

        return true;
      } else {
        this.log('warn', `Transaction rejected: ${response.idTagInfo.status}`, undefined, connectorId);
        return false;
      }
    } catch (error) {
      this.log('error', `StartTransaction failed: ${error}`, undefined, connectorId);
      return false;
    }
  }

  public async stopTransaction(
    connectorId: number,
    options: { reason?: string; afterStatus?: ConnectorStatus } = {}
  ): Promise<boolean> {
    const connector = this.connectors.get(connectorId);
    if (!connector || !connector.transactionId) {
      this.log('error', `No active transaction on connector ${connectorId}`);
      return false;
    }

    const { reason = 'Local', afterStatus = 'Finishing' } = options;
    const { meterStop, transactionId } = connector.stopTransaction(afterStatus);

    try {
      const request = {
        transactionId: transactionId!,
        meterStop,
        timestamp: new Date().toISOString(),
        reason,
      };

      this.logSend('StopTransaction', request, connectorId);
      const response = await this.client.sendCall<StopTransactionResponse>('StopTransaction', request);
      this.logReceive('StopTransaction', response, connectorId);

      // Status was already reported by the caller when the connector ends up Faulted
      if (afterStatus === 'Finishing') {
        this.sendStatusNotification(connectorId, 'Finishing');
      }
      return true;
    } catch (error) {
      this.log('error', `StopTransaction failed: ${error}`, undefined, connectorId);
      return false;
    }
  }

  // Fault flow: StatusNotification(Faulted, errorCode) first, then StopTransaction if charging
  public async triggerFault(connectorId: number, errorCode: ChargePointErrorCode = 'OtherError'): Promise<void> {
    const connector = this.connectors.get(connectorId);
    if (!connector) return;

    const { wasCharging, transactionId } = connector.triggerFault();
    this.sendStatusNotification(connectorId, 'Faulted', errorCode);

    if (wasCharging && transactionId) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await this.stopTransaction(connectorId, { reason: 'Other', afterStatus: 'Faulted' });
    }
  }

  // Suspend flow: Charging -> SuspendedEV / SuspendedEVSE
  public suspendCharging(connectorId: number, kind: SuspendKind): boolean {
    const connector = this.connectors.get(connectorId);
    if (!connector || !connector.suspend(kind)) return false;
    this.sendStatusNotification(connectorId, connector.status);
    return true;
  }

  // Warning flow: report an errorCode while keeping the current status (Charging / Suspended*)
  public sendWarning(connectorId: number, errorCode: ChargePointErrorCode): boolean {
    const connector = this.connectors.get(connectorId);
    if (!connector || !connector.setWarning(errorCode)) return false;
    this.sendStatusNotification(connectorId, connector.status, errorCode);
    this.onStateUpdateHandler?.(this.id);
    return true;
  }

  // Clear flow: same status again with errorCode NoError
  public clearWarning(connectorId: number): boolean {
    const connector = this.connectors.get(connectorId);
    if (!connector || !connector.clearWarning()) return false;
    this.sendStatusNotification(connectorId, connector.status, 'NoError');
    this.onStateUpdateHandler?.(this.id);
    return true;
  }

  // Resume flow: SuspendedEV / SuspendedEVSE -> Charging
  public resumeCharging(connectorId: number): boolean {
    const connector = this.connectors.get(connectorId);
    if (!connector || !connector.resume()) return false;
    this.sendStatusNotification(connectorId, 'Charging');
    return true;
  }

  private handleChangeAvailability(payload: ChangeAvailabilityRequest): { status: string } {
    const ids = payload.connectorId === 0 ? Array.from(this.connectors.keys()) : [payload.connectorId];
    if (ids.some((id) => !this.connectors.has(id))) {
      return { status: 'Rejected' };
    }

    let scheduled = false;
    for (const id of ids) {
      const connector = this.connectors.get(id)!;

      if (payload.type === 'Operative') {
        this.pendingInoperative.delete(id);
        if (connector.status === 'Unavailable') {
          connector.setStatus('Available');
          this.sendStatusNotification(id, 'Available');
        }
      } else if (connector.isCharging) {
        // Wait until the transaction ends, applied when the cable is unplugged
        this.pendingInoperative.add(id);
        scheduled = true;
        this.log('info', 'ChangeAvailability scheduled until transaction ends', undefined, id);
      } else if (connector.status !== 'Unavailable') {
        connector.setStatus('Unavailable');
        this.sendStatusNotification(id, 'Unavailable');
      }
    }

    return { status: scheduled ? 'Scheduled' : 'Accepted' };
  }

  private async handleTargetSoCReached(connectorId: number): Promise<void> {
    const connector = this.connectors.get(connectorId);
    if (!connector) return;

    this.log('info', `Target SoC reached (${connector.targetSoC}%). EV disconnecting...`, undefined, connectorId);

    // Send SuspendedEV status (EV stopped accepting charge)
    this.sendStatusNotification(connectorId, 'SuspendedEV');
    connector.setStatus('SuspendedEV');

    // Wait a moment then stop transaction
    setTimeout(async () => {
      await this.stopTransaction(connectorId);
    }, 1000);
  }

  public sendStatusNotification(
    connectorId: number,
    status: ConnectorStatus,
    errorCode: ChargePointErrorCode =
      status === 'Faulted' ? 'OtherError' : this.connectors.get(connectorId)?.warningCode ?? 'NoError'
  ): void {
    if (!this.client.isConnected) return;

    const request = {
      connectorId,
      status,
      errorCode,
      timestamp: new Date().toISOString(),
    };

    this.logSend('StatusNotification', request, connectorId);
    this.client.sendCall('StatusNotification', request).catch((error) => {
      this.log('error', `StatusNotification failed: ${error}`, undefined, connectorId);
    });
  }

  private sendMeterValues(connectorId: number): void {
    const connector = this.connectors.get(connectorId);
    if (!connector || !this.client.isConnected) return;

    const meterValues = connector.getMeterValues();
    const sampledValues: SampledValue[] = [
      {
        value: meterValues.CurrentImport.toFixed(1),
        context: 'Sample.Periodic',
        format: 'Raw',
        measurand: 'Current.Import',
        location: 'Outlet',
        unit: 'A',
      },
      {
        value: meterValues.EnergyActive.toFixed(3),
        context: 'Sample.Periodic',
        format: 'Raw',
        measurand: 'Energy.Active.Import.Register',
        location: 'Outlet',
        unit: 'Wh',
      },
      {
        value: meterValues.PowerActive.toFixed(1),
        context: 'Sample.Periodic',
        format: 'Raw',
        measurand: 'Power.Active.Import',
        location: 'Outlet',
        unit: 'W',
      },
      {
        value: meterValues.Voltage.toFixed(1),
        context: 'Sample.Periodic',
        format: 'Raw',
        measurand: 'Voltage',
        location: 'Outlet',
        unit: 'V',
      },
      {
        value: Math.round(meterValues.SoC).toString(),
        context: 'Sample.Periodic',
        format: 'Raw',
        measurand: 'SoC',
        location: 'EV',
        unit: 'Percent',
      },
      {
        value: (meterValues.PowerOffered * 1000).toFixed(0),
        context: 'Sample.Periodic',
        format: 'Raw',
        measurand: 'Power.Offered',
        location: 'Outlet',
        unit: 'W',
      },
    ];

    const meterValue: MeterValue = {
      timestamp: new Date().toISOString(),
      sampledValue: sampledValues,
    };

    const request = {
      connectorId,
      transactionId: connector.transactionId,
      meterValue: [meterValue],
    };

    this.logSend('MeterValues', request, connectorId);
    this.client.sendCall('MeterValues', request).catch((error) => {
      this.log('error', `MeterValues failed: ${error}`, undefined, connectorId);
    });
  }

  private sendHeartbeat(): void {
    if (!this.client.isConnected) return;

    this.logSend('Heartbeat', {});
    this.client.sendCall('Heartbeat', {}).catch((error) => {
      this.log('error', `Heartbeat failed: ${error}`);
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    if (this.heartbeatIntervalMs > 0) {
      this.heartbeatInterval = setInterval(() => this.sendHeartbeat(), this.heartbeatIntervalMs);
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  // Connector actions
  public plugIn(connectorId: number, vehicle?: VehicleProfile): void {
    const connector = this.connectors.get(connectorId);
    if (connector) {
      connector.plugIn(vehicle ? sanitizeVehicle(vehicle) : undefined);
      if (this.client.isConnected) {
        this.sendStatusNotification(connectorId, 'Preparing');
      }
    }
  }

  public plugOut(connectorId: number): boolean {
    const connector = this.connectors.get(connectorId);
    if (connector && connector.plugOut()) {
      // Apply a ChangeAvailability(Inoperative) that was waiting for the transaction to end
      let nextStatus: ConnectorStatus = 'Available';
      if (this.pendingInoperative.delete(connectorId)) {
        nextStatus = 'Unavailable';
        connector.setStatus(nextStatus);
      }
      if (this.client.isConnected) {
        this.sendStatusNotification(connectorId, nextStatus);
      }
      return true;
    }
    return false;
  }

  public async rfidScan(connectorId: number, idTag: string): Promise<boolean> {
    const connector = this.connectors.get(connectorId);
    if (!connector || connector.status !== 'Preparing') {
      this.log('warn', 'RFID scan requires Preparing state', undefined, connectorId);
      return false;
    }

    if (!this.client.isConnected) {
      this.log('warn', 'Not connected to server', undefined, connectorId);
      return false;
    }

    const authorized = await this.authorize(connectorId, idTag);
    if (authorized) {
      return await this.startTransaction(connectorId, idTag);
    }
    return false;
  }

  // Status management
  private setStatus(status: ChargePointStatus): void {
    this._status = status;
    this.onStatusChangeHandler?.(this.id, status);
    this.onStateUpdateHandler?.(this.id);
  }

  // Getters
  public get status(): ChargePointStatus {
    return this._status;
  }

  public getConnector(connectorId: number): Connector | undefined {
    return this.connectors.get(connectorId);
  }

  public getState(): ChargePointState {
    const connectorsState = new Map<number, ReturnType<Connector['getState']>>();
    for (const [id, connector] of this.connectors) {
      connectorsState.set(id, connector.getState());
    }

    return {
      id: this.id,
      config: this.config,
      status: this._status,
      connectors: connectorsState,
      heartbeatInterval: this.heartbeatIntervalMs,
      reconnectAttempts: this.reconnectAttempts,
    };
  }

  public getConfig(): ChargePointConfig {
    return { ...this.config };
  }

  public updateConfig(config: Partial<ChargePointConfig>): void {
    this.config = { ...this.config, ...config };
    if (config.endpointUrl || config.id) {
      this.client.updateConfig(this.config.id, this.config.endpointUrl);
    }
    if (config.connectorCount !== undefined && config.connectorCount !== this.connectors.size) {
      this.applyConnectorCount(config.connectorCount);
    }
  }

  // Event handlers
  public onStatusChange(handler: (cpId: string, status: ChargePointStatus) => void): void {
    this.onStatusChangeHandler = handler;
  }

  public onConnectorStatusChange(handler: (cpId: string, connectorId: number, status: ConnectorStatus) => void): void {
    this.onConnectorStatusChangeHandler = handler;
  }

  public onLog(handler: (entry: LogEntry) => void): void {
    this.onLogHandler = handler;
  }

  public onStateUpdate(handler: (cpId: string) => void): void {
    this.onStateUpdateHandler = handler;
  }

  private log(level: LogEntry['level'], message: string, data?: any, connectorId?: number): void {
    const entry: LogEntry = {
      timestamp: new Date(),
      chargePointId: this.id,
      connectorId,
      level,
      direction: 'info',
      message,
      data,
    };
    this.onLogHandler?.(entry);
    console.log(`[${this.id}${connectorId ? `:${connectorId}` : ''}] ${message}`, data || '');
  }

  private logSend(action: string, payload?: any, connectorId?: number): void {
    const entry: LogEntry = {
      timestamp: new Date(),
      chargePointId: this.id,
      connectorId,
      level: 'info',
      direction: 'send',
      action,
      message: `${action}`,
      data: payload,
    };
    this.onLogHandler?.(entry);
    console.log(`[${this.id}] CP → CS: ${action}`, payload || '');
  }

  private logReceive(action: string, payload?: any, connectorId?: number): void {
    const entry: LogEntry = {
      timestamp: new Date(),
      chargePointId: this.id,
      connectorId,
      level: 'info',
      direction: 'receive',
      action,
      message: `${action}`,
      data: payload,
    };
    this.onLogHandler?.(entry);
    console.log(`[${this.id}] CS → CP: ${action}`, payload || '');
  }

  // Cleanup
  public destroy(): void {
    this.disconnect();
    for (const connector of this.connectors.values()) {
      connector.destroy();
    }
    this.connectors.clear();
  }
}
