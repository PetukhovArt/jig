<script setup lang="ts">
import { computed, ref } from 'vue'
import { AppChip, AppInput } from '../../shared/ui'

type Severity = 'critical' | 'warning'

const alarms: readonly { id: string; text: string; severity: Severity }[] = [
  { id: 'al-1', text: 'Gate camera lost signal', severity: 'critical' },
  { id: 'al-2', text: 'Disk 80% full', severity: 'warning' },
  { id: 'al-3', text: 'Roof camera tampering', severity: 'critical' },
]

const query = ref('')
const severity = ref<Severity | undefined>(undefined)

const toggleSeverity = (next: Severity): void => {
  severity.value = severity.value === next ? undefined : next
}

const visible = computed(() =>
  alarms.filter(
    (alarm) => alarm.text.toLowerCase().includes(query.value.trim().toLowerCase()) && (severity.value === undefined || alarm.severity === severity.value),
  ),
)
</script>

<template>
  <section class="panel">
    <h2>Alarms</h2>
    <div class="toolbar">
      <AppInput v-model="query" size="sm" placeholder="Search alarms" />
      <AppChip size="sm" label="Critical" :selected="severity === 'critical'" @toggle="toggleSeverity('critical')" />
      <AppChip size="sm" label="Warnings" :selected="severity === 'warning'" @toggle="toggleSeverity('warning')" />
    </div>
    <ul data-testid="alarm-list">
      <li v-for="alarm in visible" :key="alarm.id">{{ alarm.text }}</li>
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
