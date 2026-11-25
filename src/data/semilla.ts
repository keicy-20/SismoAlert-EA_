// Datos de demostración (ficticios) del distrito de El Agustino
import type { Estado, Solicitud, Reporte, Tarea, Historial, Movimiento } from "./tipos";
import type { Prioridad, EstadoSolicitud } from "../domain/reportes";

export const CLAVE_DEMO = "Sismo2026!";
export const HASH_PENDIENTE = "pendiente";
const H = 3600 * 1000;

/** Centro aproximado de cada sector (referencial). */
export const CENTRO_SECTOR: Record<string, [number, number]> = {
  "Cerro El Agustino": [-12.0455, -77.0005],
  "7 de Octubre": [-12.0418, -77.0062],
  "Catalina Huanca": [-12.0512, -76.9915],
  "Santa Isabel": [-12.0392, -76.9888],
  "Villa Hermosa": [-12.0368, -76.9985],
  "Ancieta Alta": [-12.0478, -77.0118],
  "San Pedro": [-12.0552, -77.0008],
};

/** Límite aproximado del distrito (polígono referencial, no oficial). */
export const LIMITE_DISTRITO: [number, number][] = [
  [-12.0300, -77.0200], [-12.0310, -76.9850], [-12.0360, -76.9720], [-12.0520, -76.9700],
  [-12.0630, -76.9800], [-12.0660, -77.0000], [-12.0600, -77.0180], [-12.0450, -77.0240],
];

export function semilla(): Estado {
  const ahora = Date.now();
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  const datosRep: [string, string, string, number, number, number, number, string, string][] = [
    // id, tipo, sector, dLat, dLng, afectados, horasAtrás, descripción, registrado por
    ["REP-0001", "Colapso de vivienda", "Cerro El Agustino", 0.0004, 0.0003, 2, 4.5, "Vivienda de adobe colapsada en Jr. Los Incas; vecinos reportan dos personas atrapadas.", "campo@sismoalert.pe"],
    ["REP-0002", "Falta de agua", "Ancieta Alta", 0.0002, -0.0004, 140, 4.2, "Unas 35 familias sin abastecimiento desde el sismo; tanque comunal dañado.", "campo@sismoalert.pe"],
    ["REP-0003", "Heridos", "Catalina Huanca", -0.0003, 0.0005, 6, 4.0, "Heridos leves reunidos en la losa deportiva; requieren atención y evaluación.", "coordinador@sismoalert.pe"],
    ["REP-0004", "Familias sin techo", "7 de Octubre", 0.0006, 0.0002, 48, 3.7, "Doce familias sin vivienda habitable; requieren frazadas y carpas.", "campo@sismoalert.pe"],
    ["REP-0005", "Daño en infraestructura", "Catalina Huanca", 0.0012, -0.0010, 0, 3.3, "Muro de contención agrietado sobre pasaje; riesgo de caída.", "coordinador@sismoalert.pe"],
    ["REP-0006", "Familias sin techo", "Santa Isabel", -0.0005, -0.0003, 60, 2.9, "Albergue temporal en el colegio requiere alimentos para 60 personas.", "coordinador@sismoalert.pe"],
    ["REP-0007", "Falta de agua", "Villa Hermosa", 0.0003, 0.0006, 18, 2.4, "Adultos mayores requieren kits de higiene y agua.", "campo@sismoalert.pe"],
    ["REP-0008", "Deslizamiento en ladera", "San Pedro", -0.0004, 0.0002, 5, 1.2, "Caída de rocas en ladera alta; viviendas con fisuras, requiere inspección.", "campo@sismoalert.pe"],
  ];
  const reportes: Reporte[] = datosRep.map(([id, tipo, sector, dl, dg, af, h, desc, por], i) => {
    const c = CENTRO_SECTOR[sector];
    return { id, uuid: uuid(i + 1), tipo, descripcion: desc, sector, lat: +(c[0] + dl).toFixed(6), lng: +(c[1] + dg).toFixed(6), afectados: af, origen: por.startsWith("campo") ? "pwa" : "web", registradoPor: por, creada: ahora - h * H,
      contacto: i % 2 === 0 ? { nombre: ["Rosa Huamán", "Pedro Quispe", "Lucía Torres", "Carlos Rojas"][i / 2], telefono: ["987 145 220", "954 330 871", "912 708 456", "976 221 093"][i / 2] } : undefined };
  });

  const datosSol: [string, string, string, Prioridad | null, EstadoSolicitud, string | undefined][] = [
    ["SOL-0001", "REP-0001", "rescate", "alta", "en proceso", "INS-02"],
    ["SOL-0002", "REP-0002", "agua", "alta", "pendiente", undefined],
    ["SOL-0003", "REP-0003", "salud", "alta", "en proceso", "INS-03"],
    ["SOL-0004", "REP-0004", "abrigo", "media", "asignada", "INS-05"],
    ["SOL-0005", "REP-0005", "evaluación", "media", "asignada", "INS-01"],
    ["SOL-0006", "REP-0006", "alimentos", "media", "asignada", "INS-01"],
    ["SOL-0007", "REP-0007", "higiene", "baja", "atendida", "INS-06"],
    ["SOL-0008", "REP-0007", "agua", null, "pendiente", undefined],
    ["SOL-0009", "REP-0008", "evaluación", null, "pendiente", undefined],
  ];
  const solicitudes: Solicitud[] = datosSol.map(([id, rep, nec, pr, est, ins]) => {
    const r = reportes.find((x) => x.id === rep)!;
    return { id, reporteId: rep, necesidad: nec, prioridad: pr, estado: est, sector: r.sector, lat: r.lat, lng: r.lng, afectados: r.afectados, descripcion: r.descripcion, creada: r.creada, modificada: r.creada + (est === "pendiente" ? 0 : 0.5 * H), institucionId: ins };
  });

  const tareas: Tarea[] = [
    { id: "T-0001", solicitudId: "SOL-0001", institucionId: "INS-02", responsable: "bomberos@sismoalert.pe", descripcion: "Rescate de personas atrapadas en vivienda colapsada", limite: ahora + 1 * H, estado: "en proceso", creada: ahora - 4.2 * H, modificada: ahora - 3.9 * H },
    { id: "T-0002", solicitudId: "SOL-0003", institucionId: "INS-03", responsable: "salud@sismoalert.pe", descripcion: "Atención de heridos leves en losa deportiva", limite: ahora + 2 * H, estado: "en proceso", creada: ahora - 3.8 * H, modificada: ahora - 3.5 * H },
    { id: "T-0003", solicitudId: "SOL-0004", institucionId: "INS-05", responsable: "caritas@sismoalert.pe", descripcion: "Distribuir frazadas y carpas a 12 familias", limite: ahora + 6 * H, estado: "asignada", creada: ahora - 3.2 * H, modificada: ahora - 3.2 * H },
    { id: "T-0004", solicitudId: "SOL-0006", institucionId: "INS-01", responsable: "almacen@sismoalert.pe", descripcion: "Abastecer albergue temporal del colegio", limite: ahora + 4 * H, estado: "asignada", creada: ahora - 2.5 * H, modificada: ahora - 2.5 * H },
    { id: "T-0006", solicitudId: "SOL-0005", institucionId: "INS-01", responsable: "campo@sismoalert.pe", descripcion: "Evaluar muro de contención agrietado", limite: ahora + 5 * H, estado: "asignada", creada: ahora - 3 * H, modificada: ahora - 3 * H },
    { id: "T-0005", solicitudId: "SOL-0007", institucionId: "INS-06", responsable: "cruzroja@sismoalert.pe", descripcion: "Entregar kits de higiene a adultos mayores", limite: ahora - 0.5 * H, estado: "atendida", evidencia: "Se entregaron 18 kits de higiene; acta firmada por la junta vecinal.", creada: ahora - 2.2 * H, modificada: ahora - 1 * H },
  ];

  const historial: Historial[] = [];
  const hist = (ts: number, usuario: string, accion: string, entidad: string, registro: string, detalle: string, dispositivo = "web") => historial.push({ id: `H-${String(historial.length + 1).padStart(5, "0")}`, ts, usuario, accion, entidad, registro, detalle, dispositivo });
  for (const r of reportes) hist(r.creada, r.registradoPor, "registrar reporte", "reporte", r.id, `${r.tipo} · ${r.sector}`, r.origen === "pwa" ? "PWA-DEMO" : "web");
  for (const s of solicitudes) if (s.prioridad) hist(s.creada + 0.1 * H, "coordinador@sismoalert.pe", "clasificar solicitud", "solicitud", s.id, `${s.necesidad} · prioridad ${s.prioridad}`);
  for (const t of tareas) { hist(t.creada, "coordinador@sismoalert.pe", "asignar tarea", "solicitud", t.solicitudId, `${t.id} a ${t.institucionId}`); if (t.estado !== "asignada") hist(t.modificada, t.responsable, "cambiar estado", "solicitud", t.solicitudId, `${t.id}: asignada → ${t.estado}`); }

  const recursos = [
    { id: "REC-001", nombre: "Agua de mesa 2,5 L", categoria: "Agua", unidad: "bid.", almacenId: "ALM-1", stock: 140, minimo: 300 },
    { id: "REC-002", nombre: "Raciones alimentarias", categoria: "Alimentos", unidad: "rac.", almacenId: "ALM-1", stock: 820, minimo: 500 },
    { id: "REC-003", nombre: "Frazadas de polar", categoria: "Abrigo", unidad: "und.", almacenId: "ALM-2", stock: 85, minimo: 150 },
    { id: "REC-004", nombre: "Kits de higiene familiar", categoria: "Higiene", unidad: "kits", almacenId: "ALM-1", stock: 60, minimo: 100 },
    { id: "REC-005", nombre: "Carpas familiares", categoria: "Techo", unidad: "und.", almacenId: "ALM-2", stock: 12, minimo: 20 },
    { id: "REC-006", nombre: "Botiquines de primeros auxilios", categoria: "Salud", unidad: "und.", almacenId: "ALM-1", stock: 48, minimo: 30 },
    { id: "REC-007", nombre: "Linternas con pilas", categoria: "Equipos", unidad: "und.", almacenId: "ALM-1", stock: 95, minimo: 40 },
    { id: "REC-008", nombre: "Colchonetas", categoria: "Abrigo", unidad: "und.", almacenId: "ALM-2", stock: 70, minimo: 60 },
  ];
  const movimientos: Movimiento[] = [
    { id: "MOV-0001", recursoId: "REC-002", tipo: "ingreso", cantidad: 300, stockResultante: 820, motivo: "Donación recibida (lote demo)", usuario: "almacen@sismoalert.pe", ts: ahora - 3 * H },
    { id: "MOV-0002", recursoId: "REC-003", tipo: "salida", cantidad: 40, stockResultante: 85, motivo: "Despacho a SOL-0004 (OS-0001)", usuario: "almacen@sismoalert.pe", ts: ahora - 3.1 * H },
    { id: "MOV-0003", recursoId: "REC-005", tipo: "ajuste", cantidad: -2, stockResultante: 12, motivo: "Conteo físico", usuario: "almacen@sismoalert.pe", ts: ahora - 2.8 * H },
    { id: "MOV-0004", recursoId: "REC-004", tipo: "salida", cantidad: 18, stockResultante: 60, motivo: "Despacho a SOL-0007 (OS-0002)", usuario: "almacen@sismoalert.pe", ts: ahora - 2.1 * H },
  ];

  return {
    version: 1,
    usuarios: [
      { id: "U01", nombre: "Ana Salazar", correo: "admin@sismoalert.pe", rol: "admin", activo: true, hash: HASH_PENDIENTE },
      { id: "U02", nombre: "María Rojas", correo: "coordinador@sismoalert.pe", rol: "coordinador", institucionId: "INS-01", activo: true, hash: HASH_PENDIENTE },
      { id: "U03", nombre: "Luis Huamán", correo: "almacen@sismoalert.pe", rol: "almacen", institucionId: "INS-01", activo: true, hash: HASH_PENDIENTE },
      { id: "U04", nombre: "Cap. Jorge Paredes", correo: "bomberos@sismoalert.pe", rol: "institucion", institucionId: "INS-02", activo: true, hash: HASH_PENDIENTE },
      { id: "U05", nombre: "Dra. Elena Campos", correo: "salud@sismoalert.pe", rol: "institucion", institucionId: "INS-03", activo: true, hash: HASH_PENDIENTE },
      { id: "U06", nombre: "José Quispe", correo: "campo@sismoalert.pe", rol: "campo", institucionId: "INS-01", activo: true, hash: HASH_PENDIENTE },
      { id: "U07", nombre: "Rocío Vargas", correo: "supervisor@sismoalert.pe", rol: "supervisor", institucionId: "INS-01", activo: true, hash: HASH_PENDIENTE },
      { id: "U08", nombre: "Consulta pública interna", correo: "consulta@sismoalert.pe", rol: "consulta", activo: true, hash: HASH_PENDIENTE },
      { id: "U09", nombre: "Hna. Teresa Lozano", correo: "caritas@sismoalert.pe", rol: "institucion", institucionId: "INS-05", activo: true, hash: HASH_PENDIENTE },
      { id: "U10", nombre: "Miguel Ángel Soto", correo: "cruzroja@sismoalert.pe", rol: "institucion", institucionId: "INS-06", activo: true, hash: HASH_PENDIENTE },
    ],
    instituciones: [
      { id: "INS-01", nombre: "Municipalidad de El Agustino – Subgerencia GRD", tipo: "Gobierno local", enlace: { nombre: "María Rojas", telefono: "01 385 0000 (demo)" }, activa: true },
      { id: "INS-02", nombre: "Compañía de Bomberos (CGBVP)", tipo: "Primera respuesta", enlace: { nombre: "Cap. Jorge Paredes", telefono: "116 (demo)" }, activa: true },
      { id: "INS-03", nombre: "Centro de Salud El Agustino (MINSA)", tipo: "Salud", enlace: { nombre: "Dra. Elena Campos", telefono: "999 000 003 (demo)" }, activa: true },
      { id: "INS-04", nombre: "Comisaría El Agustino (PNP)", tipo: "Seguridad", enlace: { nombre: "Comisario de turno", telefono: "105 (demo)" }, activa: true },
      { id: "INS-05", nombre: "Cáritas Lima", tipo: "Organización humanitaria", enlace: { nombre: "Hna. Teresa Lozano", telefono: "999 000 005 (demo)" }, activa: true },
      { id: "INS-06", nombre: "Cruz Roja Peruana", tipo: "Organización humanitaria", enlace: { nombre: "Miguel Ángel Soto", telefono: "999 000 006 (demo)" }, activa: true },
    ],
    almacenes: [
      { id: "ALM-1", nombre: "Almacén municipal", lat: -12.0490, lng: -76.9960 },
      { id: "ALM-2", nombre: "Punto de distribución 2", lat: -12.0400, lng: -76.9930 },
    ],
    recursos, movimientos, reportes, solicitudes, tareas, historial,
    ordenes: [
      { id: "OS-0001", solicitudId: "SOL-0004", institucionId: "INS-05", responsable: "Luis Huamán", lineas: [{ recursoId: "REC-003", nombre: "Frazadas de polar", cantidad: 40, unidad: "und." }], ts: ahora - 3.1 * H, entrega: "Hoy, en el día", usuario: "coordinador@sismoalert.pe" },
      { id: "OS-0002", solicitudId: "SOL-0007", institucionId: "INS-06", responsable: "Luis Huamán", lineas: [{ recursoId: "REC-004", nombre: "Kits de higiene familiar", cantidad: 18, unidad: "kits" }], ts: ahora - 2.1 * H, entrega: "Hoy, en el día", usuario: "coordinador@sismoalert.pe" },
    ],
    syncLog: [
      { id: "SY-0001", ts: ahora - 4.5 * H + 600000, uuid: uuid(1), usuario: "campo@sismoalert.pe", dispositivo: "PWA-DEMO", resultado: "creado", intento: 1, codigo: "REP-0001" },
      { id: "SY-0002", ts: ahora - 4.2 * H + 600000, uuid: uuid(2), usuario: "campo@sismoalert.pe", dispositivo: "PWA-DEMO", resultado: "creado", intento: 1, codigo: "REP-0002" },
    ],
    sismos: {
      consultado: ahora - 0.75 * H,
      lista: [
        { id: "SIS-1", ts: ahora - 5 * H, magnitud: 6.1, profundidadKm: 45, referencia: "22 km al SO de Callao (escenario de demostración)", lat: -12.18, lng: -77.30 },
        { id: "SIS-2", ts: ahora - 3 * H, magnitud: 4.6, profundidadKm: 48, referencia: "18 km al SO de Callao (réplica, demostración)", lat: -12.16, lng: -77.25 },
        { id: "SIS-3", ts: ahora - 1.5 * H, magnitud: 4.1, profundidadKm: 52, referencia: "30 km al O de Chilca (demostración)", lat: -12.52, lng: -76.98 },
      ],
    },
    recibidos: { [uuid(1)]: "REP-0001", [uuid(2)]: "REP-0002" },
    intentos: {},
    ajustes: { altoContraste: false, textoGrande: false, servidorCaido: false },
  };
}
