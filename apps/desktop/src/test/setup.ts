import "@testing-library/jest-dom/vitest";
import { beforeAll } from "vitest";

beforeAll(() => {
  // jsdom devuelve navigator.language = "en-US"; fijamos español como idioma
  // de la app en los tests para conservar los assertions existentes.
  window.localStorage.setItem("vaultix.lang", "es");
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
  }
});