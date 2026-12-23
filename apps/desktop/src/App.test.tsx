import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import App from "./App";
import { mockTotpCode } from "./lib/format";

describe("Vaultix desktop prototype", () => {
  it("renders template-driven details and custom fields", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "GitHub" })).toBeInTheDocument();
    expect(screen.getByText("Campos personalizados")).toBeInTheDocument();
    expect(screen.getByText("Email de recuperación")).toBeInTheDocument();
    expect(screen.getByText("hiko+recovery@example.com")).toBeInTheDocument();
    expect(screen.getByText("Ubicación de códigos")).toBeInTheDocument();
    expect(screen.getByText("https://github.com/settings/recovery-codes")).toBeInTheDocument();
    expect(screen.queryByText("correct-horse-battery-staple")).not.toBeInTheDocument();
  });

  it("reveals secret fields and TOTP values on demand", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Revelar Contraseña" }));
    expect(screen.getByText("correct-horse-battery-staple")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revelar TOTP" }));
    expect(screen.getByText(mockTotpCode("JBSWY3DPEHPK3PXP"))).toBeInTheDocument();
  });

  it("adds a custom field from the editor and persists it in detail", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar campo" }));
    fireEvent.change(screen.getByLabelText("Nombre del campo"), { target: { value: "Teléfono de respaldo" } });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "555-0100" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar campo" }));

    expect(screen.getByDisplayValue("555-0100")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(screen.getByRole("heading", { name: "GitHub" })).toBeInTheDocument();
    expect(screen.getByText("Teléfono de respaldo")).toBeInTheDocument();
    expect(screen.getByText("555-0100")).toBeInTheDocument();
  });

  it("creates a new entry using a selected template", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Nueva" }));
    const dialog = screen.getByRole("dialog", { name: "Elegí una plantilla" });
    expect(within(dialog).getByRole("heading", { name: "Elegí una plantilla" })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /Wi-Fi/ }));
    fireEvent.change(within(dialog).getByLabelText("Título"), { target: { value: "Wi-Fi Oficina" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear entrada" }));

    expect(screen.getByRole("heading", { name: "Wi-Fi Oficina" })).toBeInTheDocument();
    expect(screen.getByText("SSID")).toBeInTheDocument();
    expect(screen.getByText("Red oculta")).toBeInTheDocument();
  });

  it("searches entries and clears the filter", () => {
    render(<App />);

    fireEvent.change(screen.getByLabelText("Buscar en el vault"), { target: { value: "mudanza" } });
    expect(screen.getByRole("heading", { name: "Nota de mudanza" })).toBeInTheDocument();
    expect(screen.queryByText("Visa Platinum")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Buscar en el vault"), { target: { value: "no-existe-xyz" } });
    expect(screen.getByText("Sin resultados")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(screen.getByText("Visa Platinum")).toBeInTheDocument();
  });

  it("copies a field value and shows feedback", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Copiar Usuario" }));
    expect(writeText).toHaveBeenCalledWith("hiko@example.com");
    expect(screen.getByRole("status")).toHaveTextContent("Usuario copiado");
  });

  it("creates a custom template from the template designer", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /Plantillas/ }));
    expect(screen.getByRole("heading", { name: "Plantillas" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Nueva plantilla" }));
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Cuenta de inversión" } });
    fireEvent.change(screen.getByLabelText("Nombre del campo 1"), { target: { value: "Saldo" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear plantilla" }));

    const modal = screen.getByRole("dialog", { name: "Plantillas" });
    const card = within(modal).getByText("Cuenta de inversión").closest("article");
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText(/1 campos · vista Formulario/)).toBeInTheDocument();
  });

  it("searches and selects database files on the lock screen", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Bloquear" }));
    expect(screen.getByText("personal.kdbx")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Buscar archivo" }));
    const dialog = screen.getByRole("dialog", { name: "Bases KDBX" });
    fireEvent.change(within(dialog).getByLabelText("Buscar archivos"), { target: { value: "ksk" } });

    expect(within(dialog).getByText("ksk.kdbx")).toBeInTheDocument();
    expect(within(dialog).queryByText("personal.kdbx")).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /ksk\.kdbx/ }));
    expect(screen.getByText("/home/hiko/Documents/personal/share_sync/ksk.kdbx")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Base seleccionada: ksk.kdbx");
  });

  it("creates a new KDBX file from the lock screen", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Bloquear" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear archivo" }));

    const dialog = screen.getByRole("dialog", { name: "Crear archivo" });
    fireEvent.change(within(dialog).getByLabelText("Nombre del archivo"), { target: { value: "trabajo-2027" } });
    fireEvent.change(within(dialog).getByLabelText("Ubicación"), { target: { value: "~/Documentos" } });
    fireEvent.change(within(dialog).getByLabelText("Contraseña maestra"), { target: { value: "secreto123" } });
    fireEvent.change(within(dialog).getByLabelText("Confirmar contraseña"), { target: { value: "secreto123" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear archivo" }));

    expect(screen.getByText("trabajo-2027.kdbx")).toBeInTheDocument();
    expect(screen.getByText("~/Documentos/trabajo-2027.kdbx")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Archivo “trabajo-2027.kdbx” creado");
  });

  it("unlocks with a YubiKey challenge-response flow", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Bloquear" }));
    fireEvent.click(screen.getByRole("tab", { name: /YubiKey/ }));
    fireEvent.click(screen.getByRole("button", { name: /Desbloquear con YubiKey/ }));

    expect(screen.getByText("Esperando la YubiKey…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Simular toque" }));
    expect(screen.getByRole("heading", { name: "Todos los secretos" })).toBeInTheDocument();
  });

  it("unlocks with a phone passkey QR flow", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Bloquear" }));
    fireEvent.click(screen.getByRole("tab", { name: /Passkey/ }));
    fireEvent.click(screen.getByRole("button", { name: /Usar passkey del teléfono/ }));

    expect(screen.getByRole("img", { name: "QR de passkey de demostración" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Simular aprobación" }));
    expect(screen.getByRole("heading", { name: "Todos los secretos" })).toBeInTheDocument();
  });

  it("locks and unlocks the vault", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Bloquear" }));
    expect(screen.getByRole("heading", { name: "Bóveda personal" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desbloquear" }));
    expect(screen.getByRole("heading", { name: "Todos los secretos" })).toBeInTheDocument();
  });
});
