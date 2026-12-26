import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../test/renderWithProviders";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UpdateBanner } from "./UpdateBanner";

const noop = () => undefined;

afterEach(cleanup);

describe("UpdateBanner", () => {
  it("offers install and dismiss when an update is available", () => {
    const onInstall = vi.fn();
    const onDismiss = vi.fn();
    renderWithProviders(
      <UpdateBanner
        phase="available"
        version="0.2.0"
        onInstall={onInstall}
        onDismiss={onDismiss}
        onOpenReleases={noop}
      />,
    );

    expect(screen.getByText("Vaultix 0.2.0 está disponible")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descargar y reiniciar" }));
    expect(onInstall).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Después" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("shows the download percentage when the total size is known", () => {
    renderWithProviders(
      <UpdateBanner
        phase="downloading"
        version="0.2.0"
        progress={{ receivedBytes: 50, totalBytes: 200 }}
        onInstall={noop}
        onDismiss={noop}
        onOpenReleases={noop}
      />,
    );

    expect(screen.getByText("Descargando actualización… 25%")).toBeInTheDocument();
  });

  it("shows an indeterminate download state without progress data", () => {
    renderWithProviders(
      <UpdateBanner phase="downloading" version="0.2.0" onInstall={noop} onDismiss={noop} onOpenReleases={noop} />,
    );

    expect(screen.getByText("Descargando actualización…")).toBeInTheDocument();
  });

  it("shows the installing state", () => {
    renderWithProviders(
      <UpdateBanner phase="installing" version="0.2.0" onInstall={noop} onDismiss={noop} onOpenReleases={noop} />,
    );

    expect(screen.getByText("Instalando… Vaultix se reiniciará en un momento")).toBeInTheDocument();
  });

  it("shows the error with the message and the manual download fallback", () => {
    const onDismiss = vi.fn();
    const onOpenReleases = vi.fn();
    renderWithProviders(
      <UpdateBanner
        phase="error"
        version="0.2.0"
        message="Sin conexión"
        onInstall={noop}
        onDismiss={onDismiss}
        onOpenReleases={onOpenReleases}
      />,
    );

    expect(screen.getByText("No se pudo instalar la actualización")).toBeInTheDocument();
    expect(screen.getByText("Sin conexión")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Abrir descargas" }));
    expect(onOpenReleases).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Después" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});