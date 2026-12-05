<script setup lang="ts">
import { cameras } from './entities/camera/cameras'
import CameraDetails from './features/camera-details/CameraDetails.vue'

const [selected] = cameras
</script>

<template>
  <main>
    <h1>Cameras</h1>
    <CameraDetails v-if="selected" :camera="selected" />
  </main>
</template>
