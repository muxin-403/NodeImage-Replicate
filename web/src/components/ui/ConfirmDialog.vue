<script setup lang="ts">
import { DialogDescription, DialogTitle } from 'reka-ui'
import Dialog from '@/components/ui/Dialog.vue'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
</script>

<template>
  <Dialog
    :open="ui.confirmState.open"
    unstyled
    class="confirm-dialog"
    @update:open="!$event && ui.resolveConfirm(false)"
  >
    <div class="confirm-content">
      <div class="confirm-heading">
        <DialogTitle as="h3">{{ ui.confirmState.title }}</DialogTitle>
        <DialogDescription as="p">{{ ui.confirmState.description }}</DialogDescription>
      </div>
      <div class="confirm-actions">
        <button class="confirm-btn cancel" type="button" @click="ui.resolveConfirm(false)">
          {{ ui.confirmState.cancelText }}
        </button>
        <button
          class="confirm-btn primary"
          :class="{ danger: ui.confirmState.destructive }"
          type="button"
          @click="ui.resolveConfirm(true)"
        >
          {{ ui.confirmState.confirmText }}
        </button>
      </div>
    </div>
  </Dialog>
</template>

<style scoped>
:global(.confirm-dialog) {
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: 1001;
  width: min(420px, calc(100% - 32px));
  color: var(--color-text-primary);
  background: var(--color-card-bg);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  box-shadow: 0 24px 70px rgb(0 0 0 / 30%);
  transform: translate(-50%, -50%);
}

.confirm-content {
  padding: 26px;
}

.confirm-heading h3 {
  margin: 0 0 8px;
  color: var(--color-text-primary);
  font-size: 1.25rem;
  font-weight: 600;
}

.confirm-heading p {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 0.92rem;
  line-height: 1.7;
}

.confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 24px;
}

.confirm-btn {
  min-width: 78px;
  padding: 9px 16px;
  color: #fff;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  background: linear-gradient(45deg, #3498db, #2980b9);
  border: 0;
  border-radius: 8px;
  cursor: pointer;
}

.confirm-btn.cancel {
  color: var(--color-text-secondary);
  background: transparent;
  border: 1px solid var(--color-border);
}

.confirm-btn.danger {
  background: linear-gradient(45deg, #e74c3c, #c0392b);
}

.confirm-btn:hover {
  transform: translateY(-1px);
}

@media (max-width: 480px) {
  .confirm-actions {
    flex-direction: column-reverse;
  }

  .confirm-btn {
    width: 100%;
  }
}
</style>
