import { test } from "@playwright/test";
import { sesion, expect, evidencia } from "./ayuda";

test.afterEach(async ({ page }, info) => { await evidencia(page, info); });

// Test de aceptación HU01 · Registrar reporte de emergencia georreferenciado (PA2, Tabla 45)
test.describe("HU01 · Registrar reporte de emergencia", () => {
  test.beforeEach(async ({ page }) => {
    await sesion(page, "coordinador@sismoalert.pe", "reportes");
    await page.getByRole("button", { name: "+ Registrar reporte" }).click();
  });

  test("AT-HU01-E01 registro exitoso con ubicación GPS", async ({ page }) => {
    await page.getByLabel("Tipo de emergencia *").selectOption("Colapso de vivienda");
    await page.getByLabel(/Descripción \*/).fill("Vivienda de adobe colapsada en Jr. Los Incas, dos personas atrapadas");
    await page.getByLabel("Sector *").selectOption("Catalina Huanca");
    await page.getByRole("button", { name: /Capturar ubicación/ }).click();
    await expect(page.getByLabel("Latitud *")).toHaveValue("-12.051200");
    await page.getByLabel(/Personas afectadas/).fill("2");
    await page.getByLabel("rescate").check();
    await page.getByRole("button", { name: "Guardar reporte" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Reporte registrado" })).toContainText("REP-0009");
    await expect(page.getByRole("heading", { name: /Solicitud SOL-0010/ })).toBeVisible();
    await expect(page.locator(".linea-tiempo")).toContainText("registrar reporte");
  });

  test("AT-HU01-E02 campos obligatorios incompletos", async ({ page }) => {
    await page.getByRole("button", { name: "Guardar reporte" }).click();
    const alerta = page.getByRole("alert");
    await expect(alerta).toContainText("Seleccione el tipo de emergencia");
    await expect(alerta).toContainText("Registre la ubicación");
    await expect(page.getByLabel("Tipo de emergencia *")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("status").filter({ hasText: "Reporte registrado" })).toHaveCount(0);
  });

  test("AT-HU01-E03 ubicación fuera del distrito", async ({ page }) => {
    await page.getByLabel("Tipo de emergencia *").selectOption("Heridos");
    await page.getByLabel(/Descripción \*/).fill("Persona herida en la vía pública");
    await page.getByLabel("Sector *").selectOption("San Pedro");
    await page.getByLabel("Latitud *").fill("-12.1200");
    await page.getByLabel("Longitud *").fill("-77.0300");
    await page.getByLabel(/Personas afectadas/).fill("1");
    await page.getByLabel("salud").check();
    await page.getByRole("button", { name: "Guardar reporte" }).click();
    await expect(page.getByRole("alert")).toContainText("La ubicación está fuera del distrito de El Agustino");
  });
});
