import { useState } from "react";
import { Pagina, Kpi, Mensajes, useEstado, nf, fh, descargar } from "../ui/comunes";
import { actualizar, reiniciarDemo } from "../data/store";
import { supabaseActivo, reiniciarDemoBD } from "../data/supabase";
import { cambiarUsuario } from "../data/api";
import { NOMBRE_ROL, PERMISOS, hashClave, type Rol } from "../domain/seguridad";
import { filtrar, ordenarBandeja, aCSV } from "../domain/reportes";
import { percentil } from "../domain/indicadores";
import { CLAVE_DEMO } from "../data/semilla";
import type { Sesion } from "../ui/App";

// ---------- RQ15 · RQ23: Historial de operaciones ----------
export function Historial() {
  const e = useEstado();
  const [q, setQ] = useState("");
  const lista = e.historial.filter((h) => !q || `${h.usuario} ${h.accion} ${h.registro} ${h.detalle}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Pagina titulo="Historial de operaciones" hu="HU09 · RQ15 · RQ23" sub="Auditoría: quién hizo qué, sobre qué registro, cuándo y desde qué dispositivo."
      acciones={<button className="btn sec" onClick={() => descargar("historial.csv", aCSV(["Fecha", "Usuario", "Acción", "Registro", "Detalle", "Dispositivo"], lista.map((h) => [fh(h.ts), h.usuario, h.accion, h.registro, h.detalle, h.dispositivo])))}>Exportar CSV</button>}>
      <div className="tarjeta" style={{ marginBottom: 12 }}><label htmlFor="h-q">Buscar</label><input id="h-q" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Usuario, acción o código (SOL-0002, REP-0001…)" /></div>
      <div className="tarjeta" style={{ padding: 0 }}><div className="tabla-scroll"><table aria-label="Historial"><thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Registro</th><th>Detalle</th><th>Dispositivo</th></tr></thead>
        <tbody>{lista.slice(0, 120).map((h) => <tr key={h.id}><td>{fh(h.ts)}</td><td>{h.usuario}</td><td>{h.accion}</td><td><b>{h.registro}</b></td><td>{h.detalle}</td><td>{h.dispositivo}</td></tr>)}</tbody></table></div>
        <p className="sub" style={{ padding: 12 }}>{lista.length} operaciones registradas{lista.length > 120 ? " (se muestran las 120 más recientes)" : ""}.</p></div>
    </Pagina>
  );
}

// ---------- HU13: Usuarios y roles ----------
export function Usuarios({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const [msg, setMsg] = useState<string | null>(null);
  const roles = Object.keys(PERMISOS) as Rol[];
  return (
    <Pagina titulo="Usuarios y roles" hu="HU13" sub="Siete perfiles con permisos diferenciados. Las contraseñas se guardan cifradas (hash) y las cuentas se bloquean 15 minutos tras 5 intentos fallidos.">
      <Mensajes ok={msg} />
      <div className="rejilla c21">
        <div className="tarjeta" style={{ padding: 0 }}><div className="tabla-scroll"><table aria-label="Usuarios"><thead><tr><th>Usuario</th><th>Rol</th><th>Institución</th><th>Estado</th><th>Intentos</th><th /></tr></thead>
          <tbody>{e.usuarios.map((u) => { const it = e.intentos[u.correo]; const bloq = it?.bloqueadoHasta && it.bloqueadoHasta > Date.now(); return <tr key={u.id}><td><b>{u.nombre}</b><br /><span className="sub">{u.correo}</span></td><td>{NOMBRE_ROL[u.rol]}</td><td>{e.instituciones.find((i) => i.id === u.institucionId)?.nombre ?? "—"}</td>
            <td>{bloq ? <span className="chip critico">Bloqueado</span> : u.activo ? <span className="chip ok">Activo</span> : <span className="chip sin">Inactivo</span>}</td><td>{it?.fallidos ?? 0}</td>
            <td>{u.correo !== sesion.correo && <button className="btn sec chico" onClick={() => { cambiarUsuario(u.id, { activo: !u.activo }, sesion.correo, sesion.rol); setMsg(`${u.correo}: ${u.activo ? "desactivado" : "activado"}.`); }}>{u.activo ? "Desactivar" : "Activar"}</button>}{bloq && <button className="btn sec chico" onClick={() => { actualizar((x) => { delete x.intentos[u.correo]; }); setMsg(`${u.correo}: desbloqueado.`); }}>Desbloquear</button>}</td></tr>; })}</tbody></table></div></div>
        <div className="tarjeta"><h2>Matriz de permisos</h2><table aria-label="Permisos por rol"><thead><tr><th>Rol</th><th>Módulos</th></tr></thead><tbody>{roles.map((r) => <tr key={r}><td><b>{NOMBRE_ROL[r]}</b></td><td style={{ fontSize: ".8rem" }}>{PERMISOS[r].join(", ")}</td></tr>)}</tbody></table>
          <button className="btn peligro" style={{ marginTop: 12 }} onClick={async () => { if (confirm("¿Restablecer los datos de demostración? Se perderán los cambios.")) { if (supabaseActivo) { const err = await reiniciarDemoBD(); setMsg(err ? `No se pudo restablecer: ${err}` : "Datos de demostración restablecidos en la base de datos."); } else { reiniciarDemo(await hashClave(CLAVE_DEMO)); setMsg("Datos de demostración restablecidos."); } } }}>Restablecer datos de demostración</button></div>
      </div>
    </Pagina>
  );
}

// ---------- HU14 · HU15: Rendimiento y accesibilidad ----------
export function Calidad() {
  const e = useEstado();
  const [res, setRes] = useState<{ p95: number; prom: number; n: number; carga: number } | null>(null);
  const medir = () => {
    const base = e.solicitudes;
    const datos = Array.from({ length: 5000 }, (_, i) => ({ ...base[i % base.length], id: `SIM-${i}`, creada: Date.now() - i * 60000, estado: (["pendiente", "asignada", "en proceso", "atendida"] as const)[i % 4], prioridad: (["alta", "media", "baja", null] as const)[i % 4] }));
    const tiempos: number[] = [];
    for (let k = 0; k < 30; k++) { const t0 = performance.now(); ordenarBandeja(filtrar(datos, { estado: k % 2 ? "pendiente" : undefined, prioridad: k % 3 ? "alta" : undefined, texto: k % 5 ? "" : "agua" })); tiempos.push(performance.now() - t0); }
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    setRes({ p95: percentil(tiempos, 95), prom: tiempos.reduce((a, b) => a + b, 0) / tiempos.length, n: datos.length, carga: nav ? nav.domContentLoadedEventEnd - nav.startTime : 0 });
  };
  return (
    <Pagina titulo="Rendimiento y accesibilidad" hu="HU14 · HU15" sub="Medición en el navegador del usuario y ajustes de accesibilidad.">
      <div className="rejilla c2">
        <div className="tarjeta"><h2>Prueba de rendimiento en este dispositivo</h2>
          <p className="sub">Genera 5 000 solicitudes simuladas y mide 30 veces el tiempo de filtrar y ordenar la bandeja (meta HU14: P95 &lt; 2 000 ms).</p>
          <button className="btn" onClick={medir}>Ejecutar medición</button>
          {res && <div className="rejilla c2" style={{ marginTop: 12 }} aria-live="polite">
            <Kpi etiqueta="P95 filtrar y ordenar (5 000 reg.)" valor={`${nf(res.p95, 1)} ms`} detalle={res.p95 < 2000 ? "Cumple la meta (< 2 000 ms)" : "No cumple"} color={res.p95 < 2000 ? "#1d7a43" : "#c0321f"} />
            <Kpi etiqueta="Promedio" valor={`${nf(res.prom, 1)} ms`} detalle={`${res.n} registros · 30 mediciones`} />
            <Kpi etiqueta="Carga inicial (DOMContentLoaded)" valor={`${nf(res.carga, 0)} ms`} detalle="Navigation Timing API" />
            <Kpi etiqueta="Registros en el sistema" valor={String(e.solicitudes.length)} detalle={`${e.historial.length} operaciones en historial`} />
          </div>}
        </div>
        <div className="tarjeta"><h2>Ajustes de accesibilidad</h2>
          <label style={{ display: "flex", gap: 10, alignItems: "center", fontWeight: "normal" }}><input type="checkbox" checked={e.ajustes.altoContraste} onChange={(ev) => actualizar((x) => { x.ajustes.altoContraste = ev.target.checked; })} />Alto contraste</label>
          <label style={{ display: "flex", gap: 10, alignItems: "center", fontWeight: "normal" }}><input type="checkbox" checked={e.ajustes.textoGrande} onChange={(ev) => actualizar((x) => { x.ajustes.textoGrande = ev.target.checked; })} />Texto grande</label>
          <h3 style={{ marginTop: 14 }}>Principios aplicados</h3>
          <ul style={{ fontSize: ".9rem" }}><li>Prioridad y estado con color <b>y</b> texto (no solo color).</li><li>Botones y campos de al menos 44 px de alto.</li><li>Etiquetas en todos los campos, mensajes de error junto al campo y en regiones <code>aria-live</code>.</li><li>Navegación completa con teclado y enlace «Saltar al contenido».</li><li>Diseño adaptable: la PWA funciona desde 360 px de ancho.</li></ul>
        </div>
      </div>
    </Pagina>
  );
}

export function Acerca() {
  const pantallas: [string, string, string][] = [["Inicio de sesión", "HU13", "Todos"], ["Panel de control", "Vista general", "Coordinador, almacén, supervisor, consulta, admin"], ["Reportes y solicitudes", "HU01, HU02, HU03", "Coordinador, supervisor, admin"], ["Inventario", "HU04, HU05", "Almacén, coordinador, supervisor, admin"], ["Asignación de recursos", "HU06", "Coordinador, admin (almacén consulta)"], ["Coordinación multiagencia", "HU08, HU09", "Coordinador, instituciones, supervisor, admin"], ["Mapa y trazabilidad", "HU10, HU09", "Todos excepto campo"], ["App de campo (PWA)", "HU11, HU12", "Personal de campo, admin"], ["Instituciones", "HU07", "Admin (coordinador consulta)"], ["Historial de operaciones", "RQ15, RQ23", "Coordinador, supervisor, admin"], ["Usuarios y roles", "HU13", "Admin"], ["Rendimiento y accesibilidad", "HU14, HU15", "Todos"]];
  return (
    <main className="contenido" style={{ maxWidth: 1000, margin: "0 auto" }}>
      <a href="#/tablero">← Volver</a>
      <h1 style={{ marginTop: 10 }}>Acerca del prototipo SismoAlert EA</h1>
      <p className="sub">Prototipo funcional del proyecto «Diseño de un sistema web y móvil para la coordinación y trazabilidad de la respuesta logística multiagencia ante sismos en el distrito de El Agustino, Lima» — Taller de Proyectos 2, Universidad Continental. Equipo: Keicy Carla Carhuas Huayhua y Julio César Guillermo Colca.</p>
      <div className="aviso alerta">Todos los datos son ficticios. El prototipo simula el servidor en el navegador (localStorage) y la cola del celular en IndexedDB; en producción se reemplazan por la API REST en PHP 8.4 y MySQL 8.4.</div>
      <h2>Cuentas de demostración (contraseña <code>{CLAVE_DEMO}</code>)</h2>
      <table><thead><tr><th>Correo</th><th>Rol</th></tr></thead><tbody>{[["coordinador@sismoalert.pe", "coordinador"], ["almacen@sismoalert.pe", "almacen"], ["bomberos@sismoalert.pe", "institucion"], ["salud@sismoalert.pe", "institucion"], ["campo@sismoalert.pe", "campo"], ["admin@sismoalert.pe", "admin"], ["supervisor@sismoalert.pe", "supervisor"], ["consulta@sismoalert.pe", "consulta"]].map(([c, r]) => <tr key={c}><td>{c}</td><td>{NOMBRE_ROL[r as Rol]}</td></tr>)}</tbody></table>
      <h2 style={{ marginTop: 18 }}>Mapa de pantallas</h2>
      <table><thead><tr><th>Pantalla</th><th>Historias de usuario</th><th>Roles</th></tr></thead><tbody>{pantallas.map(([a, b, c]) => <tr key={a}><td>{a}</td><td>{b}</td><td>{c}</td></tr>)}</tbody></table>
    </main>
  );
}

export function Denegado() {
  return <section><h1 id="titulo-pagina" tabIndex={-1}>Acceso denegado</h1><div className="aviso mal" role="alert">Su rol no tiene permiso para ver esta pantalla (HTTP 403). Use el menú para ir a los módulos disponibles.</div></section>;
}
