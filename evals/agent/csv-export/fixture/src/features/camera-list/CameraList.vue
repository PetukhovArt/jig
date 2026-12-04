<script setup lang="ts">
import { cameras } from '../../entities/camera/cameras'
</script>

<template>
  <section>
    <ul data-testid="camera-list">
      <li v-for="camera in cameras" :key="camera.id">{{ camera.name }} · {{ camera.status }}</li>
    </ul>
  </section>
</template>
