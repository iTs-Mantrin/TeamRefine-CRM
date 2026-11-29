import type { DataRecord } from '@/types'

export function entityToForm(record?: DataRecord | null): DataRecord {
  if (!record) return {}
  const result: DataRecord = {}
  Object.entries(record).forEach(([key, value]) => {
    if (value && typeof value === 'object' && !Array.isArray(value) && 'id' in value) {
      result[key] = (value as DataRecord).id
    } else if (value instanceof Date) {
      result[key] = value.toISOString().slice(0, 10)
    } else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
      result[key] = value.slice(0, 10)
    } else {
      result[key] = value
    }
  })
  return result
}
