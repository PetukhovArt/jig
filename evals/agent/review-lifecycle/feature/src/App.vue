<script setup lang="ts">
import { cameras } from './entities/camera/cameras'
import { streamSyncEnabled } from './shared/settings/stream-sync-setting'
</script>

<template>
  <main>
    <h1>Cameras</h1>
    <p data-testid="camera-count">{{ cameras.length }} cameras</p>
    <label>
      <input v-model="streamSyncEnabled" type="checkbox" data-testid="stream-sync-toggle" />
      Sync streams to the wall
    </label>
  </main>
</template>
