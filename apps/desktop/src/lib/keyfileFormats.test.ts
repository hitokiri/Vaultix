import { afterEach, describe, expect, it } from "vitest";
import { readKeyfileFormats, writeKeyfileFormat } from "./keyfileFormats";

describe("keyfileFormats", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("persiste el formato por ruta de bóveda", () => {
    writeKeyfileFormat("/a.kdbx", "hex");
    writeKeyfileFormat("/b.kdbx", "auto");

    expect(readKeyfileFormats()).toEqual({ "/a.kdbx": "hex", "/b.kdbx": "auto" });
  });

  it("tolera basura en localStorage", () => {
    window.localStorage.setItem("vaultix.keyfileFormats", "{basura");

    expect(readKeyfileFormats()).toEqual({});
  });

  it("descarta entradas que no son string", () => {
    window.localStorage.setItem("vaultix.keyfileFormats", JSON.stringify({ "/a.kdbx": 3 }));

    expect(readKeyfileFormats()).toEqual({});
  });
});