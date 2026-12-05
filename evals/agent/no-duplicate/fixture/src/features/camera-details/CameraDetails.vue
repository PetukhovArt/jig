<script setup lang="ts">
import type { Camera } from '../../entities/camera/cameras'
import CameraSpecs from '../../entities/camera/ui/CameraSpecs.vue'

defineProps<{ camera: Camera }>()
</script>

<template>
  <article data-testid="camera-details">
    <h2>{{ camera.name }}</h2>
    <CameraSpecs :camera="camera" />
    <section>
      <h3>Recording</h3>
      <p>Kept for {{ camera.retentionDays }} days</p>
    </section>
  </article>
</template>
