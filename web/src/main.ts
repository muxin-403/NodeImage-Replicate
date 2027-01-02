import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import './assets/index.css'
import '../../public/assets/css/main.css'
import '../../public/assets/css/notification.css'
import '../../public/assets/css/custom.css'

createApp(App)
  .use(createPinia())
  .use(router)
  .mount('#app')
