import { executeStream, status, version } from './pm3'
import { redactSensitiveOutput } from './commandCenter/redaction'
import { createResearchDeviceAdapter } from './researchDeviceAdapterCore'

export * from './researchDeviceAdapterCore'

/** Uses the currently connected Proxmark session over USB, BLE, SPP or TCP. */
export const researchDeviceAdapter = createResearchDeviceAdapter(
  { status, version, executeStream },
  redactSensitiveOutput,
)
