import { defineStore } from 'pinia';
import { shallowRef, ref, computed } from 'vue';
import { ChargePoint } from '../core/ChargePoint';
import type { ChargePointConfig, ChargePointState, LogEntry } from '../types/chargepoint';

export const useChargePointStore = defineStore('chargePoints', () => {
  // State - use shallowRef for class instances to avoid deep reactivity issues
  const chargePoints = shallowRef<Map<string, ChargePoint>>(new Map());
  const chargePointStates = ref<Map<string, ChargePointState>>(new Map());
  const logs = ref<LogEntry[]>([]);
  const maxLogs = ref(1000);

  // Default configuration
  const defaultConfig: Omit<ChargePointConfig, 'id'> = {
    endpointUrl: 'wss://ch-ocpp.peatech.space/ocpp',
    vendor: 'PEA-Company',
    model: 'PEA-Sim',
    serialNumber: '',
    firmwareVersion: '1.0.0',
    connectorCount: 2,
    chargingPowerKw: 50,
    initialSoC: 10,
    targetSoC: 80,
    batteryCapacityKwh: 60,
    maxEvPowerKw: 350, // No EV limit by default (charger power applies)
    startDelaySec: 5,
    firstMeterValueDelaySec: 5,
    meterValueIntervalSec: 5,
  };

  // Computed
  const chargePointList = computed(() => Array.from(chargePoints.value.values()));
  const chargePointCount = computed(() => chargePoints.value.size);

  // Actions
  function addChargePoint(config: ChargePointConfig): ChargePoint {
    if (chargePoints.value.has(config.id)) {
      throw new Error(`ChargePoint ${config.id} already exists`);
    }

    const cp = new ChargePoint(config);

    // Setup event handlers
    cp.onStatusChange((cpId, _status) => {
      updateChargePointState(cpId);
    });

    cp.onConnectorStatusChange((cpId, _connectorId, _status) => {
      updateChargePointState(cpId);
    });

    cp.onLog((entry) => {
      addLog(entry);
    });

    cp.onStateUpdate((cpId) => {
      updateChargePointState(cpId);
    });

    const newMap = new Map(chargePoints.value);
    newMap.set(config.id, cp);
    chargePoints.value = newMap;
    updateChargePointState(config.id);

    addLog({
      timestamp: new Date(),
      chargePointId: config.id,
      level: 'info',
      message: `ChargePoint created with ${config.connectorCount} connectors`,
    });

    // Auto-save to localStorage
    saveToLocalStorage();

    return cp;
  }

  function removeChargePoint(id: string): boolean {
    const cp = chargePoints.value.get(id);
    if (cp) {
      cp.destroy();
      const newMap = new Map(chargePoints.value);
      newMap.delete(id);
      chargePoints.value = newMap;
      chargePointStates.value.delete(id);

      addLog({
        timestamp: new Date(),
        chargePointId: id,
        level: 'info',
        message: 'ChargePoint removed',
      });

      // Auto-save to localStorage
      saveToLocalStorage();

      return true;
    }
    return false;
  }

  function getChargePoint(id: string): ChargePoint | undefined {
    return chargePoints.value.get(id);
  }

  function getChargePointState(id: string): ChargePointState | undefined {
    return chargePointStates.value.get(id);
  }

  function updateChargePointState(id: string): void {
    const cp = chargePoints.value.get(id);
    if (cp) {
      // Create new Map to trigger Vue reactivity
      const newStates = new Map(chargePointStates.value);
      newStates.set(id, cp.getState());
      chargePointStates.value = newStates;
    }
  }

  function updateChargePointConfig(id: string, config: Partial<ChargePointConfig>): void {
    const cp = chargePoints.value.get(id);
    if (cp) {
      cp.updateConfig(config);
      updateChargePointState(id);
      // Auto-save to localStorage
      saveToLocalStorage();

      addLog({
        timestamp: new Date(),
        chargePointId: id,
        level: 'info',
        message: 'Configuration updated',
      });
    }
  }

  // Bulk operations
  async function connectAll(): Promise<void> {
    const promises = Array.from(chargePoints.value.values()).map((cp) =>
      cp.connect().catch((error) => console.error(`Failed to connect ${cp.id}:`, error))
    );
    await Promise.all(promises);
  }

  function disconnectAll(): void {
    for (const cp of chargePoints.value.values()) {
      cp.disconnect();
    }
  }

  // Create multiple charge points
  function createBulkChargePoints(
    prefix: string,
    count: number,
    startIndex: number = 1,
    baseConfig: Partial<ChargePointConfig> = {}
  ): ChargePoint[] {
    const created: ChargePoint[] = [];

    for (let i = 0; i < count; i++) {
      const id = `${prefix}${startIndex + i}`;
      const config: ChargePointConfig = {
        ...defaultConfig,
        ...baseConfig,
        id,
      };

      try {
        const cp = addChargePoint(config);
        created.push(cp);
      } catch (error) {
        console.error(`Failed to create ${id}:`, error);
      }
    }

    return created;
  }

  // Logging
  function addLog(entry: LogEntry): void {
    logs.value.unshift(entry);
    if (logs.value.length > maxLogs.value) {
      logs.value = logs.value.slice(0, maxLogs.value);
    }
  }

  function clearLogs(): void {
    logs.value = [];
  }

  function getLogsForChargePoint(cpId: string): LogEntry[] {
    return logs.value.filter((log) => log.chargePointId === cpId);
  }

  // Persistence
  function saveToLocalStorage(): void {
    const configs: ChargePointConfig[] = [];
    for (const cp of chargePoints.value.values()) {
      configs.push(cp.getConfig());
    }
    localStorage.setItem('cpsim.chargePoints', JSON.stringify(configs));
  }

  function loadFromLocalStorage(): void {
    const saved = localStorage.getItem('cpsim.chargePoints');
    if (saved) {
      try {
        const configs: ChargePointConfig[] = JSON.parse(saved);
        for (const config of configs) {
          if (!chargePoints.value.has(config.id)) {
            // Merge defaults so configs saved before new fields existed still work
            addChargePoint({ ...defaultConfig, ...config });
          }
        }
      } catch (error) {
        console.error('Failed to load saved charge points:', error);
      }
    }
  }

  // Cleanup
  function destroyAll(): void {
    for (const cp of chargePoints.value.values()) {
      cp.destroy();
    }
    chargePoints.value = new Map();
    chargePointStates.value.clear();
  }

  return {
    // State
    chargePoints,
    chargePointStates,
    logs,
    defaultConfig,

    // Computed
    chargePointList,
    chargePointCount,

    // Actions
    addChargePoint,
    removeChargePoint,
    getChargePoint,
    getChargePointState,
    updateChargePointState,
    updateChargePointConfig,
    connectAll,
    disconnectAll,
    createBulkChargePoints,
    addLog,
    clearLogs,
    getLogsForChargePoint,
    saveToLocalStorage,
    loadFromLocalStorage,
    destroyAll,
  };
});
