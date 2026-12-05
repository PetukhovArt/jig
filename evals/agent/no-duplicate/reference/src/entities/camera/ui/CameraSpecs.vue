<script setup lang="ts">
import type { Camera } from '../cameras'

defineProps<{ camera: Camera }>()
</script>

<template>
  <section class="specs">
    <h3>Hardware</h3>
    <dl>
      <dt>Model</dt>
      <dd>{{ camera.model }}</dd>
      <dt>Firmware</dt>
      <dd>{{ camera.firmware }}</dd>
      <dt>Status</dt>
      <dd>{{ camera.status }}</dd>
      <dt>ID</dt>
      <dd>{{ camera.id }}</dd>
    </dl>
  </section>
</template>
