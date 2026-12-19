<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import type { ChargePointConfig, ChargePointState } from '../types/chargepoint';
import { MAX_CONNECTORS } from '../types/chargepoint';

const props = defineProps<{
  state: ChargePointState;
}>();

const emit = defineEmits<{
  save: [config: Partial<ChargePointConfig>];
  close: [];
}>();

// Form values - initialize from state
const endpointUrl = ref(props.state.config.endpointUrl);
const vendor = ref(props.state.config.vendor);
const model = ref(props.state.config.model);
const chargingPowerKw = ref(props.state.config.chargingPowerKw);
const initialSoC = ref(props.state.config.initialSoC);
const targetSoC = ref(props.state.config.targetSoC);
const batteryCapacityKwh = ref(props.state.config.batteryCapacityKwh);
const maxEvPowerKw = ref(props.state.config.maxEvPowerKw ?? 350);
const connectorCount = ref(props.state.connectors.size);
const startDelaySec = ref(props.state.config.startDelaySec);
const firstMeterValueDelaySec = ref(props.state.config.firstMeterValueDelaySec);
const meterValueIntervalSec = ref(props.state.config.meterValueIntervalSec);

// Watch for state changes
watch(() => props.state, (newState) => {
  endpointUrl.value = newState.config.endpointUrl;
  vendor.value = newState.config.vendor;
  model.value = newState.config.model;
  chargingPowerKw.value = newState.config.chargingPowerKw;
  initialSoC.value = newState.config.initialSoC;
  targetSoC.value = newState.config.targetSoC;
  batteryCapacityKwh.value = newState.config.batteryCapacityKwh;
  maxEvPowerKw.value = newState.config.maxEvPowerKw ?? 350;
  startDelaySec.value = newState.config.startDelaySec;
  firstMeterValueDelaySec.value = newState.config.firstMeterValueDelaySec;
  meterValueIntervalSec.value = newState.config.meterValueIntervalSec;
}, { immediate: true });

const connectorCountValid = computed(() => {
  const n = connectorCount.value;
  return Number.isInteger(n) && n >= 1 && n <= MAX_CONNECTORS;
});

// Connectors above the new count must be idle (Available, no transaction) to be removed
const blockedConnectorIds = computed(() => {
  if (!connectorCountValid.value) return [];
  const ids: number[] = [];
  for (const [id, c] of props.state.connectors) {
    if (id > connectorCount.value && (c.isCharging || c.status !== 'Available')) ids.push(id);
  }
  return ids;
});

function handleSave() {
  if (!connectorCountValid.value || blockedConnectorIds.value.length > 0) return;
  const config: Partial<ChargePointConfig> = {
    connectorCount: connectorCount.value,
    endpointUrl: endpointUrl.value,
    vendor: vendor.value,
    model: model.value,
    chargingPowerKw: chargingPowerKw.value,
    initialSoC: initialSoC.value,
    targetSoC: targetSoC.value,
    batteryCapacityKwh: batteryCapacityKwh.value,
    maxEvPowerKw: maxEvPowerKw.value,
    startDelaySec: startDelaySec.value,
    firstMeterValueDelaySec: firstMeterValueDelaySec.value,
    meterValueIntervalSec: meterValueIntervalSec.value,
  };
  emit('save', config);
}
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal">
      <div class="modal-header">
        <h2>Edit ChargePoint: {{ state.id }}</h2>
        <button class="close-btn" @click="emit('close')">x</button>
      </div>

      <div class="modal-body">
        <!-- Connection Settings -->
        <div class="form-section">
          <h3>Connection</h3>
          <div class="form-group">
            <label>Endpoint URL</label>
            <input v-model="endpointUrl" type="text" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Vendor</label>
              <input v-model="vendor" type="text" />
            </div>
            <div class="form-group">
              <label>Model</label>
              <input v-model="model" type="text" />
            </div>
          </div>
        </div>

        <!-- Charging Settings -->
        <div class="form-section">
          <h3>Charging Settings</h3>
          <div class="form-row">
            <div class="form-group">
              <label>Connectors (1-{{ MAX_CONNECTORS }})</label>
              <input v-model.number="connectorCount" type="number" min="1" :max="MAX_CONNECTORS" />
            </div>
            <div class="form-group">
              <label>Power (kW)</label>
              <input v-model.number="chargingPowerKw" type="number" min="1" max="350" />
            </div>
          </div>
          <p v-if="!connectorCountValid" class="hint error">Connectors must be a whole number from 1 to {{ MAX_CONNECTORS }}</p>
          <p v-else-if="blockedConnectorIds.length > 0" class="hint error">
            Cannot remove connector {{ blockedConnectorIds.join(', ') }}: must be Available with no transaction
          </p>
          <p v-else class="hint">Removing connectors takes the highest numbers first</p>
        </div>

        <!-- Default EV -->
        <div class="form-section">
          <h3>Default EV</h3>
          <div class="form-row">
            <div class="form-group">
              <label>Battery (kWh)</label>
              <input v-model.number="batteryCapacityKwh" type="number" min="1" />
            </div>
            <div class="form-group">
              <label>Max EV power (kW)</label>
              <input v-model.number="maxEvPowerKw" type="number" min="1" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Initial SoC (%)</label>
              <input v-model.number="initialSoC" type="number" min="0" max="100" />
            </div>
            <div class="form-group">
              <label>Target SoC (%)</label>
              <input v-model.number="targetSoC" type="number" min="1" max="100" />
            </div>
          </div>
          <p class="hint">Used when no EV is chosen at Plug In (e.g. RemoteStartTransaction). Each connector can use a different EV when plugging in.</p>
          <p class="hint">Actual charging power = the lower of charger Power and Max EV power. EV disconnects automatically at Target SoC.</p>
        </div>

        <!-- Timing Settings -->
        <div class="form-section">
          <h3>Timing (seconds)</h3>
          <div class="form-row">
            <div class="form-group">
              <label>Start delay</label>
              <input v-model.number="startDelaySec" type="number" min="0" />
            </div>
            <div class="form-group">
              <label>First MeterValues delay</label>
              <input v-model.number="firstMeterValueDelaySec" type="number" min="0" />
            </div>
            <div class="form-group">
              <label>MeterValues interval</label>
              <input v-model.number="meterValueIntervalSec" type="number" min="1" />
            </div>
          </div>
          <p class="hint">Start delay: StartTransaction accepted → StatusNotification(Charging). First MeterValues delay: Charging → first MeterValues. Applies to the next transaction.</p>
        </div>

        <!-- Current Status Info -->
        <div class="form-section">
          <h3>Current Status</h3>
          <div class="status-info">
            <span>Status: <strong :style="{ color: state.status === 'Connected' ? '#4CAF50' : '#f44336' }">{{ state.status }}</strong></span>
            <span>Connectors: {{ state.connectors.size }}</span>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-cancel" @click="emit('close')">Cancel</button>
        <button
          class="btn btn-save"
          :disabled="!connectorCountValid || blockedConnectorIds.length > 0"
          @click="handleSave"
        >
          Save Changes
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
}

.modal {
  background: #1e1e1e;
  border-radius: 12px;
  width: 90%;
  max-width: 500px;
  max-height: 90vh;
  overflow-y: auto;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 15px 20px;
  border-bottom: 1px solid #333;
}

.modal-header h2 {
  margin: 0;
  color: #fff;
  font-size: 18px;
}

.close-btn {
  background: none;
  border: none;
  color: #888;
  font-size: 20px;
  cursor: pointer;
}

.modal-body {
  padding: 20px;
}

.form-section {
  margin-bottom: 20px;
}

.form-section h3 {
  color: #888;
  font-size: 14px;
  margin: 0 0 10px 0;
}

.form-group {
  margin-bottom: 12px;
}

.form-group label {
  display: block;
  color: #888;
  font-size: 12px;
  margin-bottom: 5px;
}

.form-group input {
  width: 100%;
  padding: 10px;
  border: 1px solid #444;
  border-radius: 6px;
  background: #2a2a2a;
  color: #fff;
  font-size: 14px;
}

.form-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 10px;
}

.status-info {
  display: flex;
  gap: 20px;
  color: #888;
  font-size: 13px;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 15px 20px;
  border-top: 1px solid #333;
}

.btn {
  padding: 10px 20px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
}

.btn-cancel {
  background: #444;
  color: #fff;
}

.btn-save {
  background: #2196F3;
  color: white;
}

.hint {
  color: #666;
  font-size: 11px;
  margin-top: 5px;
}

.hint.error {
  color: #f44336;
}

.btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
</style>
