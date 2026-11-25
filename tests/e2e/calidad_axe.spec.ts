import { test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import { entrar, expect } from "./ayuda";

const RUTAS = ["tablero", "reportes", "inventario", "asignacion", "coordinacion", "mapa", "campo", "instituciones", "historial", "usuarios", "calidad"];

// CAL-01 · Accesibilidad WCAG 2.1 AA con axe-core (Ítem 9.5). Se ejecuta en GitHub Actions.
test("CAL-01 Accesibilidad WCAG 2.1 AA con axe-core en el inicio de sesión y las 11 pantallas", async ({ page }) => {
  const filas: { pantalla: string; violaciones: number; criticas: number; detalle: string[] }[] = [];
  const auditar = async (pantalla: string) => {
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    filas.push({ pantalla, violaciones: r.violations.length, criticas: r.violations.filter((v) => v.impact === "critical").length, detalle: r.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length} nodos)`) });
  };
  await page.goto("/"); await auditar("login");
  await entrar(page, "admin@sismoalert.pe");
  await expect(page.locator("#titulo-pagina")).toBeVisible();
  for (const r of RUTAS) { await page.goto("/#/" + r); await page.locator("#titulo-pagina").waitFor(); await page.waitForTimeout(300); await auditar(r); }
  fs.mkdirSync("reports", { recursive: true });
  fs.writeFileSync("reports/axe.json", JSON.stringify(filas, null, 1));
  const criticas = filas.reduce((a, f) => a + f.criticas, 0);
  expect(criticas, JSON.stringify(filas.filter((f) => f.violaciones), null, 1)).toBe(0);
});
