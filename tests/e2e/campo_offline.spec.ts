import { test } from "@playwright/test";
import { sesion, expect, evidencia } from "./ayuda";

test.afterEach(async ({ page }, info) => { await evidencia(page, info); });

// HU11 · HU12: registro sin conexión y sincronización (proyecto «movil», Pixel 7)
test.describe("HU11 · HU12 · PWA sin conexión", () => {
  test("AT-HU11-E01 y AT-HU12-E01 guarda offline y sincroniza al reconectar", async ({ page, context }) => {
    await sesion(page, "campo@sismoalert.pe", "campo");
    await expect(page.getByRole("heading", { name: "App de campo (PWA)" })).toBeVisible();
    await context.setOffline(true);
    await expect(page.locator(".offline").first()).toContainText("Sin conexión");
    await page.getByRole("tab", { name: "Reportar" }).click();
    await page.getByLabel("Tipo de emergencia *").selectOption("Falta de agua");
    await page.getByLabel(/Descripción \*/).fill("35 familias sin agua; tanque comunal dañado");
    await page.getByLabel("Sector *").selectOption("Ancieta Alta");
    await page.getByRole("button", { name: /Tomar ubicación GPS/ }).click();
    await expect(page.getByText(/Ubicación: -12/)).toBeVisible();
    await page.getByLabel(/Personas afectadas/).fill("140");
    await page.getByLabel("agua", { exact: true }).check();
    await page.getByRole("button", { name: "Guardar reporte" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Guardado localmente" })).toBeVisible();
    await page.getByRole("tab", { name: /Pendientes/ }).click();
    await expect(page.locator("[data-estado-sync]").first()).toHaveAttribute("data-estado-sync", "pendiente");
    await context.setOffline(false);
    await expect(page.locator("[data-estado-sync]").first()).toHaveAttribute("data-estado-sync", "sincronizado", { timeout: 15000 });
    await expect(page.locator(".ficha").first()).toContainText("REP-0009");
  });

  test("AT-HU12-E03 servidor sin respuesta: queda en error y se reintenta", async ({ page }) => {
    await sesion(page, "campo@sismoalert.pe", "campo");
    await page.getByLabel(/Simular servidor sin respuesta/).check();
    await page.getByRole("tab", { name: "Reportar" }).click();
    await page.getByLabel("Tipo de emergencia *").selectOption("Heridos");
    await page.getByLabel(/Descripción \*/).fill("Dos heridos leves en la losa deportiva");
    await page.getByLabel("Sector *").selectOption("Catalina Huanca");
    await page.getByRole("button", { name: /Tomar ubicación GPS/ }).click();
    await expect(page.getByText(/Ubicación: -12/)).toBeVisible();
    await page.getByLabel(/Personas afectadas/).fill("2");
    await page.getByLabel("salud").check();
    await page.getByRole("button", { name: "Guardar reporte" }).click();
    await page.getByRole("tab", { name: /Pendientes/ }).click();
    await expect(page.locator("[data-estado-sync]").first()).toHaveAttribute("data-estado-sync", "error", { timeout: 15000 });
    await page.getByLabel(/Simular servidor sin respuesta/).uncheck();
    await page.getByRole("button", { name: "Reintentar pendientes ahora" }).click();
    await expect(page.locator("[data-estado-sync]").first()).toHaveAttribute("data-estado-sync", "sincronizado", { timeout: 15000 });
  });
});
