import { describe, it, expect } from "vitest";
import { puedeVer, puedeEditar, registrarIntento, estaBloqueado, contactoVisible, MAX_INTENTOS } from "./seguridad";
import { validarReporte, distanciaMetros, posiblesDuplicados, prioridadSugerida, ordenarBandeja, filtrar, paginar, aCSV, dentroDelDistrito, type EstadoSolicitud, type Prioridad } from "./reportes";
import { validarRecurso, aplicarMovimiento, nivelStock, cruzaMinimo, validarAsignacion } from "./inventario";
import { puedeTransitar, validarTransicion } from "./estados";
import { nuevoUUID, esUUID, esperaReintento, porEnviar, procesarLote, aplicarResultado, resolverConflicto, MAX_INTENTOS_AUTO, type RegistroLocal } from "./sync";
import { tasaDuplicados, trazabilidad, tasaSync, percentil, pct, semaforoMeta } from "./indicadores";

const H = 3600000;
const T0 = Date.UTC(2026, 10, 25, 15, 0);

describe("HU13 · Seguridad y control de acceso", () => {
  it("cada rol solo ve sus módulos", () => {
    expect(puedeVer("admin", "usuarios")).toBe(true);
    expect(puedeVer("coordinador", "usuarios")).toBe(false);
    expect(puedeVer("campo", "campo")).toBe(true);
    expect(puedeVer("campo", "asignacion")).toBe(false);
    expect(puedeVer("consulta", "asignacion")).toBe(false);
  });
  it("supervisor y consulta no pueden modificar datos", () => {
    expect(puedeEditar("supervisor", "reportes")).toBe(false);
    expect(puedeEditar("consulta", "inventario")).toBe(false);
    expect(puedeEditar("almacen", "inventario")).toBe(true);
    expect(puedeEditar("coordinador", "asignacion")).toBe(true);
  });
  it("bloquea 15 minutos tras 5 intentos fallidos", () => {
    let e = { fallidos: 0, bloqueadoHasta: null as number | null };
    for (let i = 0; i < MAX_INTENTOS - 1; i++) e = registrarIntento(e, false, T0);
    expect(estaBloqueado(e, T0)).toBe(false);
    e = registrarIntento(e, false, T0);
    expect(estaBloqueado(e, T0 + 60000)).toBe(true);
    expect(estaBloqueado(e, T0 + 16 * 60000)).toBe(false);
  });
  it("un intento correcto reinicia el contador; bloqueado ignora intentos", () => {
    const e = registrarIntento({ fallidos: 3, bloqueadoHasta: null }, true, T0);
    expect(e.fallidos).toBe(0);
    const b = { fallidos: 5, bloqueadoHasta: T0 + 60000 };
    expect(registrarIntento(b, true, T0)).toEqual(b);
  });
  it("oculta datos personales a roles sin necesidad de conocerlos (Ley 29733)", () => {
    expect(contactoVisible("consulta", { nombre: "Ana", telefono: "999" })?.telefono).toBe("Reservado");
    expect(contactoVisible("coordinador", { nombre: "Ana", telefono: "999" })?.telefono).toBe("999");
    expect(contactoVisible("coordinador", undefined)).toBeNull();
  });
});

describe("HU01 · Registro de reportes", () => {
  const ok = { tipo: "Colapso de vivienda", descripcion: "Vivienda colapsada en Jr. Los Incas", sector: "Catalina Huanca", lat: -12.05, lng: -76.99, afectados: 4, necesidades: ["rescate"] };
  it("acepta un reporte válido", () => { expect(validarReporte(ok)).toEqual([]); });
  it("rechaza campos obligatorios vacíos", () => {
    const e = validarReporte({ ...ok, tipo: "", descripcion: "corto", lat: null, necesidades: [] });
    expect(e).toHaveLength(4);
    expect(e[0]).toContain("tipo");
  });
  it("rechaza ubicaciones fuera de El Agustino y afectados negativos", () => {
    expect(validarReporte({ ...ok, lat: -12.12, lng: -77.03 })).toContain("La ubicación está fuera del distrito de El Agustino");
    expect(validarReporte({ ...ok, afectados: -1 }).length).toBe(1);
    expect(dentroDelDistrito(-12.045, -76.995)).toBe(true);
  });
});

describe("HU02 · Clasificación y duplicados", () => {
  it("distancia Haversine ≈ 111 m por 0,001° de latitud", () => {
    expect(distanciaMetros({ lat: -12.05, lng: -77 }, { lat: -12.051, lng: -77 })).toBeCloseTo(111.2, 0);
  });
  const base = [
    { id: "SOL-1", necesidad: "agua", lat: -12.0480, lng: -77.0120, creada: T0 - H, estado: "pendiente" as EstadoSolicitud },
    { id: "SOL-2", necesidad: "agua", lat: -12.0480, lng: -77.0120, creada: T0 - 5 * H, estado: "pendiente" as EstadoSolicitud },
    { id: "SOL-3", necesidad: "abrigo", lat: -12.0480, lng: -77.0120, creada: T0 - H, estado: "pendiente" as EstadoSolicitud },
    { id: "SOL-4", necesidad: "agua", lat: -12.0484, lng: -77.0120, creada: T0 - H, estado: "cerrada" as EstadoSolicitud },
  ];
  it("detecta duplicado: misma necesidad, ≤ 100 m y ≤ 2 h", () => {
    const d = posiblesDuplicados({ necesidad: "agua", lat: -12.0485, lng: -77.0121, creada: T0 }, base);
    expect(d.map((x) => x.id)).toEqual(["SOL-1"]);
  });
  it("no marca duplicado a más de 100 m", () => {
    expect(posiblesDuplicados({ necesidad: "agua", lat: -12.0500, lng: -77.0120, creada: T0 }, base)).toHaveLength(0);
  });
  it("sugiere prioridad según necesidad y afectados", () => {
    expect(prioridadSugerida("rescate", 1)).toBe("alta");
    expect(prioridadSugerida("abrigo", 60)).toBe("alta");
    expect(prioridadSugerida("agua", 3)).toBe("media");
    expect(prioridadSugerida("higiene", 12)).toBe("media");
    expect(prioridadSugerida("higiene", 2)).toBe("baja");
  });
  it("ordena la bandeja: pendientes de prioridad alta primero", () => {
    const l = [
      { id: "a", prioridad: "baja" as Prioridad, estado: "pendiente" as EstadoSolicitud, creada: 1 },
      { id: "b", prioridad: "alta" as Prioridad, estado: "asignada" as EstadoSolicitud, creada: 1 },
      { id: "c", prioridad: "alta" as Prioridad, estado: "pendiente" as EstadoSolicitud, creada: 5 },
      { id: "d", prioridad: null, estado: "pendiente" as EstadoSolicitud, creada: 9 },
      { id: "e", prioridad: "alta" as Prioridad, estado: "pendiente" as EstadoSolicitud, creada: 2 },
    ];
    expect(ordenarBandeja(l).map((x) => x.id)).toEqual(["d", "e", "c", "a", "b"]);
  });
});

describe("HU03 · Consulta, filtros y exportación", () => {
  const datos = Array.from({ length: 1000 }, (_, i) => ({ id: `SOL-${i}`, estado: i % 2 ? "pendiente" : "atendida", prioridad: (["alta", "media", "baja"] as const)[i % 3], sector: i % 5 ? "San Pedro" : "Santa Isabel", necesidad: "agua", creada: T0 + i, descripcion: "x" }));
  it("combina filtros", () => {
    const r = filtrar(datos, { estado: "pendiente", prioridad: "alta", sector: "Santa Isabel" });
    expect(r.every((x) => x.estado === "pendiente" && x.prioridad === "alta" && x.sector === "Santa Isabel")).toBe(true);
    expect(r.length).toBe(33);
  });
  it("pagina de 20 en 20", () => {
    const p = paginar(datos, 2);
    expect(p.items).toHaveLength(20);
    expect(p.items[0].id).toBe("SOL-20");
    expect(p.paginas).toBe(50);
    expect(paginar([], 1).paginas).toBe(1);
  });
  it("genera CSV con escape", () => {
    expect(aCSV(["a", "b"], [["x;y", 2]])).toBe('a;b\n"x;y";2');
  });
});

describe("HU04 · HU05 · Inventario", () => {
  it("valida recursos y evita duplicados por almacén", () => {
    const r = { nombre: "Agua de mesa 2,5 L", categoria: "Agua", unidad: "bidón", almacen: "ALM-1", stock: 10, minimo: 5 };
    expect(validarRecurso(r, [])).toEqual([]);
    expect(validarRecurso(r, [{ nombre: "agua de mesa 2,5 l", almacen: "ALM-1" }])).toContain("Ya existe un recurso con ese nombre en el almacén");
    expect(validarRecurso({ ...r, stock: -3 }, []).length).toBe(1);
  });
  it("aplica ingresos, salidas y ajustes sin permitir stock negativo", () => {
    expect(aplicarMovimiento(140, "salida", 60)).toBe(80);
    expect(aplicarMovimiento(140, "ingreso", 60)).toBe(200);
    expect(aplicarMovimiento(12, "ajuste", -2)).toBe(10);
    expect(() => aplicarMovimiento(10, "salida", 11)).toThrow("Stock insuficiente");
    expect(() => aplicarMovimiento(10, "ingreso", 0)).toThrow();
    expect(() => aplicarMovimiento(10, "salida", 1.5)).toThrow("entero");
  });
  it("clasifica el nivel y detecta el cruce del mínimo", () => {
    expect(nivelStock(140, 300)).toBe("crítico");
    expect(nivelStock(200, 300)).toBe("bajo mínimo");
    expect(nivelStock(820, 500)).toBe("disponible");
    expect(cruzaMinimo(310, 290, 300)).toBe(true);
    expect(cruzaMinimo(290, 250, 300)).toBe(false);
  });
});

describe("HU06 · Asignación de recursos", () => {
  const stock = { C: { nombre: "Carpas familiares", stock: 12, unidad: "und." }, A: { nombre: "Agua", stock: 140, unidad: "bid." } };
  it("bloquea 20 carpas cuando solo hay 12", () => {
    const e = validarAsignacion([{ recursoId: "C", cantidad: 20 }], stock);
    expect(e[0]).toContain("Stock insuficiente de Carpas familiares");
  });
  it("acepta cantidades disponibles y suma líneas repetidas", () => {
    expect(validarAsignacion([{ recursoId: "A", cantidad: 120 }, { recursoId: "C", cantidad: 6 }], stock)).toEqual([]);
    expect(validarAsignacion([{ recursoId: "C", cantidad: 7 }, { recursoId: "C", cantidad: 6 }], stock)).toHaveLength(1);
    expect(validarAsignacion([], stock)).toHaveLength(1);
  });
});

describe("HU09 · Estados de atención", () => {
  it("permite solo transiciones válidas", () => {
    expect(puedeTransitar("pendiente", "asignada")).toBe(true);
    expect(puedeTransitar("pendiente", "cerrada")).toBe(false);
    expect(puedeTransitar("cerrada", "pendiente")).toBe(false);
  });
  it("exige evidencia para marcar atendida", () => {
    expect(validarTransicion("en proceso", "atendida", "")).toHaveLength(1);
    expect(validarTransicion("en proceso", "atendida", "Se entregaron 120 bidones de agua")).toEqual([]);
    expect(validarTransicion("pendiente", "cerrada")[0]).toContain("no permitida");
  });
});

describe("HU11 · HU12 · Sincronización sin conexión", () => {
  const reg = (over: Partial<RegistroLocal> = {}): RegistroLocal => ({ uuid: nuevoUUID(), tipo: "reporte", datos: {}, creado: T0, modificado: T0, dispositivo: "PWA-1", estado: "pendiente", intentos: 0, proximoIntento: 0, ...over });
  it("genera UUID v4 válidos y únicos", () => {
    const a = nuevoUUID(), b = nuevoUUID();
    expect(esUUID(a)).toBe(true);
    expect(a === b).toBe(false);
    expect(esUUID("123")).toBe(false);
  });
  it("espera creciente entre reintentos con tope", () => {
    expect([1, 2, 3].map(esperaReintento)).toEqual([2000, 4000, 8000]);
    expect(esperaReintento(20)).toBe(60000);
  });
  it("selecciona solo pendientes listos para enviar", () => {
    const cola = [reg({ creado: 3 }), reg({ creado: 1 }), reg({ estado: "sincronizado" }), reg({ estado: "error", proximoIntento: T0 + 5000 }), reg({ estado: "error", intentos: MAX_INTENTOS_AUTO })];
    const p = porEnviar(cola, T0);
    expect(p).toHaveLength(2);
    expect(p[0].creado).toBe(1);
  });
  it("el servidor es idempotente: un UUID repetido no crea duplicados", () => {
    const recibidos: Record<string, string> = {};
    let n = 0;
    const crear = () => ({ ok: true as const, codigo: `REP-${++n}` });
    const u = nuevoUUID();
    const r1 = procesarLote([{ uuid: u, datos: {} }], recibidos, crear);
    const r2 = procesarLote([{ uuid: u, datos: {} }, { uuid: nuevoUUID(), datos: {} }], recibidos, crear);
    expect(r1[0]).toEqual({ uuid: u, resultado: "creado", codigo: "REP-1" });
    expect(r2[0].resultado).toBe("duplicado");
    expect(r2[0].codigo).toBe("REP-1");
    expect(n).toBe(2);
  });
  it("rechaza UUID inválido o datos inválidos", () => {
    const r = procesarLote([{ uuid: "malo", datos: 1 }, { uuid: nuevoUUID(), datos: 2 }], {}, () => ({ ok: false as const, motivo: "datos" }));
    expect(r.map((x) => x.resultado)).toEqual(["rechazado", "rechazado"]);
  });
  it("aplica resultados: éxito, sin respuesta (reintento) y rechazo", () => {
    const r = reg();
    expect(aplicarResultado(r, { uuid: r.uuid, resultado: "creado", codigo: "REP-9" }, T0).estado).toBe("sincronizado");
    const sinResp = aplicarResultado(r, undefined, T0);
    expect(sinResp.estado).toBe("error");
    expect(sinResp.proximoIntento).toBe(T0 + 2000);
    expect(aplicarResultado(r, { uuid: r.uuid, resultado: "rechazado", motivo: "x" }, T0).intentos).toBe(MAX_INTENTOS_AUTO);
  });
  it("conflicto: gana la modificación más reciente", () => {
    expect(resolverConflicto({ modificado: 5, v: "srv" }, { modificado: 9, v: "loc" }).v).toBe("loc");
    expect(resolverConflicto({ modificado: 9, v: "srv" }, { modificado: 5, v: "loc" }).v).toBe("srv");
  });
});

describe("Indicadores IG02–IG04 y OE3", () => {
  it("calcula porcentajes", () => {
    expect(pct(1, 3)).toBe(33.3);
    expect(pct(1, 0)).toBe(0);
    expect(tasaDuplicados([{}, {}, { duplicadaDe: "x" }, {}])).toBe(25);
  });
  it("trazabilidad: gestionadas con responsable e historial", () => {
    const s = [{ id: "S1", estado: "asignada", institucionId: "I1" }, { id: "S2", estado: "en proceso" }, { id: "S3", estado: "pendiente" }];
    expect(trazabilidad(s, [{ registro: "S1" }, { registro: "S2" }])).toBe(50);
  });
  it("sincronización al primer intento", () => {
    expect(tasaSync([{ resultado: "creado", intento: 1 }, { resultado: "creado", intento: 2 }, { resultado: "duplicado", intento: 1 }])).toBe(50);
  });
  it("percentil 95 y semáforo de metas", () => {
    const v = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(percentil(v, 95)).toBe(19);
    expect(() => percentil([], 95)).toThrow();
    expect(semaforoMeta(96, 95)).toBe("verde");
    expect(semaforoMeta(90, 95)).toBe("ambar");
    expect(semaforoMeta(4, 5, false)).toBe("verde");
    expect(semaforoMeta(9, 5, false)).toBe("rojo");
  });
});
