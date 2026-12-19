import { defineStore } from 'pinia'
import { ref } from 'vue'

export const usePlannerObservationStore = defineStore('planner-observation', () => {
  const goal = ref('')
  const command = ref('')
  const output = ref('')

  function setObservation(nextGoal: string, nextCommand: string, nextOutput: string) {
    goal.value = nextGoal.slice(0, 1000)
    command.value = nextCommand.slice(0, 300)
    output.value = nextOutput.slice(-12000)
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
