export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function searchRegex(value?: string): RegExp | undefined {
  return value ? new RegExp(escapeRegex(value), 'i') : undefined;
}

export function toObjectId(value?: string) {
  return value && /^[0-9a-fA-F]{24}$/.test(value) ? value : undefined;
}
