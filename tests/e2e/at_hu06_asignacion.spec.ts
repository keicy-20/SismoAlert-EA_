import { test } from "@playwright/test";
import { sesion, expect, evidencia } from "./ayuda";

test.afterEach(async ({ page }, info) => { await evidencia(page, info); });

// Test de aceptación HU06 · Asignar recursos a una solicitud (PA2, Tabla 50)
test.describe("HU06 · Asignar recursos con validación de stock", () => {
  test("AT-HU06-E01 asignación válida y orden de salida", async ({ page }) => {
    await sesion(page, "coordinador@sismoalert.pe", "asignacion?solicitud=SOL-0002");
    await page.getByRole("textbox", { name: "Agua de mesa 2,5 L" }).fill("120");
    await expect(page.locator("tr", { hasText: "Agua de mesa" })).toContainText("Suficiente");
    await page.getByRole("button", { name: "Confirmar asignación" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Asignación confirmada" })).toContainText("OS-0003");
    await page.goto("/#/inventario");
    await expect(page.locator('tr[data-recurso="REC-001"]')).toContainText("20 bid.");
  });

  test("AT-HU06-E02 stock insuficiente", async ({ page }) => {
    await sesion(page, "coordinador@sismoalert.pe", "asignacion?solicitud=SOL-0002");
    await page.getByRole("textbox", { name: "Carpas familiares" }).fill("20");
    await expect(page.getByRole("alert").filter({ hasText: "solicita" })).toContainText("Stock insuficiente de Carpas familiares: solicita 20, disponible 12");
    await expect(page.getByRole("button", { name: "Confirmar asignación" })).toBeDisabled();
  });

  test("AT-HU06-E03 asignación simultánea del último stock", async ({ page, context }) => {
    await sesion(page, "coordinador@sismoalert.pe", "asignacion?solicitud=SOL-0002");
    const otra = await context.newPage(); // segunda pestaña: otro coordinador
    await sesion(otra, "coordinador@sismoalert.pe", "asignacion?solicitud=SOL-0006");
    await page.getByRole("textbox", { name: "Carpas familiares" }).fill("12");
    await otra.getByRole("textbox", { name: "Carpas familiares" }).fill("12");
    await page.getByRole("button", { name: "Confirmar asignación" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Asignación confirmada" })).toBeVisible();
    // La otra pestaña recibe el cambio y bloquea la confirmación: el stock nunca queda negativo
    await expect(otra.getByRole("alert").filter({ hasText: "solicita" })).toContainText("Stock insuficiente de Carpas familiares: solicita 12, disponible 0");
    await expect(otra.getByRole("button", { name: "Confirmar asignación" })).toBeDisabled();
    await page.goto("/#/inventario");
    await expect(page.locator('tr[data-recurso="REC-005"]')).toContainText("0 und.");
  });
});
