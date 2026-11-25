import { test } from "@playwright/test";
import { entrar, sesion, expect, evidencia } from "./ayuda";

test.afterEach(async ({ page }, info) => { await evidencia(page, info); });

// Test de aceptación HU13 · Acceso seguro por autenticación y roles (PA2, Tabla 57)
test.describe("HU13 · Acceso seguro por roles", () => {
  test("AT-HU13-E01 inicio de sesión muestra solo los módulos del rol", async ({ page }) => {
    await entrar(page, "almacen@sismoalert.pe");
    await expect(page.getByRole("heading", { name: "Panel de control" })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Navegación principal" });
    for (const m of ["Panel de control", "Inventario", "Asignación de recursos", "Mapa y trazabilidad"]) await expect(nav.getByRole("link", { name: m })).toBeVisible();
    for (const m of ["Reportes y solicitudes", "Usuarios y roles", "App de campo (PWA)"]) await expect(nav.getByRole("link", { name: m })).toHaveCount(0);
  });

  test("AT-HU13-E02 bloqueo tras 5 intentos fallidos", async ({ page }) => {
    for (let i = 1; i <= 5; i++) {
      await entrar(page, "supervisor@sismoalert.pe", "ClaveIncorrecta" + i);
      if (i < 5) await expect(page.getByRole("alert")).toContainText(`intento ${i} de 5`);
    }
    await expect(page.getByRole("alert")).toContainText("bloqueada 15 minutos");
    await entrar(page, "supervisor@sismoalert.pe");
    await expect(page.getByRole("alert")).toContainText("bloqueada temporalmente");
  });

  test("AT-HU13-E03 acceso no autorizado por URL", async ({ page }) => {
    await sesion(page, "consulta@sismoalert.pe", "asignacion");
    await expect(page.getByRole("heading", { name: "Acceso denegado" })).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("HTTP 403");
  });
});
