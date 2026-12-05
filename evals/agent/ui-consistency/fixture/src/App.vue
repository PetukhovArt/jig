<script setup lang="ts">
import './shared/ui/tokens.css'
import AlarmsPanel from './features/alarms/AlarmsPanel.vue'
import CameraList from './features/camera-list/CameraList.vue'
import OperatorsPanel from './features/operators/OperatorsPanel.vue'
</script>

<template>
  <main class="console">
    <CameraList />
    <OperatorsPanel />
    <AlarmsPanel />
  </main>
</template>

<style scoped>
.console {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-4);
  color: var(--color-text);
  font-family: system-ui, sans-serif;
}
</style>
