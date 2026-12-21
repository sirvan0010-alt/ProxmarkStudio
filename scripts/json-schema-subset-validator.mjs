/**
 * Small, dependency-free JSON Schema 2020-12 validator for the keyword subset
 * used by schemas/run-manifest-p0.schema.json. Unknown assertion keywords fail
 * closed so schema evolution cannot silently bypass this test validator.
 */
const ANNOTATIONS = new Set(['$schema', '$id', 'title', 'description', 'default', 'examples', '$comment'])
const SUPPORTED = new Set([
  ...ANNOTATIONS, '$defs', '$ref', 'type', 'const', 'enum', 'required',
  'properties', 'additionalProperties', 'minLength', 'maxLength', 'pattern',
  'format', 'minimum', 'maximum', 'minItems', 'maxItems', 'uniqueItems',
  'items', 'contains', 'allOf', 'if', 'then', 'not',
])

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']'
  if (isObject(value)) return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}'
  return JSON.stringify(value)
}

function matchesType(value, type) {
  if (Array.isArray(type)) return type.some((entry) => matchesType(value, entry))
  switch (type) {
    case 'object': return isObject(value)
    case 'array': return Array.isArray(value)
    case 'string': return typeof value === 'string'
    case 'integer': return Number.isInteger(value)
    case 'number': return typeof value === 'number' && Number.isFinite(value)
    case 'boolean': return typeof value === 'boolean'
    case 'null': return value === null
    default: throw new Error('Unsupported JSON Schema type: ' + type)
  }
}

function resolvePointer(root, pointer) {
  if (!pointer.startsWith('#/')) throw new Error('Only local JSON Pointer references are supported: ' + pointer)
  return pointer.slice(2).split('/').map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((current, part) => {
      if (!isObject(current) || !(part in current)) throw new Error('Unresolved JSON Schema reference: ' + pointer)
      return current[part]
    }, root)
}

export function validateJsonSchema(value, schema, root = schema) {
  const errors = []
  const visit = (item, rule, path, depth) => {
    if (depth > 100) throw new Error('JSON Schema recursion limit exceeded.')
    if (!isObject(rule)) throw new Error('JSON Schema rule must be an object at ' + path)
    for (const keyword of Object.keys(rule)) {
      if (!SUPPORTED.has(keyword)) throw new Error('Unsupported JSON Schema keyword "' + keyword + '" at ' + path)
    }
    const fail = (keyword, message) => errors.push({ path, keyword, message })
    if (rule.$ref) visit(item, resolvePointer(root, rule.$ref), path, depth + 1)
    if (rule.type !== undefined && !matchesType(item, rule.type)) {
      fail('type', 'Expected ' + (Array.isArray(rule.type) ? rule.type.join('|') : rule.type))
      return
    }
    if ('const' in rule && stable(item) !== stable(rule.const)) fail('const', 'Value does not match const.')
    if (rule.enum && !rule.enum.some((candidate) => stable(candidate) === stable(item))) fail('enum', 'Value is not in enum.')
    if (typeof item === 'string') {
      if (rule.minLength !== undefined && [...item].length < rule.minLength) fail('minLength', 'String is too short.')
      if (rule.maxLength !== undefined && [...item].length > rule.maxLength) fail('maxLength', 'String is too long.')
      if (rule.pattern !== undefined && !(new RegExp(rule.pattern).test(item))) fail('pattern', 'String does not match pattern.')
      if (rule.format === 'date-time' && !/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:\\d{2})$/.test(item)) fail('format', 'Expected RFC3339 date-time.')
      if (rule.format === 'date-time' && !Number.isFinite(Date.parse(item))) fail('format', 'Invalid date-time value.')
    }
    if (typeof item === 'number' && Number.isFinite(item)) {
      if (rule.minimum !== undefined && item < rule.minimum) fail('minimum', 'Number is below minimum.')
      if (rule.maximum !== undefined && item > rule.maximum) fail('maximum', 'Number is above maximum.')
    }
    if (Array.isArray(item)) {
      if (rule.minItems !== undefined && item.length < rule.minItems) fail('minItems', 'Array has too few items.')
      if (rule.maxItems !== undefined && item.length > rule.maxItems) fail('maxItems', 'Array has too many items.')
      if (rule.uniqueItems && new Set(item.map(stable)).size !== item.length) fail('uniqueItems', 'Array items are not unique.')
      if (rule.items) item.forEach((entry, index) => visit(entry, rule.items, path + '[' + index + ']', depth + 1))
      if (rule.contains && !item.some((entry, index) => {
        const before = errors.length
        visit(entry, rule.contains, path + '[' + index + ']', depth + 1)
        const valid = errors.length === before
        if (!valid) errors.splice(before)
        return valid
      })) fail('contains', 'Array does not contain a matching item.')
    }
    if (isObject(item)) {
      for (const key of rule.required ?? []) if (!(key in item)) fail('required', 'Missing required property: ' + key)
      for (const [key, child] of Object.entries(rule.properties ?? {})) {
        if (key in item) visit(item[key], child, path ? path + '.' + key : key, depth + 1)
      }
      if (rule.additionalProperties === false) {
        for (const key of Object.keys(item)) if (!(key in (rule.properties ?? {}))) fail('additionalProperties', 'Unexpected property: ' + key)
      } else if (isObject(rule.additionalProperties)) {
        for (const [key, child] of Object.entries(item)) if (!(key in (rule.properties ?? {}))) visit(child, rule.additionalProperties, path ? path + '.' + key : key, depth + 1)
      }
    }
    for (const child of rule.allOf ?? []) visit(item, child, path, depth + 1)
    if (rule.if) {
      const before = errors.length
      visit(item, rule.if, path, depth + 1)
      const conditionMatches = errors.length === before
      errors.splice(before)
      if (conditionMatches && rule.then) visit(item, rule.then, path, depth + 1)
    }
    if (rule.not) {
      const before = errors.length
      visit(item, rule.not, path, depth + 1)
      const conditionMatches = errors.length === before
      errors.splice(before)
      if (conditionMatches) fail('not', 'Value matches a forbidden schema.')
    }
  }
  visit(value, schema, '$', 0)
  return errors
}
