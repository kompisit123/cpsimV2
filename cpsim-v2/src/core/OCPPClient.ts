import { v4 as uuidv4 } from 'uuid';
import type { OCPPMessage, OCPPMessageType } from '../types/ocpp';

export type OCPPEventHandler = (message: OCPPMessage) => void;
export type ConnectionEventHandler = () => void;
export type ErrorEventHandler = (error: Event) => void;

export class OCPPClient {
  private websocket: WebSocket | null = null;
  private chargePointId: string;
  private endpointUrl: string;
  private pendingCalls: Map<string, { resolve: (value: any) => void; reject: (reason: any) => void; timeout: ReturnType<typeof setTimeout> }> = new Map();
  private callTimeout: number = 30000; // 30 seconds

  // Event handlers
  private onMessageHandler: OCPPEventHandler | null = null;
  private onConnectHandler: ConnectionEventHandler | null = null;
  private onDisconnectHandler: ConnectionEventHandler | null = null;
  private onErrorHandler: ErrorEventHandler | null = null;
  private onIncomingCallHandler: ((action: string, payload: any, uniqueId: string) => any) | null = null;

  constructor(chargePointId: string, endpointUrl: string) {
    this.chargePointId = chargePointId;
    this.endpointUrl = endpointUrl;
  }

  public get isConnected(): boolean {
    return this.websocket !== null && this.websocket.readyState === WebSocket.OPEN;
  }

  public get readyState(): number {
    return this.websocket?.readyState ?? WebSocket.CLOSED;
  }

  public connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.websocket) {
        this.websocket.close();
      }

      const url = `${this.endpointUrl}/${this.chargePointId}`;
      this.websocket = new WebSocket(url, ['ocpp1.6', 'ocpp1.5']);

      this.websocket.onopen = () => {
        console.log(`[${this.chargePointId}] WebSocket connected`);
        this.onConnectHandler?.();
        resolve();
      };

      this.websocket.onmessage = (event) => {
        this.handleMessage(event.data);
      };

      this.websocket.onclose = (event) => {
        console.log(`[${this.chargePointId}] WebSocket closed:`, event.code);
        this.cleanup();
        this.onDisconnectHandler?.();
      };

      this.websocket.onerror = (error) => {
        console.error(`[${this.chargePointId}] WebSocket error:`, error);
        this.onErrorHandler?.(error);
        reject(error);
      };
    });
  }

  public disconnect(): void {
    if (this.websocket) {
      this.websocket.close(3001, 'Client disconnect');
      this.websocket = null;
    }
    this.cleanup();
  }

  private cleanup(): void {
    // Clear all pending calls
    for (const [, pending] of this.pendingCalls) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Connection closed'));
    }
    this.pendingCalls.clear();
  }

  private handleMessage(data: string): void {
    try {
      const parsed = JSON.parse(data);
      const messageTypeId = parsed[0] as OCPPMessageType;
      const uniqueId = parsed[1] as string;

      if (messageTypeId === 2) {
        // Call from Central System
        const action = parsed[2] as string;
        const payload = parsed[3] || {};

        console.log(`[${this.chargePointId}] Received Call:`, action, payload);

        if (this.onIncomingCallHandler) {
          const response = this.onIncomingCallHandler(action, payload, uniqueId);
          if (response !== undefined) {
            this.sendCallResult(uniqueId, response);
          }
        }
      } else if (messageTypeId === 3) {
        // CallResult
        const payload = parsed[2] || {};
        const pending = this.pendingCalls.get(uniqueId);

        if (pending) {
          clearTimeout(pending.timeout);
          this.pendingCalls.delete(uniqueId);
          pending.resolve(payload);
        }

        const message: OCPPMessage = {
          messageTypeId,
          uniqueId,
          payload,
        };
        this.onMessageHandler?.(message);
      } else if (messageTypeId === 4) {
        // CallError
        const errorCode = parsed[2] as string;
        const errorDescription = parsed[3] as string;
        const pending = this.pendingCalls.get(uniqueId);

        if (pending) {
          clearTimeout(pending.timeout);
          this.pendingCalls.delete(uniqueId);
          pending.reject(new Error(`${errorCode}: ${errorDescription}`));
        }

        console.error(`[${this.chargePointId}] CallError:`, errorCode, errorDescription);
      }
    } catch (error) {
      console.error(`[${this.chargePointId}] Error parsing message:`, error);
    }
  }

  public sendCall<T = any>(action: string, payload: any): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error('Not connected'));
        return;
      }

      const uniqueId = uuidv4();
      const message = JSON.stringify([2, uniqueId, action, payload]);

      const timeout = setTimeout(() => {
        this.pendingCalls.delete(uniqueId);
        reject(new Error(`Timeout waiting for response to ${action}`));
      }, this.callTimeout);

      this.pendingCalls.set(uniqueId, { resolve, reject, timeout });

      console.log(`[${this.chargePointId}] Sending:`, action, payload);
      this.websocket!.send(message);
    });
  }

  public sendCallResult(uniqueId: string, payload: any): void {
    if (!this.isConnected) return;

    const message = JSON.stringify([3, uniqueId, payload]);
    this.websocket!.send(message);
    console.log(`[${this.chargePointId}] Sent CallResult:`, payload);
  }

  public sendCallError(uniqueId: string, errorCode: string, errorDescription: string): void {
    if (!this.isConnected) return;

    const message = JSON.stringify([4, uniqueId, errorCode, errorDescription, {}]);
    this.websocket!.send(message);
  }

  // Event handler setters
  public onMessage(handler: OCPPEventHandler): void {
    this.onMessageHandler = handler;
  }

  public onConnect(handler: ConnectionEventHandler): void {
    this.onConnectHandler = handler;
  }

  public onDisconnect(handler: ConnectionEventHandler): void {
    this.onDisconnectHandler = handler;
  }

  public onError(handler: ErrorEventHandler): void {
    this.onErrorHandler = handler;
  }

  public onIncomingCall(handler: (action: string, payload: any, uniqueId: string) => any): void {
    this.onIncomingCallHandler = handler;
  }

  public updateConfig(chargePointId: string, endpointUrl: string): void {
    this.chargePointId = chargePointId;
    this.endpointUrl = endpointUrl;
  }
}
