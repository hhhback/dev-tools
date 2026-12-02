interface IntentStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export function intentKey(
  storage: IntentStore,
  signature: string,
  newId: () => string,
) {
  const key = "research-intent:" + signature;
  let value = storage.getItem(key);
  if (!value) {
    value = newId();
    storage.setItem(key, value);
  }
  return value;
}
export function confirmIntent(storage: IntentStore, signature: string) {
  storage.removeItem("research-intent:" + signature);
}
