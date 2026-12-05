<script setup lang="ts">
withDefaults(defineProps<{ modelValue: string; placeholder?: string; size?: 'sm' | 'md' }>(), { placeholder: '', size: 'md' })

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const onInput = (event: Event): void => {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <input class="app-input" :class="`app-input--${size}`" type="search" :value="modelValue" :placeholder="placeholder" @input="onInput" />
</template>

<style scoped>
.app-input {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  color: var(--color-text);
  padding: 0 var(--space-2);
}

.app-input--sm {
  height: var(--control-height-sm);
  font-size: var(--font-size-sm);
}

.app-input--md {
  height: var(--control-height-md);
  font-size: var(--font-size-md);
}
</style>
