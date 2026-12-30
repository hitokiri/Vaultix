import { describe, expect, it } from "vitest";
import { formatAzureTags, stripFileEncodingTags } from "./format";

describe("stripFileEncodingTags", () => {
  it("quita las líneas file-encoding y conserva el resto", () => {
    const text = "cantaro: salida\nfile-encoding: utf-8\nupdate: test";
    expect(stripFileEncodingTags(text)).toBe("cantaro: salida\nupdate: test");
  });

  it("deja intacto un texto sin file-encoding", () => {
    expect(stripFileEncodingTags("a: 1\nb")).toBe("a: 1\nb");
  });

  it("acepta nombres sin dos puntos", () => {
    expect(stripFileEncodingTags("file-encoding\nx")).toBe("x");
  });
});

describe("formatAzureTags", () => {
  it("formatea pares nombre: valor y los sin valor como nombre solo", () => {
    expect(formatAzureTags({ env: "prod", owner: "" })).toBe("env: prod\nowner");
  });

  it("descarta la tag file-encoding que stampó el CLI az", () => {
    expect(formatAzureTags({ "file-encoding": "utf-8", env: "prod" })).toBe("env: prod");
  });

  it("devuelve vacío cuando no hay tags gestionables", () => {
    expect(formatAzureTags({ "file-encoding": "utf-8" })).toBe("");
  });
});