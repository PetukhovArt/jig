<script setup lang="ts">
import { cameras } from '../../entities/camera/cameras'
import { createCameraQuery, type StatusFilter } from './camera-query'

const PAGE_SIZE = 5
const query = createCameraQuery(cameras, PAGE_SIZE)
const view = query.view

const onStatus = (event: Event) => query.setStatus((event.target as HTMLSelectElement).value as StatusFilter)
const onSearch = (event: Event) => query.setSearch((event.target as HTMLInputElement).value)
</script>

<template>
  <section>
    <div>
      <select data-testid="status-filter" @change="onStatus">
        <option value="all">All</option>
        <option value="online">Online</option>
        <option value="offline">Offline</option>
      </select>
      <input data-testid="search" placeholder="Search" @input="onSearch" />
    </div>
    <p data-testid="range-label">{{ view.label }}</p>
    <ul data-testid="camera-list">
      <li v-for="camera in view.items" :key="camera.id">{{ camera.name }}</li>
    </ul>
    <nav>
      <button data-testid="prev-page" :disabled="view.page === 1" @click="query.prev()">Prev</button>
      <span data-testid="page-label">{{ view.page }} / {{ view.pageCount }}</span>
      <button data-testid="next-page" :disabled="view.page === view.pageCount" @click="query.next()">Next</button>
    </nav>
  </section>
</template>
