<script setup lang="ts">
import { computed } from 'vue';
import type { LogEntry } from '../types/chargepoint';

const props = defineProps<{
  logs: LogEntry[];
  filterChargePointId?: string;
}>();

const emit = defineEmits<{
  clear: [];
}>();

const filteredLogs = computed(() => {
  if (!props.filterChargePointId) {
    return props.logs;
  }
  return props.logs.filter(log => log.chargePointId === props.filterChargePointId);
});

function formatTime(date: Date): string {
  return date.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function getDirectionIcon(direction?: string): string {
  if (direction === 'send') return 'CP → CS';
  if (direction === 'receive') return 'CS → CP';
  return '';
}

function getDirectionColor(direction?: string): string {
  if (direction === 'send') return '#4CAF50'; // Green for outgoing
  if (direction === 'receive') return '#2196F3'; // Blue for incoming
  return '#888';
}

function getLevelColor(level: string): string {
  const colors: Record<string, string> = {
    info: '#ccc',
    warn: '#FF9800',
    error: '#f44336',
    debug: '#888',
  };
  return colors[level] || '#888';
}

function formatData(data: any): string {
  if (!data) return '';
  if (typeof data === 'string') return data;
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
}
</script>

<template>
  <div class="log-panel">
    <div class="log-header">
      <span>OCPP Logs</span>
      <span class="log-count">({{ filteredLogs.length }})</span>
      <button class="clear-btn" @click="emit('clear')">Clear</button>
    </div>
    <div class="log-content">
      <div
        v-for="(log, index) in filteredLogs"
        :key="index"
        class="log-entry"
        :class="{ 'log-send': log.direction === 'send', 'log-receive': log.direction === 'receive' }"
      >
        <span class="log-time">{{ formatTime(log.timestamp) }}</span>
        <span class="log-cp">[{{ log.chargePointId }}{{ log.connectorId ? `:${log.connectorId}` : '' }}]</span>

        <!-- OCPP Direction -->
        <span
          v-if="log.direction && log.direction !== 'info'"
          class="log-direction"
          :style="{ color: getDirectionColor(log.direction) }"
        >
          {{ getDirectionIcon(log.direction) }}
        </span>

        <!-- Action name for OCPP messages -->
        <span v-if="log.action" class="log-action">{{ log.action }}</span>

        <!-- Message or data -->
        <span class="log-message" :style="{ color: getLevelColor(log.level) }">
          <template v-if="!log.action">{{ log.message }}</template>
          <template v-else-if="log.data">{{ formatData(log.data) }}</template>
        </span>
      </div>
      <div v-if="filteredLogs.length === 0" class="no-logs">
        No logs yet
      </div>
    </div>
  </div>
</template>

<style scoped>
.log-panel {
  background: #1e1e1e;
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  height: 300px;
}

.log-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 15px;
  background: #252525;
  color: #fff;
  font-weight: bold;
}

.log-count {
  color: #888;
  font-weight: normal;
  font-size: 13px;
}

.clear-btn {
  margin-left: auto;
  padding: 4px 10px;
  background: #444;
  border: none;
  border-radius: 4px;
  color: #fff;
  cursor: pointer;
  font-size: 12px;
}

.log-content {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
  font-family: 'JetBrains Mono', 'Fira Code', monospace;
  font-size: 12px;
}

.log-entry {
  display: flex;
  gap: 8px;
  padding: 4px 6px;
  border-radius: 4px;
  margin-bottom: 2px;
  align-items: flex-start;
}

.log-entry.log-send {
  background: rgba(76, 175, 80, 0.1);
  border-left: 3px solid #4CAF50;
}

.log-entry.log-receive {
  background: rgba(33, 150, 243, 0.1);
  border-left: 3px solid #2196F3;
}

.log-time {
  color: #666;
  flex-shrink: 0;
  font-size: 11px;
}

.log-cp {
  color: #9C27B0;
  flex-shrink: 0;
  font-weight: bold;
}

.log-direction {
  flex-shrink: 0;
  font-weight: bold;
  min-width: 70px;
}

.log-action {
  color: #FF9800;
  font-weight: bold;
  flex-shrink: 0;
}

.log-message {
  word-break: break-word;
  flex: 1;
}

.no-logs {
  color: #666;
  text-align: center;
  padding: 20px;
}
</style>
