<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useChargePointStore } from './stores/chargePointStore';
import ChargePointCard from './components/ChargePointCard.vue';
import AddChargePointModal from './components/AddChargePointModal.vue';
import LogPanel from './components/LogPanel.vue';
import LockScreen from './components/LockScreen.vue';
import type { ChargePointConfig } from './types/chargepoint';

const store = useChargePointStore();

// Check if already unlocked in this session
const isUnlocked = ref(sessionStorage.getItem('cpsim.unlocked') === 'true');

const showAddModal = ref(false);
const showLogs = ref(true);

function handleUnlock() {
  isUnlocked.value = true;
}

const chargePointList = computed(() => store.chargePointList);

const chargePointStates = computed(() => {
  return store.chargePointStates;
});

function handleAddChargePoint(config: ChargePointConfig) {
  try {
    store.addChargePoint(config);
    showAddModal.value = false;
  } catch (error) {
    alert(`Error: ${error}`);
  }
}

function handleAddBulk(
  prefix: string,
  count: number,
  startIndex: number,
  config: Partial<ChargePointConfig>
) {
  store.createBulkChargePoints(prefix, count, startIndex, config);
  showAddModal.value = false;
}

function handleRemoveChargePoint(id: string) {
  if (confirm(`Remove ChargePoint ${id}?`)) {
    store.removeChargePoint(id);
  }
}

async function handleConnectAll() {
  await store.connectAll();
}

function handleDisconnectAll() {
  store.disconnectAll();
}

function handleSave() {
  store.saveToLocalStorage();
  alert('Saved!');
}

function handleExport() {
  const configs = store.chargePointList.map(cp => cp.getConfig());
  const data = JSON.stringify(configs, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cpsim-config-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function handleImport() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const configs = JSON.parse(event.target?.result as string);
        let imported = 0;
        for (const config of configs) {
          if (!store.chargePoints.has(config.id)) {
            store.addChargePoint(config);
            imported++;
          }
        }
        alert(`Imported ${imported} ChargePoints`);
      } catch (err) {
        alert('Invalid config file');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

function handleClearLogs() {
  store.clearLogs();
}

onMounted(() => {
  store.loadFromLocalStorage();
});
</script>

<template>
  <!-- Lock Screen -->
  <LockScreen v-if="!isUnlocked" @unlock="handleUnlock" />

  <!-- Main App -->
  <div v-else class="app">
    <header class="app-header">
      <h1>⚡ OCPP ChargePoint Simulator</h1>
      <div class="header-stats">
        <span>{{ store.chargePointCount }} ChargePoints</span>
      </div>
      <div class="header-actions">
        <button class="btn btn-add" @click="showAddModal = true">
          + Add ChargePoint
        </button>
        <button class="btn btn-connect-all" @click="handleConnectAll">
          Connect All
        </button>
        <button class="btn btn-disconnect-all" @click="handleDisconnectAll">
          Disconnect All
        </button>
        <button class="btn btn-save" @click="handleSave">
          Save
        </button>
        <button class="btn btn-export" @click="handleExport">
          Export
        </button>
        <button class="btn btn-import" @click="handleImport">
          Import
        </button>
        <button class="btn btn-logs" @click="showLogs = !showLogs">
          {{ showLogs ? 'Hide Logs' : 'Show Logs' }}
        </button>
      </div>
    </header>

    <main class="app-main">
      <div class="chargepoints-container">
        <div v-if="chargePointList.length === 0" class="empty-state">
          <p>No ChargePoints configured</p>
          <button class="btn btn-add-large" @click="showAddModal = true">
            + Add Your First ChargePoint
          </button>
        </div>

        <ChargePointCard
          v-for="cp in chargePointList"
          :key="cp.id"
          :state="chargePointStates.get(cp.id)!"
          @remove="handleRemoveChargePoint"
        />
      </div>

      <LogPanel
        v-if="showLogs"
        :logs="store.logs"
        @clear="handleClearLogs"
      />
    </main>

    <AddChargePointModal
      v-if="showAddModal"
      :default-config="store.defaultConfig"
      @add="handleAddChargePoint"
      @add-bulk="handleAddBulk"
      @close="showAddModal = false"
    />
  </div>
</template>

<style>
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
  background: #121212;
  color: #fff;
  min-height: 100vh;
}

.app {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.app-header {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 15px 20px;
  background: #1e1e1e;
  border-bottom: 1px solid #333;
  flex-wrap: wrap;
}

.app-header h1 {
  font-size: 20px;
  font-weight: 600;
}

.header-stats {
  color: #888;
  font-size: 14px;
}

.header-actions {
  display: flex;
  gap: 10px;
  margin-left: auto;
  flex-wrap: wrap;
}

.btn {
  padding: 8px 16px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.2s;
}

.btn:hover {
  opacity: 0.9;
}

.btn-add {
  background: #4CAF50;
  color: white;
}

.btn-connect-all {
  background: #2196F3;
  color: white;
}

.btn-disconnect-all {
  background: #f44336;
  color: white;
}

.btn-save {
  background: #FF9800;
  color: white;
}

.btn-logs {
  background: #9C27B0;
  color: white;
}

.btn-export {
  background: #00BCD4;
  color: white;
}

.btn-import {
  background: #795548;
  color: white;
}

.app-main {
  flex: 1;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.chargepoints-container {
  flex: 1;
}

.empty-state {
  text-align: center;
  padding: 60px 20px;
  color: #888;
}

.empty-state p {
  margin-bottom: 20px;
  font-size: 18px;
}

.btn-add-large {
  background: #4CAF50;
  color: white;
  padding: 15px 30px;
  font-size: 16px;
  border: none;
  border-radius: 8px;
  cursor: pointer;
}
</style>
