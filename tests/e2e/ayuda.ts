import { expect, type Page, type TestInfo } from "@playwright/test";
import fs from "node:fs";

export const CLAVE = "Sismo2026!";

export async function entrar(page: Page, correo: string, clave = CLAVE) {
  await page.goto("/");
  await page.getByLabel("Correo institucional").fill(correo);
  await page.getByLabel("Contraseña").fill(clave);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

export async function sesion(page: Page, correo: string, ruta: string) {
  await entrar(page, correo);
  await expect(page.locator("#titulo-pagina")).toBeVisible();
  await page.goto(`/#/${ruta}`);
}

/** Guarda la captura de evidencia con el código del escenario (reports/evidencias/HU01-E01.png). */
export async function evidencia(page: Page, info: TestInfo) {
  const codigo = info.title.split(" ")[0].replace(/^AT-/, "");
  fs.mkdirSync("reports/evidencias", { recursive: true });
  await page.screenshot({ path: `reports/evidencias/${codigo}.png` });
}

/** Registra una medición para el informe (reports/medidas.jsonl). */
export function medir(info: TestInfo, metrica: string, valor: number, unidad: string) {
  fs.mkdirSync("reports", { recursive: true });
  fs.appendFileSync("reports/medidas.jsonl", JSON.stringify({ prueba: info.title, metrica, valor, unidad, fecha: new Date().toISOString() }) + "\n");
}

export { expect };
