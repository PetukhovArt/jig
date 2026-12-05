<script setup lang="ts">
import { computed, ref } from 'vue'
import { operators, type OperatorRole } from '../../entities/operator/operators'
import { AppChip, AppInput } from '../../shared/ui'

const query = ref('')
const role = ref<OperatorRole | undefined>(undefined)

const toggleRole = (next: OperatorRole): void => {
  role.value = role.value === next ? undefined : next
}

const visible = computed(() =>
  operators.filter(
    (operator) =>
      operator.name.toLowerCase().includes(query.value.trim().toLowerCase()) && (role.value === undefined || operator.role === role.value),
  ),
)
</script>

<template>
  <section class="panel">
    <h2>Operators</h2>
    <div class="toolbar">
      <AppInput v-model="query" size="sm" placeholder="Search operators" />
      <AppChip size="sm" label="Admins" :selected="role === 'admin'" @toggle="toggleRole('admin')" />
      <AppChip size="sm" label="Viewers" :selected="role === 'viewer'" @toggle="toggleRole('viewer')" />
    </div>
    <ul data-testid="operator-list">
      <li v-for="operator in visible" :key="operator.id">{{ operator.name }}</li>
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
