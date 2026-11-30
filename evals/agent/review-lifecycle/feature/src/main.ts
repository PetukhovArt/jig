import { createApp } from 'vue'
import App from './App.vue'
import { installStreamSync } from './app/stream-sync'

installStreamSync()
createApp(App).mount('#app')
