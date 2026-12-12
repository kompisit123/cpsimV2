<script setup lang="ts">
import { computed } from 'vue';
import type { ConnectorState } from '../types/chargepoint';

const props = defineProps<{
  connector: ConnectorState;
  chargePointId: string;
  chargingPowerKw: number;
}>();

const emit = defineEmits<{
  plugIn: [connectorId: number];
  plugOut: [connectorId: number];
  rfidScan: [connectorId: number, idTag: string];
  stopTransaction: [connectorId: number];
  triggerFault: [connectorId: number];
}>();

const rfidTag = defineModel<string>('rfidTag', { default: 'RFID001' });

const statusColor = computed(() => {
  const colors: Record<string, string> = {
    Available: '#4CAF50',
    Preparing: '#2196F3',
    Charging: '#00ff88',
    SuspendedEVSE: '#FF9800',
    SuspendedEV: '#FF9800',
    Finishing: '#FF9800',
    Reserved: '#9C27B0',
    Unavailable: '#9E9E9E',
    Faulted: '#f44336',
  };
  return colors[props.connector.status] || '#9E9E9E';
});

const displayStatus = computed(() => {
  if (props.connector.countdownSeconds !== null && props.connector.countdownSeconds > 0) {
    return `Starting in ${props.connector.countdownSeconds}...`;
  }
  return props.connector.status;
});

const canPlugOut = computed(() => {
  return props.connector.status === 'Finishing' || props.connector.status === 'Faulted';
});

const canRfidScan = computed(() => {
  return props.connector.status === 'Preparing';
});

const canStop = computed(() => {
  return props.connector.isCharging || props.connector.status === 'Charging';
});

const chargedKwh = computed(() => {
  if (props.connector.meterStart === null) return 0;
  return (props.connector.meterSampling.EnergyActive - props.connector.meterStart) / 1000;
});
</script>

<template>
  <div class="connector-card">
    <div class="connector-header">
      <span class="connector-id">Connector {{ connector.id }}</span>
      <span class="connector-status" :style="{ color: statusColor }">
        {{ displayStatus }}
      </span>
    </div>

    <!-- Meter Values Display -->
    <div v-if="connector.isCharging || connector.status === 'Charging'" class="meter-values">
      <div class="meter-item">
        <span class="meter-label">Energy</span>
        <span class="meter-value">{{ Math.round(connector.meterSampling.EnergyActive) }}</span>
        <span class="meter-unit">Wh</span>
      </div>
      <div class="meter-item voltage">
        <span class="meter-label">Voltage</span>
        <span class="meter-value">{{ connector.meterSampling.Voltage.toFixed(1) }}</span>
        <span class="meter-unit">V</span>
      </div>
      <div class="meter-item current">
        <span class="meter-label">Current</span>
        <span class="meter-value">{{ connector.meterSampling.CurrentImport.toFixed(1) }}</span>
        <span class="meter-unit">A</span>
      </div>
      <div class="meter-item power">
        <span class="meter-label">Power</span>
        <span class="meter-value">{{ Math.round(connector.meterSampling.PowerActive) }}</span>
        <span class="meter-unit">W</span>
      </div>
      <div class="meter-item soc">
        <span class="meter-label">Battery</span>
        <span class="meter-value">{{ connector.meterSampling.SoC.toFixed(1) }}</span>
        <span class="meter-unit">%</span>
      </div>
      <div class="meter-item charged">
        <span class="meter-label">Charged</span>
        <span class="meter-value">{{ chargedKwh.toFixed(3) }}</span>
        <span class="meter-unit">kWh</span>
      </div>
    </div>

    <!-- Target SoC Progress -->
    <div v-if="connector.isCharging || connector.status === 'Charging'" class="soc-progress">
      <div class="progress-bar">
        <div
          class="progress-fill"
          :style="{ width: `${(connector.meterSampling.SoC / connector.targetSoC) * 100}%` }"
        ></div>
      </div>
      <span class="progress-text">{{ connector.meterSampling.SoC.toFixed(1) }}% / {{ connector.targetSoC }}%</span>
    </div>

    <!-- Active Transaction Info -->
    <div v-if="connector.idTag" class="transaction-info">
      <span>idTag: {{ connector.idTag }}</span>
      <span v-if="connector.transactionId">Transaction: {{ connector.transactionId }}</span>
    </div>

    <!-- Actions -->
    <div class="connector-actions">
      <button
        v-if="connector.status === 'Available'"
        class="btn btn-plug-in"
        @click="emit('plugIn', connector.id)"
      >
        🔌 Plug In
      </button>

      <button
        class="btn btn-plug-out"
        :disabled="!canPlugOut"
        @click="emit('plugOut', connector.id)"
      >
        ⬅ Plug Out
      </button>

      <button
        class="btn btn-fault"
        @click="emit('triggerFault', connector.id)"
      >
        ⚠ Fault
      </button>
    </div>

    <!-- RFID Scan -->
    <div v-if="canRfidScan" class="rfid-section">
      <input
        v-model="rfidTag"
        type="text"
        placeholder="idTag"
        class="rfid-input"
      />
      <button
        class="btn btn-rfid"
        @click="emit('rfidScan', connector.id, rfidTag)"
      >
        💳 RFID Scan
      </button>
    </div>

    <!-- Stop Transaction -->
    <div v-if="canStop" class="stop-section">
      <button
        class="btn btn-stop"
        @click="emit('stopTransaction', connector.id)"
      >
        ⏹ Stop Transaction
      </button>
    </div>
  </div>
</template>

<style scoped>
.connector-card {
  background: #2a2a2a;
  border-radius: 8px;
  padding: 12px;
  margin: 8px 0;
}

.connector-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.connector-id {
  font-weight: bold;
  color: #fff;
}

.connector-status {
  font-weight: bold;
  font-size: 14px;
}

.meter-values {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin: 10px 0;
}

.meter-item {
  background: #333;
  padding: 8px;
  border-radius: 6px;
  text-align: center;
}

.meter-label {
  display: block;
  color: #888;
  font-size: 11px;
}

.meter-value {
  display: block;
  font-size: 18px;
  font-weight: bold;
  color: #fff;
}

.meter-unit {
  color: #888;
  font-size: 12px;
}

.meter-item.voltage .meter-value { color: #ffcc00; }
.meter-item.current .meter-value { color: #00ccff; }
.meter-item.power .meter-value { color: #00ff88; }
.meter-item.soc .meter-value { color: #ff6600; }
.meter-item.charged .meter-value { color: #ff00ff; }

.transaction-info {
  display: flex;
  gap: 15px;
  color: #888;
  font-size: 12px;
  margin: 8px 0;
}

.connector-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  flex-wrap: wrap;
}

.btn {
  padding: 6px 12px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  transition: opacity 0.2s;
}

.btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-plug-in { background: #2196F3; color: white; }
.btn-plug-out { background: #9E9E9E; color: white; }
.btn-fault { background: #f44336; color: white; }
.btn-rfid { background: #9C27B0; color: white; }
.btn-stop { background: #FF5722; color: white; }

.rfid-section, .stop-section {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  align-items: center;
}

.rfid-input {
  flex: 1;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid #444;
  background: #333;
  color: #fff;
}

.soc-progress {
  margin: 10px 0;
}

.progress-bar {
  height: 8px;
  background: #333;
  border-radius: 4px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #ff6600, #00ff88);
  transition: width 0.3s ease;
}

.progress-text {
  display: block;
  text-align: center;
  color: #888;
  font-size: 12px;
  margin-top: 4px;
}
</style>
