import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../test/renderWithProviders";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SecurityMenu } from "./SecurityMenu";

afterEach(cleanup);

describe("SecurityMenu", () => {
  it("abre el popover y reporta los cambios de timeout", () => {
    const onChange = vi.fn();
    renderWithProviders(<SecurityMenu minutes={15} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Seguridad" }));

    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("15");

    fireEvent.change(select, { target: { value: "5" } });
    expect(onChange).toHaveBeenCalledWith(5);

    fireEvent.change(select, { target: { value: "0" } });
    expect(onChange).toHaveBeenCalledWith(0);
  });

  it("alterna el popover con el botón disparador", () => {
    renderWithProviders(<SecurityMenu minutes={0} onChange={vi.fn()} />);

    const trigger = screen.getByRole("button", { name: "Seguridad" });
    fireEvent.click(trigger);
    expect(screen.getByRole("combobox")).toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("cierra el popover con Escape", () => {
    renderWithProviders(<SecurityMenu minutes={0} onChange={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Seguridad" }));
    expect(screen.getByRole("combobox")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});