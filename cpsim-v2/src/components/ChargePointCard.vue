<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import type { ChargePointState, ChargePointConfig, VehicleProfile } from '../types/chargepoint';
import type { ChargePointErrorCode, SuspendKind } from '../types/ocpp';
import { useChargePointStore } from '../stores/chargePointStore';
import ConnectorCard from './ConnectorCard.vue';
import EditChargePointModal from './EditChargePointModal.vue';

const props = defineProps<{
  state: ChargePointState;
}>();

const emit = defineEmits<{
  remove: [id: string];
}>();

const store = useChargePointStore();

const expanded = ref(true);
const rfidTags = ref<Record<number, string>>({});
const showEditModal = ref(false);

const statusColor = computed(() => {
  const colors: Record<string, string> = {
    Connected: '#4CAF50',
    Connecting: '#FF9800',
    Disconnected: '#f44336',
  };
  return colors[props.state.status] || '#9E9E9E';
});

const connectorList = computed(() => {
  return Array.from(props.state.connectors.values());
});

// Initialize RFID tags
watch(() => props.state.connectors, (connectors) => {
  for (const [id] of connectors) {
    if (!rfidTags.value[id]) {
      rfidTags.value[id] = 'RFID001';
    }
  }
}, { immediate: true });

async function handleConnect() {
  const cp = store.getChargePoint(props.state.id);
  if (!cp) return;

  if (props.state.status === 'Connected') {
    cp.disconnect();
  } else {
    await cp.connect();
  }
}

function handlePlugIn(connectorId: number, vehicle: VehicleProfile) {
  const cp = store.getChargePoint(props.state.id);
  cp?.plugIn(connectorId, vehicle);
}

// Pre-fills the Plug In form with the charge point's Default EV
const defaultVehicle = computed<VehicleProfile>(() => ({
  name: 'Default EV',
  batteryCapacityKwh: props.state.config.batteryCapacityKwh,
  initialSoC: props.state.config.initialSoC,
  targetSoC: props.state.config.targetSoC,
  maxPowerKw: props.state.config.maxEvPowerKw ?? 350,
}));

function handlePlugOut(connectorId: number) {
  const cp = store.getChargePoint(props.state.id);
  cp?.plugOut(connectorId);
}

async function handleRfidScan(connectorId: number, idTag: string) {
  const cp = store.getChargePoint(props.state.id);
  await cp?.rfidScan(connectorId, idTag);
}

async function handleStopTransaction(connectorId: number) {
  const cp = store.getChargePoint(props.state.id);
  await cp?.stopTransaction(connectorId);
}

async function handleTriggerFault(connectorId: number, errorCode: ChargePointErrorCode) {
  const cp = store.getChargePoint(props.state.id);
  await cp?.triggerFault(connectorId, errorCode);
}

function handleSuspend(connectorId: number, kind: SuspendKind) {
  const cp = store.getChargePoint(props.state.id);
  cp?.suspendCharging(connectorId, kind);
}

function handleWarn(connectorId: number, errorCode: ChargePointErrorCode) {
  const cp = store.getChargePoint(props.state.id);
  cp?.sendWarning(connectorId, errorCode);
}

function handleClearWarn(connectorId: number) {
  const cp = store.getChargePoint(props.state.id);
  cp?.clearWarning(connectorId);
}

function handleResume(connectorId: number) {
  const cp = store.getChargePoint(props.state.id);
  cp?.resumeCharging(connectorId);
}

function handleEditSave(config: Partial<ChargePointConfig>) {
  store.updateChargePointConfig(props.state.id, config);
  showEditModal.value = false;
}
</script>

<template>
  <div class="chargepoint-card">
    <div class="chargepoint-header" @click="expanded = !expanded">
      <div class="header-left">
        <span class="expand-icon">{{ expanded ? '▼' : '▶' }}</span>
        <span class="cp-id">{{ state.id }}</span>
        <span class="cp-status" :style="{ color: statusColor }">
          [{{ state.status }}]
        </span>
      </div>
      <div class="header-right">
        <span class="connector-count">{{ state.connectors.size }} connectors</span>
        <button
          class="btn btn-edit"
          @click.stop="showEditModal = true"
        >
          Edit
        </button>
        <button
          class="btn btn-connect"
          :class="{ connected: state.status === 'Connected' }"
          @click.stop="handleConnect"
        >
          {{ state.status === 'Connected' ? 'Disconnect' : 'Connect' }}
        </button>
        <button class="btn btn-remove" @click.stop="emit('remove', state.id)">
          x
        </button>
      </div>
    </div>

    <div v-if="expanded" class="chargepoint-body">
      <div class="config-info">
        <span>Endpoint: {{ state.config.endpointUrl }}</span>
        <span>Power: {{ state.config.chargingPowerKw }} kW</span>
        <span>Initial SoC: {{ state.config.initialSoC }}%</span>
      </div>

      <div class="connectors-grid">
        <ConnectorCard
          v-for="connector in connectorList"
          :key="connector.id"
          :connector="connector"
          :charge-point-id="state.id"
          :charging-power-kw="state.config.chargingPowerKw"
          :default-vehicle="defaultVehicle"
          v-model:rfid-tag="rfidTags[connector.id]"
          @plug-in="handlePlugIn"
          @plug-out="handlePlugOut"
          @rfid-scan="handleRfidScan"
          @stop-transaction="handleStopTransaction"
          @trigger-fault="handleTriggerFault"
          @suspend="handleSuspend"
          @resume="handleResume"
          @warn="handleWarn"
          @clear-warn="handleClearWarn"
        />
      </div>
    </div>

    <!-- Edit Modal -->
    <EditChargePointModal
      v-if="showEditModal"
      :state="state"
      @save="handleEditSave"
      @close="showEditModal = false"
    />
  </div>
</template>

<style scoped>
.chargepoint-card {
  background: #1e1e1e;
  border-radius: 10px;
  margin: 10px 0;
  overflow: hidden;
}

.chargepoint-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 15px;
  background: #252525;
  cursor: pointer;
  user-select: none;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.expand-icon {
  color: #888;
  font-size: 12px;
}

.cp-id {
  font-weight: bold;
  color: #fff;
  font-size: 16px;
}

.cp-status {
  font-size: 14px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.connector-count {
  color: #888;
  font-size: 13px;
}

.btn {
  padding: 6px 14px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  transition: all 0.2s;
}

.btn-connect {
  background: #2196F3;
  color: white;
}

.btn-connect.connected {
  background: #4CAF50;
}

.btn-edit {
  background: #FF9800;
  color: white;
}

.btn-remove {
  background: #f44336;
  color: white;
  padding: 6px 10px;
}

.chargepoint-body {
  padding: 15px;
}

.config-info {
  display: flex;
  gap: 20px;
  color: #888;
  font-size: 12px;
  margin-bottom: 15px;
  flex-wrap: wrap;
}

.connectors-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 10px;
}
</style>
