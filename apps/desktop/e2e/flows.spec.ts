import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const mockSource = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "mock-ipc.js"),
  "utf8",
);
const VAULT_PATH = "/tmp/vaultix-e2e.kdbx";

async function unlock(page: Page) {
  await page.goto("/");
  await page.locator("#master-password").fill("master-pass");
  await page.locator("#master-password").press("Enter");
  await expect(page.locator(".entry-list-panel")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // El locale del navegador headless es en-US; la app fuerza español para
  // que los selectores por texto sean estables.
  await page.addInitScript(() => {
    localStorage.setItem("vaultix.lang", "es");
  });
  await page.addInitScript(mockSource);
});

test("desbloquea la bóveda y muestra entradas y carpetas", async ({ page }) => {
  await unlock(page);
  await expect(page.locator(".entry-title", { hasText: "Login exemplo" })).toBeVisible();
  await expect(page.locator(".entry-title", { hasText: "Servidor rho" })).toBeVisible();
  await expect(page.locator(".nav-item", { hasText: "Trabajo" })).toBeVisible();
});

test("busca y filtra por categoría y etiqueta", async ({ page }) => {
  await unlock(page);
  const search = page.getByLabel("Buscar en el vault");
  await search.fill("rho");
  await expect(page.locator(".entry-title")).toHaveCount(1);
  await expect(page.locator(".entry-title", { hasText: "Servidor rho" })).toBeVisible();
  await page.getByLabel("Limpiar búsqueda").click();
  await expect(page.locator(".entry-title")).toHaveCount(2);

  await page.locator(".nav-item", { hasText: "Favoritos" }).click();
  await expect(page.locator(".entry-title")).toHaveCount(1);
  await expect(page.locator(".entry-title", { hasText: "Servidor rho" })).toBeVisible();

  await page.locator(".nav-item", { hasText: "Todos" }).click();
  await page.locator(".tag-filter", { hasText: "trabajo" }).click();
  await expect(page.locator(".entry-title")).toHaveCount(1);
  await expect(page.locator(".entry-title", { hasText: "Login exemplo" })).toBeVisible();
});

test("crea, edita, recicla, restaura y vacía la papelera", async ({ page }) => {
  await unlock(page);

  await page.getByRole("button", { name: "Nueva", exact: true }).click();
  const modal = page.getByRole("dialog");
  await modal.locator("#new-entry-name").fill("Entrada nueva");
  await modal.getByRole("button", { name: /Crear/ }).click();
  await expect(page.locator(".entry-title", { hasText: "Entrada nueva" })).toBeVisible();

  await page.locator(".entry-title", { hasText: "Login exemplo" }).click();
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Título").fill("Login editado");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.locator(".entry-title", { hasText: "Login editado" })).toBeVisible();

  await page.locator(".entry-title", { hasText: "Login editado" }).click();
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByRole("button", { name: "Mover a la papelera" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("papelera");
  await dialog.getByRole("button", { name: "Mover", exact: true }).click();
  await expect(page.locator(".entry-title", { hasText: "Login editado" })).toHaveCount(0);

  await page.locator(".nav-item", { hasText: "Recycle bin" }).click();
  await expect(page.locator(".entry-title", { hasText: "Login editado" })).toBeVisible();
  await page.locator(".entry-title", { hasText: "Login editado" }).click();
  await page.getByRole("button", { name: "Restaurar" }).click();
  await expect(page.locator(".entry-title", { hasText: "Login editado" })).toHaveCount(0);

  await expect(page.locator(".entry-title")).toHaveCount(0);
  await page.getByRole("button", { name: /Vaciar papelera/ }).click();
  const emptyDialog = page.getByRole("alertdialog");
  await emptyDialog.getByRole("button", { name: "Vaciar", exact: true }).click();
  await expect(page.locator(".entry-title")).toHaveCount(0);
});

test("crea, renombrar y elimina carpetas con el menú contextual", async ({ page }) => {
  await unlock(page);

  await page.getByRole("button", { name: "Nueva carpeta" }).click();
  await page.locator(".folder-create-input").fill("Personal");
  await page.locator(".folder-create-input").press("Enter");
  await expect(page.locator(".nav-item", { hasText: "Personal" })).toBeVisible();

  await page.locator(".nav-item", { hasText: "Personal" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: /Renombrar/ }).click();
  const renameInput = page.locator(".folder-create-input");
  await renameInput.fill("Ocio");
  await renameInput.press("Enter");
  await expect(page.locator(".nav-item", { hasText: "Ocio" })).toBeVisible();

  await page.locator(".nav-item", { hasText: "Ocio" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: /Eliminar carpeta/ }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(page.locator(".nav-item", { hasText: "Ocio" })).toHaveCount(0);
});

test("mueve una entrada a una carpeta arrastrándola desde la lista", async ({ page }) => {
  await unlock(page);
  await page
    .locator(".entry-main", { hasText: "Login exemplo" })
    .dragTo(page.locator(".nav-item", { hasText: "Trabajo" }));
  await expect(page.getByText("Entrada movida a «Trabajo».").first()).toBeVisible();
  await page.locator(".nav-item", { hasText: "Trabajo" }).click();
  await expect(page.locator(".entry-title", { hasText: "Login exemplo" })).toBeVisible();
});

test("filtra por etiqueta desde la barra lateral y la renombra en masa", async ({ page }) => {
  await unlock(page);
  await page.locator(".tag-filter", { hasText: "#trabajo" }).click();
  await expect(page.locator("h2.list-heading")).toHaveText("#trabajo");
  await expect(page.locator(".entry-title", { hasText: "Login exemplo" })).toBeVisible();
  await page.locator(".tag-filter", { hasText: "#trabajo" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renombrar etiqueta…" }).click();
  const input = page.locator(".tag-cloud input");
  await input.fill("oficio");
  await input.press("Enter");
  await expect(page.getByText("Etiqueta renombrada a «oficio».").first()).toBeVisible();
  await expect(page.locator(".tag-filter", { hasText: "#oficio" })).toBeVisible();
});

test("alterna favoritos y los muestra en su categoría", async ({ page }) => {
  await unlock(page);
  await page.locator(".entry-title", { hasText: "Login exemplo" }).click();
  await page.getByLabel("Agregar a favoritos").click();
  await page.locator(".nav-item", { hasText: "Favoritos" }).click();
  await expect(page.locator(".entry-title", { hasText: "Login exemplo" })).toBeVisible();
});

test("con la topbar oculta los ajustes siguen accesibles desde la bandeja", async ({ page }) => {
  await unlock(page);
  await page.getByLabel("Ajustes").click();
  await page.getByRole("tab", { name: "Interfaz" }).click();
  await page.getByRole("checkbox", { name: "Mostrar la barra de herramientas" }).uncheck();
  await page.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByLabel("Ajustes")).toBeHidden();

  await page.evaluate(() => window.__MOCK__.emit("tray-command", { action: "settings" }));
  await expect(page.getByRole("tab", { name: "General" })).toBeVisible();
});

test("minimizar en vez de cerrar y ocultar al minimizar hablan con Rust", async ({ page }) => {
  await unlock(page);
  await page.getByLabel("Ajustes").click();
  await page.getByRole("tab", { name: "Interfaz" }).click();
  await page
    .getByRole("checkbox", { name: "Minimizar en vez de salir al cerrar la ventana" })
    .check();
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__MOCK__.calls.some(
          (call) => call.cmd === "window_set_close_behavior" && call.args.minimize === true,
        ),
      ),
    )
    .toBe(true);

  // Ocultar al minimizar se vigila en Rust (WebKitGTK pausa el JS minimizado);
  // aquí solo se comprueba que el ajuste se sincroniza con el backend.
  await page.getByRole("checkbox", { name: "Ocultar la ventana al minimizarla" }).check();
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__MOCK__.calls.some(
          (call) =>
            call.cmd === "window_set_minimize_behavior" &&
            call.args.hide === true &&
            call.args.lock === false,
        ),
      ),
    )
    .toBe(true);
});

test("autostart registra el plugin y abrir la última bóveda desbloquea sola", async ({ page }) => {
  await unlock(page);
  await page.getByLabel("Ajustes").click();
  await page.getByRole("checkbox", { name: "Iniciar Vaultix con el sistema" }).check();
  await expect
    .poll(() =>
      page.evaluate(() => window.__MOCK__.calls.some((call) => call.cmd === "plugin:autostart|enable")),
    )
    .toBe(true);
  await page.evaluate((path) => window.__MOCK__.keychain.set(path, "master-pass"), VAULT_PATH);
  await page.getByRole("checkbox", { name: "Abrir la última bóveda al iniciar" }).check();
  await page.getByRole("button", { name: "Cerrar" }).click();

  await page.keyboard.press("Control+Shift+l");
  // El bloqueo ocurre (vault_close) y el auto-desbloqueo vuelve a abrir la
  // bóveda sola (segundo vault_open) tan rápido que el lock screen no se
  // puede esperar en el DOM.
  await expect
    .poll(() => page.evaluate(() => window.__MOCK__.calls.filter((c) => c.cmd === "vault_open").length))
    .toBeGreaterThanOrEqual(2);
  await expect(page.locator(".entry-list-panel")).toBeVisible();
});

test("avisa de las entradas que vencen al desbloquear", async ({ page }) => {
  await unlock(page);
  await page.getByLabel("Ajustes").click();
  await page.getByLabel("Mostrar entradas que vencen en").selectOption("3");
  await page.getByRole("button", { name: "Cerrar" }).click();

  await page.keyboard.press("Control+Shift+l");
  await page.locator("#master-password").fill("master-pass");
  await page.locator("#master-password").press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.locator("#expiry-dialog-title")).toBeVisible();
  await expect(dialog).toContainText("Servidor rho");
  await dialog.getByRole("button", { name: "Entendido" }).click();
  await expect(dialog).toHaveCount(0);
});

test("navega la lista con alt+flechas y abre la edición con mod+e", async ({ page }) => {
  await unlock(page);
  const selectedTitle = page.locator('.entry-main[aria-current="true"] .entry-title');
  const first = await selectedTitle.textContent();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(selectedTitle).not.toHaveText(first ?? "");
  await page.keyboard.press("Control+e");
  await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeVisible();
});

test("copia la contraseña al portapapeles", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await unlock(page);
  await page.locator(".entry-title", { hasText: "Login exemplo" }).click();
  await page.getByRole("button", { name: /copiar contraseña/i }).click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toBe("s3cr3t-pass");
});

test("bloquea con el atajo y vuelve a desbloquear", async ({ page }) => {
  await unlock(page);
  await page.keyboard.press("Control+Shift+l");
  await expect(page.locator("#master-password")).toBeVisible();
  await page.locator("#master-password").fill("master-pass");
  await page.locator("#master-password").press("Enter");
  await expect(page.locator(".entry-list-panel")).toBeVisible();
});

test("cambia el idioma a inglés desde la topbar", async ({ page }) => {
  await unlock(page);
  await page.getByLabel("Idioma").click();
  await expect(page.getByText("All secrets")).toBeVisible();
});

test("abre y cierra la documentación", async ({ page }) => {
  await unlock(page);
  await page.getByLabel("Documentación").click();
  await expect(page.locator(".modal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".modal")).toHaveCount(0);
});