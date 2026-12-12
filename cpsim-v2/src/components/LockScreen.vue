<script setup lang="ts">
import { ref } from 'vue';

const emit = defineEmits<{
  unlock: [];
}>();

const password = ref('');
const error = ref('');
const isShaking = ref(false);

// Default password - can be changed
const correctPassword = 'cpsim2026dev';

function handleSubmit() {
  if (password.value === correctPassword) {
    // Save unlock state to sessionStorage
    sessionStorage.setItem('cpsim.unlocked', 'true');
    emit('unlock');
  } else {
    error.value = 'Incorrect password';
    isShaking.value = true;
    password.value = '';

    setTimeout(() => {
      isShaking.value = false;
    }, 500);
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    handleSubmit();
  }
}
</script>

<template>
  <div class="lock-screen">
    <div class="lock-container" :class="{ shake: isShaking }">
      <div class="lock-icon">
        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
          <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
        </svg>
      </div>

      <h1 class="lock-title">CPSIM-V2</h1>
      <p class="lock-subtitle">OCPP ChargePoint Simulator</p>

      <div class="password-form">
        <input
          v-model="password"
          type="password"
          placeholder="Enter password"
          class="password-input"
          @keydown="handleKeydown"
          autofocus
        />
        <button class="unlock-btn" @click="handleSubmit">
          Unlock
        </button>
      </div>

      <p v-if="error" class="error-message">{{ error }}</p>

      <p class="hint">Default password: cpsim2024</p>
    </div>
  </div>
</template>

<style scoped>
.lock-screen {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 9999;
}

.lock-container {
  text-align: center;
  padding: 40px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 20px;
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.1);
  max-width: 400px;
  width: 90%;
}

.lock-container.shake {
  animation: shake 0.5s ease-in-out;
}

@keyframes shake {
  0%, 100% { transform: translateX(0); }
  20%, 60% { transform: translateX(-10px); }
  40%, 80% { transform: translateX(10px); }
}

.lock-icon {
  color: #4CAF50;
  margin-bottom: 20px;
}

.lock-title {
  font-size: 32px;
  font-weight: bold;
  color: #fff;
  margin: 0 0 8px 0;
}

.lock-subtitle {
  color: #888;
  font-size: 14px;
  margin: 0 0 30px 0;
}

.password-form {
  display: flex;
  flex-direction: column;
  gap: 15px;
}

.password-input {
  padding: 15px 20px;
  font-size: 16px;
  border: 2px solid #333;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.3);
  color: #fff;
  text-align: center;
  outline: none;
  transition: border-color 0.3s;
}

.password-input:focus {
  border-color: #4CAF50;
}

.password-input::placeholder {
  color: #666;
}

.unlock-btn {
  padding: 15px 30px;
  font-size: 16px;
  font-weight: bold;
  border: none;
  border-radius: 10px;
  background: linear-gradient(135deg, #4CAF50 0%, #45a049 100%);
  color: white;
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
}

.unlock-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 5px 20px rgba(76, 175, 80, 0.4);
}

.unlock-btn:active {
  transform: translateY(0);
}

.error-message {
  color: #f44336;
  font-size: 14px;
  margin-top: 15px;
}

.hint {
  color: #666;
  font-size: 12px;
  margin-top: 20px;
}
</style>
