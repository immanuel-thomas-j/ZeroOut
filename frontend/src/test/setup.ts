import "@testing-library/jest-dom";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock;
window.scrollTo = () => {};

// Silence benign Recharts jsdom warning when SVG container has 0x0 layout in unit tests
const isRechartsZeroSizeMsg = (args: unknown[]) =>
  typeof args[0] === "string" &&
  args[0].includes("The width(0) and height(0) of chart should be greater than 0");

const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  if (isRechartsZeroSizeMsg(args)) return;
  originalConsoleError(...args);
};

const originalConsoleWarn = console.warn;
console.warn = (...args: unknown[]) => {
  if (isRechartsZeroSizeMsg(args)) return;
  originalConsoleWarn(...args);
};
