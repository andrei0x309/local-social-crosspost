<script setup lang="ts">
defineProps<{ label: string }>()
defineEmits<{ keydown: [event: KeyboardEvent] }>()
</script>

<template>
  <button
    type="button"
    class="connection-drag-handle"
    :aria-label="`Reorder ${label}; use arrow keys or drag`"
    :title="`Drag to reorder ${label}`"
    @keydown="$emit('keydown', $event)"
  >
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="9" cy="5" r="1.5" /><circle cx="15" cy="5" r="1.5" />
      <circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" />
      <circle cx="9" cy="19" r="1.5" /><circle cx="15" cy="19" r="1.5" />
    </svg>
  </button>
</template>

<style scoped>
.connection-drag-handle {
  position: absolute;
  top: 1rem;
  right: 1rem;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 0.375rem;
  background: transparent;
  color: #94a3b8;
  cursor: grab;
  touch-action: none;
}
.connection-drag-handle:hover { background: rgb(148 163 184 / 20%); }
.connection-drag-handle:active { cursor: grabbing; }
.connection-drag-handle:focus-visible { outline: 2px solid #818cf8; }
</style>
