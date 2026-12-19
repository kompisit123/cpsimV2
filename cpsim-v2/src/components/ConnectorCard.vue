<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ConnectorState } from '../types/chargepoint';
import { FAULT_ERROR_CODES } from '../types/ocpp';
import type { ChargePointErrorCode, SuspendKind } from '../types/ocpp';
import type { VehicleProfile } from '../types/chargepoint';
import { BUILTIN_EV_PRESETS, useEvPresets } from '../utils/vehicle';

const props = defineProps<{
  connector: ConnectorState;
  chargePointId: string;
  chargingPowerKw: number;
  defaultVehicle: VehicleProfile;
}>();

const emit = defineEmits<{
  plugIn: [connectorId: number, vehicle: VehicleProfile];
  plugOut: [connectorId: number];
  rfidScan: [connectorId: number, idTag: string];
  stopTransaction: [connectorId: number];
  triggerFault: [connectorId: number, errorCode: ChargePointErrorCode];
  suspend: [connectorId: number, kind: SuspendKind];
  resume: [connectorId: number];
  warn: [connectorId: number, errorCode: ChargePointErrorCode];
  clearWarn: [connectorId: number];
}>();

const rfidTag = defineModel<string>('rfidTag', { default: 'RFID001' });
const faultErrorCode = ref<ChargePointErrorCode>('OtherError');
const warnErrorCode = ref<ChargePointErrorCode>('HighTemperature');

// Plug In form: choose the EV that is being connected
const { userPresets, savePreset, deletePreset } = useEvPresets();
const showPlugForm = ref(false);
const CUSTOM = '__custom__';
const selectedPreset = ref(CUSTOM);
const evBattery = ref(60);
const evMaxPower = ref(350);
const evInitialSoC = ref(10);
const evTargetSoC = ref(80);
const newPresetName = ref('');

const allPresets = computed(() => [...BUILTIN_EV_PRESETS, ...userPresets.value]);
const isUserPreset = computed(() => userPresets.value.some((p) => p.name === selectedPreset.value));

// The form is only meaningful while the connector is free to plug into
const plugFormVisible = computed(() => showPlugForm.value && props.connector.status === 'Available');

function openPlugForm() {
  const d = props.defaultVehicle;
  selectedPreset.value = CUSTOM;
  evBattery.value = d.batteryCapacityKwh;
  evMaxPower.value = d.maxPowerKw;
  evInitialSoC.value = d.initialSoC;
  evTargetSoC.value = d.targetSoC;
  newPresetName.value = '';
  showPlugForm.value = true;
}

function onPresetChange() {
  const preset = allPresets.value.find((p) => p.name === selectedPreset.value);
  if (preset) {
    evBattery.value = preset.batteryCapacityKwh;
    evMaxPower.value = preset.maxPowerKw;
  }
}

function onSavePreset() {
  if (savePreset(newPresetName.value, evBattery.value, evMaxPower.value)) {
    selectedPreset.value = newPresetName.value.trim();
    newPresetName.value = '';
  }
}

function onDeletePreset() {
  deletePreset(selectedPreset.value);
  selectedPreset.value = CUSTOM;
}

function confirmPlugIn() {
  // Keep the preset name only while its values are unchanged
  const preset = allPresets.value.find((p) => p.name === selectedPreset.value);
  const matches = preset && preset.batteryCapacityKwh === evBattery.value && preset.maxPowerKw === evMaxPower.value;
  emit('plugIn', props.connector.id, {
    name: matches ? preset.name : 'Custom',
    batteryCapacityKwh: evBattery.value,
    maxPowerKw: evMaxPower.value,
    initialSoC: evInitialSoC.value,
    targetSoC: evTargetSoC.value,
  });
  showPlugForm.value = false;
}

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

// Preparing without a transaction = plugged in but not started (status stays Preparing during the start countdown)
const canPlugOut = computed(() => {
  return (
    props.connector.status === 'Finishing' ||
    props.connector.status === 'Faulted' ||
    (props.connector.status === 'Preparing' && !props.connector.isCharging)
  );
});

// Status stays Preparing during the start countdown, so also require no active transaction
const canRfidScan = computed(() => {
  return props.connector.status === 'Preparing' && !props.connector.isCharging;
});

// Warning (errorCode with unchanged status) only while a session is running
const canWarn = computed(() => {
  return props.connector.isCharging &&
    ['Charging', 'SuspendedEV', 'SuspendedEVSE'].includes(props.connector.status);
});

const canClearWarn = computed(() => props.connector.warningCode !== null);

// A fault can happen at any time except when the connector is already Faulted
const canFault = computed(() => {
  return props.connector.status !== 'Faulted';
});

const canStop = computed(() => {
  return props.connector.isCharging || props.connector.status === 'Charging';
});

const canSuspend = computed(() => {
  return props.connector.isCharging && props.connector.status === 'Charging';
});

const canResume = computed(() => {
  // suspendKind is null when SuspendedEV came from reaching Target SoC (session is ending)
  return props.connector.isCharging && props.connector.suspendKind !== null;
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

    <!-- Plug In: choose the EV -->
    <div v-if="plugFormVisible" class="plug-form">
      <div class="plug-row">
        <label>EV preset</label>
        <select v-model="selectedPreset" class="fault-select" @change="onPresetChange">
          <option :value="CUSTOM">Custom</option>
          <option
            v-for="p in allPresets"
            :key="p.name"
            :value="p.name"
            :title="`${p.batteryCapacityKwh} kWh, max ${p.maxPowerKw} kW`"
          >
            {{ p.name }}
          </option>
        </select>
        <button v-if="isUserPreset" class="btn btn-clear-warn" @click="onDeletePreset">Delete</button>
      </div>
      <div class="plug-grid">
        <label>Battery (kWh)<input v-model.number="evBattery" type="number" min="1" class="rfid-input" /></label>
        <label>Max EV power (kW)<input v-model.number="evMaxPower" type="number" min="1" class="rfid-input" /></label>
        <label>Initial SoC (%)<input v-model.number="evInitialSoC" type="number" min="0" max="100" class="rfid-input" /></label>
        <label>Target SoC (%)<input v-model.number="evTargetSoC" type="number" min="1" max="100" class="rfid-input" /></label>
      </div>
      <div class="plug-row">
        <input v-model="newPresetName" type="text" placeholder="Save battery/max power as preset..." class="rfid-input" />
        <button class="btn btn-clear-warn" :disabled="!newPresetName.trim()" @click="onSavePreset">Save preset</button>
      </div>
      <div class="plug-row">
        <button class="btn btn-plug-in" @click="confirmPlugIn">🔌 Use This EV</button>
        <button class="btn btn-plug-out" @click="showPlugForm = false">Cancel</button>
      </div>
    </div>

    <!-- EV currently connected -->
    <div v-if="connector.vehicle && connector.status !== 'Available'" class="transaction-info">
      <span>EV: {{ connector.vehicle.name }}</span>
      <span>{{ connector.vehicle.batteryCapacityKwh }} kWh</span>
      <span>max {{ connector.vehicle.maxPowerKw }} kW</span>
      <span>SoC {{ connector.vehicle.initialSoC }}% → {{ connector.vehicle.targetSoC }}%</span>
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
        @click="plugFormVisible ? (showPlugForm = false) : openPlugForm()"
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
        class="btn btn-suspend"
        :disabled="!canSuspend"
        @click="emit('suspend', connector.id, 'EV')"
      >
        ⏸ Suspend EV
      </button>

      <button
        class="btn btn-suspend"
        :disabled="!canSuspend"
        @click="emit('suspend', connector.id, 'EVSE')"
      >
        ⏸ Suspend EVSE
      </button>

      <button
        class="btn btn-resume"
        :disabled="!canResume"
        @click="emit('resume', connector.id)"
      >
        ▶ Resume
      </button>
    </div>

    <!-- Warning: errorCode reported while status stays the same -->
    <div class="fault-section">
      <select v-model="warnErrorCode" class="fault-select" :disabled="!canWarn">
        <option v-for="code in FAULT_ERROR_CODES" :key="code" :value="code">{{ code }}</option>
      </select>
      <button
        class="btn btn-warn"
        :disabled="!canWarn"
        @click="emit('warn', connector.id, warnErrorCode)"
      >
        ⚡ Warn
      </button>
      <button
        class="btn btn-clear-warn"
        :disabled="!canClearWarn"
        @click="emit('clearWarn', connector.id)"
      >
        Clear
      </button>
    </div>
    <div v-if="connector.warningCode" class="warning-info">
      Warning: {{ connector.warningCode }}
    </div>

    <!-- Fault -->
    <div class="fault-section">
      <select v-model="faultErrorCode" class="fault-select" :disabled="!canFault">
        <option v-for="code in FAULT_ERROR_CODES" :key="code" :value="code">{{ code }}</option>
      </select>
      <button
        class="btn btn-fault"
        :disabled="!canFault"
        @click="emit('triggerFault', connector.id, faultErrorCode)"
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
  min-width: 0; /* grid items default to min-width: auto and would grow with wide content */
  box-sizing: border-box;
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
.btn-suspend { background: #FF9800; color: white; }
.btn-resume { background: #4CAF50; color: white; }
.btn-warn { background: #FFC107; color: #222; }
.btn-clear-warn { background: #607D8B; color: white; }

.plug-form {
  background: #333;
  border-radius: 6px;
  padding: 10px;
  margin: 10px 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.plug-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.plug-row label {
  flex-shrink: 0;
}

.plug-row label,
.plug-grid label {
  color: #888;
  font-size: 11px;
}

.plug-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.plug-grid label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.plug-grid .rfid-input {
  width: 100%;
  flex: none;
}

.plug-row .btn {
  flex-shrink: 0;
  white-space: nowrap;
}

.warning-info {
  color: #FFC107;
  font-size: 12px;
  margin-top: 6px;
}
.btn-rfid { background: #9C27B0; color: white; }

.fault-section {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  align-items: center;
}

.fault-select {
  flex: 1 1 0;
  min-width: 0; /* let the select shrink below the width of its longest option */
  max-width: 100%;
  box-sizing: border-box;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid #444;
  background: #333;
  color: #fff;
  font-size: 13px;
  text-overflow: ellipsis;
  cursor: pointer;
}

.fault-select:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.btn-stop { background: #FF5722; color: white; }

.rfid-section, .stop-section {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  align-items: center;
}

.rfid-input {
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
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
