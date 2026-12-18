declare global {
  interface Window {
    __TAURI__: {
      core: { invoke<T>(command: string, payload: object): Promise<T> };
    };
  }
}
// Keep consecutive state changes ordered while scans and session reads run in parallel.
let saved: Promise<unknown> = Promise.resolve();
export function call<T = boolean>(
  method: string,
  args: object = {},
): Promise<T> {
  const invoke = () =>
    window.__TAURI__.core.invoke<T>("workspace", {
      request: { method, ...args },
    });
  if (method !== "save") return invoke();
  const result = saved.then(invoke, invoke);
  saved = result;
  return result;
}
