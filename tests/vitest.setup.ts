// Provide browser-compatible window timer APIs in Node.js Vitest environment
if (typeof (global as { window?: unknown }).window === "undefined") {
  Object.defineProperty(global, "window", {
    value: global,
    configurable: true,
    writable: true,
  });
}
