<script setup lang="ts">
import { ref, watch } from 'vue';
import type { ChargePointConfig, ChargePointState } from '../types/chargepoint';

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

// Watch for state changes
watch(() => props.state, (newState) => {
  endpointUrl.value = newState.config.endpointUrl;
  vendor.value = newState.config.vendor;
  model.value = newState.config.model;
  chargingPowerKw.value = newState.config.chargingPowerKw;
  initialSoC.value = newState.config.initialSoC;
  targetSoC.value = newState.config.targetSoC;
  batteryCapacityKwh.value = newState.config.batteryCapacityKwh;
}, { immediate: true });

function handleSave() {
  const config: Partial<ChargePointConfig> = {
    endpointUrl: endpointUrl.value,
    vendor: vendor.value,
    model: model.value,
    chargingPowerKw: chargingPowerKw.value,
    initialSoC: initialSoC.value,
    targetSoC: targetSoC.value,
    batteryCapacityKwh: batteryCapacityKwh.value,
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
              <label>Power (kW)</label>
              <input v-model.number="chargingPowerKw" type="number" min="1" max="350" />
            </div>
            <div class="form-group">
              <label>Battery (kWh)</label>
              <input v-model.number="batteryCapacityKwh" type="number" min="1" />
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
          <p class="hint">Note: Connectors count cannot be changed after creation</p>
          <p class="hint">EV will disconnect automatically when Target SoC is reached</p>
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
        <button class="btn btn-save" @click="handleSave">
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
</style>
