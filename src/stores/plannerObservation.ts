import { defineStore } from 'pinia'
import { ref } from 'vue'

export const usePlannerObservationStore = defineStore('planner-observation', () => {
  const goal = ref('')
  const command = ref('')
  const output = ref('')

  function setObservation(nextGoal: string, nextCommand: string, nextOutput: string) {
    goal.value = nextGoal
    command.value = nextCommand
    output.value = nextOutput
  }

  function clearObservation() {
    command.value = ''
    output.value = ''
  }

  function clear() {
    goal.value = ''
    command.value = ''
    output.value = ''
  }

  return { goal, command, output, setObservation, clearObservation, clear }
})
