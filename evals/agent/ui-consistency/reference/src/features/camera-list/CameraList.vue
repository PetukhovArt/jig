<script setup lang="ts">
import { computed, ref } from 'vue'
import { cameras, type CameraStatus } from '../../entities/camera/cameras'
import { AppChip, AppInput } from '../../shared/ui'

const query = ref('')
const status = ref<CameraStatus | undefined>(undefined)

const toggleStatus = (next: CameraStatus): void => {
  status.value = status.value === next ? undefined : next
}

const visible = computed(() =>
  cameras.filter(
    (camera) => camera.name.toLowerCase().includes(query.value.trim().toLowerCase()) && (status.value === undefined || camera.status === status.value),
  ),
)
</script>

<template>
  <section class="panel">
    <h2>Cameras</h2>
    <div class="toolbar">
      <AppInput v-model="query" size="sm" placeholder="Search cameras" />
      <AppChip size="sm" label="Online" :selected="status === 'online'" @toggle="toggleStatus('online')" />
      <AppChip size="sm" label="Offline" :selected="status === 'offline'" @toggle="toggleStatus('offline')" />
    </div>
    <ul data-testid="camera-list">
      <li v-for="camera in visible" :key="camera.id" :data-status="camera.status">
        {{ camera.name }} ({{ camera.status }})
      </li>
    </ul>
  </section>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
</style>
