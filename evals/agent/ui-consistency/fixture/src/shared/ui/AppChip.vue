<script setup lang="ts">
withDefaults(defineProps<{ label: string; selected?: boolean; size?: 'sm' | 'md' }>(), { selected: false, size: 'md' })

const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    class="app-chip"
    :class="[`app-chip--${size}`, { 'app-chip--selected': selected }]"
    type="button"
    :aria-pressed="selected"
    @click="emit('toggle')"
  >
    {{ label }}
  </button>
</template>

<style scoped>
.app-chip {
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface);
  color: var(--color-text);
  cursor: pointer;
}

.app-chip--sm {
  height: var(--control-height-sm);
  padding: 0 var(--space-2);
  font-size: var(--font-size-sm);
}

.app-chip--md {
  height: var(--control-height-md);
  padding: 0 var(--space-3);
  font-size: var(--font-size-md);
}

.app-chip--selected {
  border-color: var(--color-accent);
  background: var(--color-accent-soft);
  color: var(--color-accent);
}
</style>
