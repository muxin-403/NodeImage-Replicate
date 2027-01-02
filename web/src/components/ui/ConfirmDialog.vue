<script setup lang="ts">
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
</script>

<template>
  <Dialog
    :open="ui.confirmState.open"
    :title="ui.confirmState.title"
    :description="ui.confirmState.description"
    class="max-w-md"
    @update:open="!$event && ui.resolveConfirm(false)"
  >
    <div class="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
      <Button variant="outline" @click="ui.resolveConfirm(false)">
        {{ ui.confirmState.cancelText }}
      </Button>
      <Button
        :variant="ui.confirmState.destructive ? 'destructive' : 'default'"
        @click="ui.resolveConfirm(true)"
      >
        {{ ui.confirmState.confirmText }}
      </Button>
    </div>
  </Dialog>
</template>
