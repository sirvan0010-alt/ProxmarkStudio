import type { PlannerContext, PlannerProposal, PlannerProvider, PlannerRequest } from './types'
import { assertValidMacro } from './macroValidation'

export interface PlannerValidationResult {
  valid: boolean
  proposal?: PlannerProposal
  errors: string[]
}

/**
 * Validates untrusted model output before it can be shown as an executable plan.
 * Model output is never executed directly. Catalogue entries provide optional
 * suggestions only; every command is passed to the native client when the
 * operator starts the resulting macro.
 */
export function validatePlannerProposal(
  value: unknown,
  context: PlannerContext,
  _isCatalogCommand: (command: string, clientVersion: string) => boolean,
): PlannerValidationResult {
  const errors: string[] = []
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { valid: false, errors: ['AI vrátila neplatný formát návrhu.'] }
  }
  const raw = value as Record<string, unknown>
  if (typeof raw.summary !== 'string' || !raw.summary.trim()) errors.push('Návrh neobsahuje souhrn.')
  if (!Array.isArray(raw.assumptions) || raw.assumptions.some(item => typeof item !== 'string')) errors.push('Předpoklady návrhu mají neplatný formát.')
  if (!Array.isArray(raw.questions) || raw.questions.some(item => typeof item !== 'string')) errors.push('Doplňující otázky mají neplatný formát.')
  try {
    assertValidMacro(raw.macro)
    // Do not reject valid operator commands merely because a bundled catalogue
    // is older or incomplete. assertValidMacro checks command structure; the
    // native Proxmark client checks actual command support at execution time.
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error))
  }
  if (errors.length) return { valid: false, errors: [...new Set(errors)] }
  return {
    valid: true,
    errors: [],
    proposal: raw as unknown as PlannerProposal,
  }
}

/** Provider contract shared by local and remote model adapters. */
export type { PlannerContext, PlannerProvider, PlannerRequest }

/**
 * No provider is selected implicitly. The UI must show whether a planner is
 * local, remote, unavailable, or not configured before sending user data.
 */
export function describePlannerAvailability(provider: PlannerProvider | null): {
  available: boolean
  provider: string
  requiresNetwork: boolean | null
} {
  if (!provider) return { available: false, provider: 'none', requiresNetwork: null }
  return { available: true, provider: provider.id, requiresNetwork: !provider.id.startsWith('local') }
}
