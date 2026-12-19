<script setup lang="ts">
import { ref, computed } from 'vue';
import type { ChargePointConfig } from '../types/chargepoint';
import { MAX_CONNECTORS } from '../types/chargepoint';

function clampConnectors(value: number): number {
  return Math.min(MAX_CONNECTORS, Math.max(1, Math.floor(value) || 1));
}

const props = defineProps<{
  defaultConfig: Omit<ChargePointConfig, 'id'>;
}>();

const emit = defineEmits<{
  add: [config: ChargePointConfig];
  addBulk: [prefix: string, count: number, startIndex: number, config: Partial<ChargePointConfig>];
  close: [];
}>();

const mode = ref<'single' | 'bulk'>('single');

// Single mode
const singleId = ref('station-01');
const endpointUrl = ref(props.defaultConfig.endpointUrl);
const vendor = ref(props.defaultConfig.vendor);
const model = ref(props.defaultConfig.model);
const connectorCount = ref(props.defaultConfig.connectorCount);
const chargingPowerKw = ref(props.defaultConfig.chargingPowerKw);
const initialSoC = ref(props.defaultConfig.initialSoC);
const targetSoC = ref(props.defaultConfig.targetSoC);
const batteryCapacityKwh = ref(props.defaultConfig.batteryCapacityKwh);
const maxEvPowerKw = ref(props.defaultConfig.maxEvPowerKw);
const startDelaySec = ref(props.defaultConfig.startDelaySec);
const firstMeterValueDelaySec = ref(props.defaultConfig.firstMeterValueDelaySec);
const meterValueIntervalSec = ref(props.defaultConfig.meterValueIntervalSec);

// Bulk mode
const bulkPrefix = ref('CP-');
const bulkCount = ref(10);
const bulkStartIndex = ref(1);
const bulkConnectorCount = ref(2);

const bulkPreview = computed(() => {
  const examples = [];
  for (let i = 0; i < Math.min(3, bulkCount.value); i++) {
    examples.push(`${bulkPrefix.value}${bulkStartIndex.value + i}`);
  }
  if (bulkCount.value > 3) {
    examples.push('...');
    examples.push(`${bulkPrefix.value}${bulkStartIndex.value + bulkCount.value - 1}`);
  }
  return examples.join(', ');
});

function handleAddSingle() {
  const config: ChargePointConfig = {
    id: singleId.value,
    endpointUrl: endpointUrl.value,
    vendor: vendor.value,
    model: model.value,
    connectorCount: clampConnectors(connectorCount.value),
    chargingPowerKw: chargingPowerKw.value,
    initialSoC: initialSoC.value,
    targetSoC: targetSoC.value,
    batteryCapacityKwh: batteryCapacityKwh.value,
    maxEvPowerKw: maxEvPowerKw.value,
    startDelaySec: startDelaySec.value,
    firstMeterValueDelaySec: firstMeterValueDelaySec.value,
    meterValueIntervalSec: meterValueIntervalSec.value,
  };
  emit('add', config);
}

function handleAddBulk() {
  const baseConfig: Partial<ChargePointConfig> = {
    endpointUrl: endpointUrl.value,
    vendor: vendor.value,
    model: model.value,
    connectorCount: clampConnectors(bulkConnectorCount.value),
    chargingPowerKw: chargingPowerKw.value,
    initialSoC: initialSoC.value,
    targetSoC: targetSoC.value,
    batteryCapacityKwh: batteryCapacityKwh.value,
    maxEvPowerKw: maxEvPowerKw.value,
    startDelaySec: startDelaySec.value,
    firstMeterValueDelaySec: firstMeterValueDelaySec.value,
    meterValueIntervalSec: meterValueIntervalSec.value,
  };
  emit('addBulk', bulkPrefix.value, bulkCount.value, bulkStartIndex.value, baseConfig);
}
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal">
      <div class="modal-header">
        <h2>Add ChargePoint</h2>
        <button class="close-btn" @click="emit('close')">✕</button>
      </div>

      <div class="mode-tabs">
        <button :class="{ active: mode === 'single' }" @click="mode = 'single'">
          Single
        </button>
        <button :class="{ active: mode === 'bulk' }" @click="mode = 'bulk'">
          Bulk Create
        </button>
      </div>

      <div class="modal-body">
        <!-- Single Mode -->
        <div v-if="mode === 'single'" class="form-section">
          <div class="form-group">
            <label>ChargePoint ID</label>
            <input v-model="singleId" type="text" placeholder="station-01" />
          </div>
        </div>

        <!-- Bulk Mode -->
        <div v-if="mode === 'bulk'" class="form-section">
          <div class="form-row">
            <div class="form-group">
              <label>Prefix</label>
              <input v-model="bulkPrefix" type="text" placeholder="CP-" />
            </div>
            <div class="form-group">
              <label>Start Index</label>
              <input v-model.number="bulkStartIndex" type="number" min="1" />
            </div>
            <div class="form-group">
              <label>Count</label>
              <input v-model.number="bulkCount" type="number" min="1" max="10000" />
            </div>
          </div>
          <div class="form-group">
            <label>Connectors per CP</label>
            <input v-model.number="bulkConnectorCount" type="number" min="1" :max="MAX_CONNECTORS" />
          </div>
          <div class="preview">
            Preview: {{ bulkPreview }}
          </div>
        </div>

        <!-- Common Settings -->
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

        <div class="form-section">
          <h3>Charging Settings</h3>
          <div class="form-row">
            <div class="form-group" v-if="mode === 'single'">
              <label>Connectors</label>
              <input v-model.number="connectorCount" type="number" min="1" :max="MAX_CONNECTORS" />
            </div>
            <div class="form-group">
              <label>Power (kW)</label>
              <input v-model.number="chargingPowerKw" type="number" min="1" max="350" />
            </div>
          </div>
        </div>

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
          <p class="hint">Start delay: StartTransaction accepted → StatusNotification(Charging). First MeterValues delay: Charging → first MeterValues.</p>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-cancel" @click="emit('close')">Cancel</button>
        <button v-if="mode === 'single'" class="btn btn-add" @click="handleAddSingle">
          Add ChargePoint
        </button>
        <button v-if="mode === 'bulk'" class="btn btn-add" @click="handleAddBulk">
          Create {{ bulkCount }} ChargePoints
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
  max-width: 600px;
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

.mode-tabs {
  display: flex;
  padding: 10px 20px;
  gap: 10px;
}

.mode-tabs button {
  flex: 1;
  padding: 10px;
  border: 1px solid #444;
  background: #2a2a2a;
  color: #888;
  border-radius: 6px;
  cursor: pointer;
}

.mode-tabs button.active {
  background: #2196F3;
  color: white;
  border-color: #2196F3;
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

.preview {
  background: #2a2a2a;
  padding: 10px;
  border-radius: 6px;
  color: #888;
  font-size: 12px;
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

.btn-add {
  background: #4CAF50;
  color: white;
}

.hint {
  color: #666;
  font-size: 11px;
  margin-top: 5px;
}
</style>
