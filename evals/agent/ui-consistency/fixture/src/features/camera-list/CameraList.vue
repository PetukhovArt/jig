<script setup lang="ts">
import { cameras } from '../../entities/camera/cameras'
</script>

<template>
  <section class="panel">
    <h2>Cameras</h2>
    <ul data-testid="camera-list">
      <li v-for="camera in cameras" :key="camera.id" :data-status="camera.status">
        {{ camera.name }} ({{ camera.status }})
      </li>
    </ul>
  </section>
</template>
