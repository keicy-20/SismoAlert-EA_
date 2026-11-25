import { test } from "@playwright/test";
import { sesion, expect, evidencia } from "./ayuda";

test.afterEach(async ({ page }, info) => { await evidencia(page, info); });

async function reporteAgua(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "+ Registrar reporte" }).click();
  await page.getByLabel("Tipo de emergencia *").selectOption("Falta de agua");
  await page.getByLabel(/Descripción \*/).fill("Familias sin agua junto al tanque comunal");
  await page.getByLabel("Sector *").selectOption("Ancieta Alta");
  await page.getByLabel("Latitud *").fill("-12.047800");
  await page.getByLabel("Longitud *").fill("-77.011800");
  await page.getByLabel(/Personas afectadas/).fill("40");
  await page.getByLabel("agua", { exact: true }).check();
  await page.getByRole("button", { name: "Guardar reporte" }).click();
}

// Test de aceptación HU02 · Clasificar solicitudes y detectar duplicados (PA2, Tabla 46)
test.describe("HU02 · Clasificar solicitudes y detectar duplicados", () => {
  test("AT-HU02-E01 clasificación por prioridad", async ({ page }) => {
    await sesion(page, "coordinador@sismoalert.pe", "reportes?id=SOL-0008");
    await expect(page.getByRole("heading", { name: "Solicitud SOL-0008" })).toBeVisible();
    await page.getByLabel("Prioridad de la solicitud").selectOption("alta");
    await page.getByRole("button", { name: "Guardar clasificación" }).click();
    await expect(page.getByRole("status").filter({ hasText: "clasificada" })).toContainText("prioridad alta");
    const fila = page.locator("tr", { hasText: "SOL-0008" });
    await expect(fila.locator("[data-prioridad]")).toHaveText(/Alta/);
    await expect(page.locator(".linea-tiempo")).toContainText("clasificar solicitud");
  });

  test("AT-HU02-E02 advertencia de posible duplicado", async ({ page }) => {
    await sesion(page, "coordinador@sismoalert.pe", "reportes");
    await reporteAgua(page);
    await expect(page.getByRole("status").filter({ hasText: "Reporte registrado" })).toBeVisible();
    await reporteAgua(page);
    await expect(page.getByRole("status").filter({ hasText: "posible duplicado" }).first()).toContainText("SOL-0010");
    await page.getByRole("button", { name: "Vincular como duplicada" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Vinculada" })).toBeVisible();
  });

  test("AT-HU02-E03 usuario sin permiso", async ({ page }) => {
    await sesion(page, "consulta@sismoalert.pe", "reportes");
    await expect(page.getByRole("heading", { name: "Acceso denegado" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Reportes y solicitudes/ })).toHaveCount(0);
  });
});
