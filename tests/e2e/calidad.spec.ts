import { test } from "@playwright/test";
import { entrar, medir, expect, evidencia } from "./ayuda";

// CAL-02 · Métricas de rendimiento del Ítem 11 (MR1 y MR2), medidas en el navegador
test("CAL-02 Rendimiento medido en la aplicación (carga inicial y operaciones)", async ({ page }, info) => {
  // MR1 · carga inicial de la aplicación (Navigation Timing API)
  const cargas: number[] = [];
  for (let i = 0; i < 5; i++) {
    await page.goto("/?r=" + i);
    await page.getByRole("button", { name: "Ingresar" }).waitFor();
    cargas.push(await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming; return n.domContentLoadedEventEnd - n.startTime; }));
  }
  medir(info, "MR1 carga inicial (máximo de 5)", Math.round(Math.max(...cargas)), "ms");

  // MR2 · cambio de pantalla y filtrado de 5 000 solicitudes
  await entrar(page, "admin@sismoalert.pe");
  await expect(page.locator("#titulo-pagina")).toBeVisible();
  const t0 = Date.now();
  await page.getByRole("navigation").getByRole("link", { name: "Reportes y solicitudes" }).click();
  await expect(page.locator("#titulo-pagina")).toHaveText("Reportes y solicitudes de ayuda");
  medir(info, "MR2 cambiar de pantalla", Date.now() - t0, "ms");

  await page.goto("/#/calidad");
  await page.getByRole("button", { name: "Ejecutar medición" }).click();
  const p95 = await page.locator(".kpi", { hasText: "P95 filtrar y ordenar" }).locator(".v").textContent();
  const valor = Number(p95!.replace(/[^\d,]/g, "").replace(",", "."));
  medir(info, "MR2 P95 filtrar y ordenar 5 000 solicitudes", valor, "ms");
  await evidencia(page, info);
  expect(valor).toBeLessThan(2000);
  expect(Math.max(...cargas)).toBeLessThan(3000);
});
