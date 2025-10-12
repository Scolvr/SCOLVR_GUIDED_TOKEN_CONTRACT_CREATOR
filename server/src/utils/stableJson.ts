export type JsonValue = string | number | boolean | null | JsonObject | JsonArray;
export interface JsonObject {
  [key: string]: JsonValue;
}
export interface JsonArray extends Array<JsonValue> {}

function orderKeys(keys: string[], priority: string[]): string[] {
  const prioritized = priority.filter((key) => keys.includes(key));
  const remaining = keys.filter((key) => !priority.includes(key)).sort();
  return [...prioritized, ...remaining];
}

function nextPriority(key: string): string[] {
  if (key === 'token') {
    return ['name', 'configuration'];
  }
  if (key === 'meta') {
    return ['createdAt', 'id', 'source'];
  }
  return [];
}

export function toStableObject<T extends JsonValue>(value: T, priority: string[] = []): T {
  if (Array.isArray(value)) {
    return value.map((item) => toStableObject(item)) as T;
  }

  if (value && typeof value === 'object') {
    const keys = Object.keys(value as JsonObject);
    const orderedKeys = orderKeys(keys, priority);
    const result: JsonObject = {};
    for (const key of orderedKeys) {
      result[key] = toStableObject((value as JsonObject)[key], nextPriority(key));
    }
    return result as T;
  }

  return value;
}

export function stableStringify<T extends JsonValue>(value: T, priority: string[] = []): string {
  const stable = toStableObject(value, priority);
  return JSON.stringify(stable);
}
