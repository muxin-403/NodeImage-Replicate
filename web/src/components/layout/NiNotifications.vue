<script setup lang="ts">
import type { Component } from 'vue'
import {
  CircleCheck,
  CircleX,
  Info,
  TriangleAlert,
  X,
} from 'lucide-vue-next'
import {
  dismissNotification,
  notificationItems,
  type NotificationItem,
  type NotificationType,
} from '@/lib/notify'

const iconByType: Record<NotificationType, Component> = {
  success: CircleCheck,
  info: Info,
  warning: TriangleAlert,
  error: CircleX,
}

function runAction(item: NotificationItem) {
  try {
    item.action?.onClick()
  } finally {
    dismissNotification(item.id)
  }
}
</script>

<template>
  <Teleport to="body">
    <TransitionGroup
      tag="ul"
      name="notification"
      class="notification-container"
      aria-label="站内通知"
      aria-live="polite"
      aria-relevant="additions"
    >
      <li
        v-for="item in notificationItems"
        :key="item.id"
        class="notification-item"
        :class="item.type"
        :role="item.type === 'error' ? 'alert' : 'status'"
        :aria-atomic="true"
        :style="{ '--notification-duration': `${item.duration}ms` }"
      >
        <div class="notification-content">
          <div class="notification-icon" aria-hidden="true">
            <component :is="iconByType[item.type]" />
          </div>
          <div class="notification-copy">
            <div class="notification-text">{{ item.message }}</div>
            <div v-if="item.description" class="notification-description">
              {{ item.description }}
            </div>
            <button
              v-if="item.action"
              type="button"
              class="notification-action"
              @click="runAction(item)"
            >
              {{ item.action.label }}
            </button>
          </div>
        </div>

        <button
          v-if="item.dismissible"
          type="button"
          class="notification-close"
          aria-label="关闭通知"
          @click="dismissNotification(item.id)"
        >
          <X />
        </button>

        <div
          v-if="item.duration > 0"
          class="notification-progress-bar"
          aria-hidden="true"
        />
      </li>
    </TransitionGroup>
  </Teleport>
</template>

<style scoped>
.notification-container {
  --content-color: #111827;
  --background-color: #f3f3f3;
  --font-size-content: 1em;
  --icon-size: 1.5em;
  position: fixed;
  top: max(2%, env(safe-area-inset-top));
  right: max(2%, env(safe-area-inset-right));
  z-index: 10000;
  display: flex;
  flex-direction: column;
  gap: 0.5em;
  width: min(420px, calc(100vw - 24px));
  max-width: 90%;
  margin: 0;
  padding: 0;
  color: var(--content-color);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  list-style-type: none;
  pointer-events: none;
}

.notification-item {
  --grid-color: rgb(225 225 225 / 70%);
  position: relative;
  display: flex;
  gap: 1em;
  align-items: center;
  justify-content: space-between;
  overflow: hidden;
  padding: 10px 15px;
  border-radius: 6px;
  background-color: var(--background-color);
  background-image:
    linear-gradient(
      0deg,
      transparent 23%,
      var(--grid-color) 24%,
      var(--grid-color) 25%,
      transparent 26%,
      transparent 73%,
      var(--grid-color) 74%,
      var(--grid-color) 75%,
      transparent 76%,
      transparent
    ),
    linear-gradient(
      90deg,
      transparent 23%,
      var(--grid-color) 24%,
      var(--grid-color) 25%,
      transparent 26%,
      transparent 73%,
      var(--grid-color) 74%,
      var(--grid-color) 75%,
      transparent 76%,
      transparent
    );
  background-size: 55px 55px;
  box-shadow: rgb(111 111 111 / 20%) 0 8px 24px;
  color: var(--content-color);
  pointer-events: auto;
  transition: background-color 0.25s ease, transform 0.25s ease;
}

.notification-item:hover {
  transform: scale(1.01);
}

.notification-item:active {
  transform: scale(1.03);
}

.notification-item.success {
  --background-color: #7dffbc;
  --content-color: #047857;
  --grid-color: rgb(16 185 129 / 25%);
}

.notification-item.success:hover {
  background-color: #5bffaa;
}

.notification-item.info {
  --background-color: #7eb8ff;
  --content-color: #1e3a8a;
  --grid-color: rgb(59 131 246 / 25%);
}

.notification-item.info:hover {
  background-color: #5ba5ff;
}

.notification-item.warning {
  --background-color: #ffe57e;
  --content-color: #78350f;
  --grid-color: rgb(245 159 11 / 25%);
}

.notification-item.warning:hover {
  background-color: #ffde59;
}

.notification-item.error {
  --background-color: #ff7e7e;
  --content-color: #7f1d1d;
  --grid-color: rgb(239 68 68 / 25%);
}

.notification-item.error:hover {
  background-color: #ff5f5f;
}

.notification-content {
  display: flex;
  flex: 1;
  gap: 0.5em;
  align-items: flex-start;
  justify-content: flex-start;
  min-width: 0;
}

.notification-icon {
  display: flex;
  flex: none;
  align-items: center;
  padding-top: 0.08em;
}

.notification-icon svg {
  width: var(--icon-size);
  height: var(--icon-size);
  color: var(--content-color);
  stroke-width: 2.2;
}

.notification-copy {
  min-width: 0;
}

.notification-text {
  overflow-wrap: anywhere;
  font-size: var(--font-size-content);
  line-height: 1.45;
  user-select: none;
}

.notification-description {
  margin-top: 0.2em;
  font-size: 0.82em;
  line-height: 1.45;
  opacity: 0.82;
}

.notification-action {
  margin-top: 0.45em;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.85em;
  font-weight: 700;
  text-decoration: underline;
  cursor: pointer;
}

.notification-close {
  display: grid;
  flex: none;
  place-items: center;
  padding: 2px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: background-color 0.25s ease, transform 0.25s ease;
}

.notification-close svg {
  width: 1.25em;
  height: 1.25em;
  color: var(--content-color);
  transition: transform 0.25s ease;
}

.notification-close:hover {
  background-color: rgb(204 204 204 / 45%);
}

.notification-close:active svg {
  transform: scale(1.1);
}

.notification-close:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}

.notification-progress-bar {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 2px;
  background: var(--content-color);
  transform-origin: left center;
  animation: notification-progress var(--notification-duration, 3200ms) linear forwards;
}

.notification-enter-active,
.notification-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}

.notification-enter-from,
.notification-leave-to {
  opacity: 0;
  transform: translateX(24px);
}

.notification-leave-active {
  position: absolute;
  width: 100%;
}

.notification-move {
  transition: transform 0.25s ease;
}

@keyframes notification-progress {
  from {
    transform: scaleX(1);
  }

  to {
    transform: scaleX(0);
  }
}

@media (width <= 640px) {
  .notification-container {
    top: max(12px, env(safe-area-inset-top));
    right: 12px;
    width: calc(100vw - 24px);
    max-width: none;
  }

  .notification-item {
    padding: 10px 12px;
    font-size: 0.92rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .notification-item,
  .notification-close,
  .notification-close svg,
  .notification-enter-active,
  .notification-leave-active,
  .notification-move {
    transition: none;
  }

  .notification-progress-bar {
    animation: none;
  }
}
</style>
