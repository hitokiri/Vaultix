import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../test/renderWithProviders";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GeneratorSettings } from "./GeneratorSettings";
import { DEFAULT_GENERATOR_OPTIONS } from "../lib/passwordGenerator";

afterEach(cleanup);

describe("GeneratorSettings", () => {
  it("abre el popover con los ajustes del generador", () => {
    renderWithProviders(<GeneratorSettings options={DEFAULT_GENERATOR_OPTIONS} onChange={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Ajustes del generador" }));

    expect(screen.getByText("Generador de contraseñas")).toBeInTheDocument();
    expect(screen.getByRole("slider")).toBeInTheDocument();
    expect(screen.getByLabelText("Mayúsculas")).toBeChecked();
    expect(screen.getByLabelText("Evitar caracteres ambiguos")).toBeChecked();
  });

  it("reporta cambios de longitud y de clases", () => {
    const onChange = vi.fn();
    renderWithProviders(<GeneratorSettings options={DEFAULT_GENERATOR_OPTIONS} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajustes del generador" }));

    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });
    expect(onChange).toHaveBeenCalledWith({ length: 40 });

    fireEvent.click(screen.getByLabelText("Símbolos"));
    expect(onChange).toHaveBeenCalledWith({ symbols: false });
  });

  it("alterna el popover con el botón disparador", () => {
    renderWithProviders(<GeneratorSettings options={DEFAULT_GENERATOR_OPTIONS} onChange={vi.fn()} />);

    const trigger = screen.getByRole("button", { name: "Ajustes del generador" });
    fireEvent.click(trigger);
    expect(screen.getByRole("slider")).toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("cierra el popover con Escape", () => {
    renderWithProviders(<GeneratorSettings options={DEFAULT_GENERATOR_OPTIONS} onChange={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Ajustes del generador" }));
    expect(screen.getByRole("slider")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });
});