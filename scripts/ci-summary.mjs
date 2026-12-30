#!/usr/bin/env node
import { appendFileSync } from 'node:fs'

const flagNames = [
  'full_ci', 'ui', 'rfid', 'ble', 'transport', 'macros', 'native',
  'android_build', 'windows_build', 'linux_build',
]

function parseFlag(value) {
  if (value === true || value === 'true') return true
  if (value === false || value === 'false') return false
  return null
}

export function evaluateCiSummary({ classifierResult, flags = {}, eventName, ref, jobResults = {} }) {
  const parsed = Object.fromEntries(flagNames.map((name) => [name, parseFlag(flags[name])]))
  const classifierValid = classifierResult === 'success' && Object.values(parsed).every((value) => value !== null)
  // Missing/invalid classifier outputs are never interpreted as "nothing to do".
  const fullCi = !classifierValid || parsed.full_ci === true
  const selected = {
    'classify-changes': true,
    'command-center-tests': fullCi || parsed.macros || parsed.ble || parsed.transport || parsed.rfid,
    'rfid-tests': fullCi || parsed.rfid,
    'application-typecheck': fullCi || parsed.ui || parsed.rfid || parsed.ble || parsed.transport || parsed.macros,
    'native-tests': fullCi || parsed.native,
    'prepare_desktop_matrix': fullCi || parsed.windows_build || parsed.linux_build,
    desktop: fullCi || parsed.windows_build || parsed.linux_build,
    android: fullCi || parsed.android_build,
    // Release publishing needs both the Android and at least one desktop artifact.
    release: eventName !== 'pull_request' && (fullCi || (parsed.android_build && (parsed.windows_build || parsed.linux_build))),
    'sign-request': typeof ref === 'string' && ref.startsWith('refs/tags/v'),
  }

  const rows = Object.entries(selected).map(([job, required]) => {
    const result = job === 'classify-changes' ? classifierResult : jobResults[job]
    const knownResult = ['success', 'skipped', 'failure', 'cancelled', 'timed_out', 'action_required', 'neutral', ''].includes(result)
    let ok = knownResult && (required ? result === 'success' : result === 'success' || result === 'skipped')
    if (result === undefined || result === null || result === '') ok = false
    return { job, required: Boolean(required), result: result ?? 'missing', ok }
  })
  const errors = rows.filter((row) => !row.ok).map((row) =>
    row.required
      ? `${row.job} was required but finished as ${row.result}`
      : `${row.job} was not selected but finished as ${row.result}`,
  )
  return { success: errors.length === 0, fullCi, classifierValid, rows, errors }
}

if (process.argv[1] && process.argv[1].endsWith('/ci-summary.mjs')) {
  const env = process.env
  const flags = Object.fromEntries(flagNames.map((name) => [name, env['CI_' + name.toUpperCase()]]))
  const jobResults = {
    'command-center-tests': env.CI_RESULT_COMMAND_CENTER,
    'rfid-tests': env.CI_RESULT_RFID,
    'application-typecheck': env.CI_RESULT_TYPECHECK,
    'native-tests': env.CI_RESULT_NATIVE,
    'prepare_desktop_matrix': env.CI_RESULT_DESKTOP_MATRIX,
    desktop: env.CI_RESULT_DESKTOP,
    android: env.CI_RESULT_ANDROID,
    release: env.CI_RESULT_RELEASE,
    'sign-request': env.CI_RESULT_SIGN_REQUEST,
  }
  const report = evaluateCiSummary({
    classifierResult: env.CI_CLASSIFY_RESULT,
    flags,
    eventName: env.CI_EVENT_NAME,
    ref: env.CI_REF,
    jobResults,
  })
  const lines = [
    '## CI result',
    '',
    `**Overall: ${report.success ? 'PASS' : 'FAIL'}** · **Full CI: ${report.fullCi ? 'yes' : 'no'}**`,
    '',
    '| Job | Required | Result | Evaluation |',
    '|---|---:|---|---|',
    ...report.rows.map((row) => `| ${row.job} | ${row.required ? 'yes' : 'no'} | ${row.result} | ${row.ok ? 'PASS' : 'FAIL'} |`),
    '',
    ...(report.errors.length ? ['### Problems', ...report.errors.map((error) => `- ${error}`)] : ['All selected checks completed successfully.']),
    '',
  ]
  const output = lines.join('\n')
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, output)
  process.stdout.write(output)
  if (!report.success) process.exitCode = 1
}
