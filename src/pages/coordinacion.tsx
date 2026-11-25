import { useState } from "react";
import { Pagina, ChipPrioridad, ChipEstado, Campo, Mensajes, Modal, useEstado, fh, hora } from "../ui/comunes";
import { Mapa, LeyendaMapa, type Capas } from "../ui/Mapa";
import { crearTarea, cambiarEstado, guardarInstitucion } from "../data/api";
import { COLUMNAS, TRANSICIONES } from "../domain/estados";
import { puedeEditar } from "../domain/seguridad";
import type { EstadoSolicitud } from "../domain/reportes";
import type { Tarea } from "../data/tipos";
import type { Sesion } from "../ui/App";

// ---------- HU08 · HU09: Coordinación multiagencia ----------
export function Coordinacion({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const esCoord = sesion.rol === "coordinador" || sesion.rol === "admin";
  const puede = puedeEditar(sesion.rol, "coordinacion");
  const [filtroIns, setFiltroIns] = useState(sesion.rol === "institucion" ? sesion.institucionId ?? "" : "");
  const [nueva, setNueva] = useState(false);
  const [cambio, setCambio] = useState<{ t: Tarea; a: EstadoSolicitud } | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; errores?: string[] }>({});
  const tareas = e.tareas.filter((t) => !filtroIns || t.institucionId === filtroIns);
  const sinTarea = e.solicitudes.filter((s) => s.prioridad && s.estado !== "cerrada" && s.estado !== "atendida" && !e.tareas.some((t) => t.solicitudId === s.id && t.estado !== "atendida" && t.estado !== "cerrada"));
  const insNombre = (id: string) => e.instituciones.find((i) => i.id === id)?.nombre ?? id;
  const columnas: EstadoSolicitud[] = COLUMNAS.filter((c) => c !== "pendiente");
  const puedeMover = (t: Tarea) => puede && (esCoord || t.institucionId === sesion.institucionId);
  return (
    <Pagina titulo="Coordinación multiagencia" hu="HU08 · HU09" sub="Tareas por estado e institución responsable. Cada cambio de estado queda en la línea de tiempo con usuario y hora."
      acciones={esCoord ? <button className="btn" onClick={() => { setNueva(true); setMsg({}); }}>+ Nueva tarea</button> : undefined}>
      <div className="acciones" style={{ marginBottom: 12 }}>
        <div style={{ minWidth: 280 }}><Campo id="f-ins" etiqueta="Institución"><select id="f-ins" value={filtroIns} onChange={(ev) => setFiltroIns(ev.target.value)}><option value="">Todas</option>{e.instituciones.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}</select></Campo></div>
        {esCoord && <span className="aviso info" style={{ margin: 0 }}>{sinTarea.length} solicitud(es) clasificadas sin tarea asignada</span>}
      </div>
      <Mensajes ok={msg.ok} errores={msg.errores} />
      <div className="kanban">
        {columnas.map((c) => { const lista = tareas.filter((t) => t.estado === c); return (
          <div className="columna" key={c} data-columna={c}><h3><span>{c[0].toUpperCase() + c.slice(1)}</span><span className="sub" style={{ margin: 0 }}>{lista.length}</span></h3>
            {lista.map((t) => { const s = e.solicitudes.find((x) => x.id === t.solicitudId); const vencida = t.limite < Date.now() && t.estado !== "atendida"; return (
              <div className="ficha" key={t.id} data-tarea={t.id}>
                <div className="acciones" style={{ justifyContent: "space-between" }}><b>{t.id}</b>{s && <ChipPrioridad p={s.prioridad} />}</div>
                <div style={{ fontWeight: "bold", margin: "4px 0" }}>{t.descripcion}</div>
                <div className="sub" style={{ margin: 0, fontSize: ".78rem" }}>{t.solicitudId} · {s?.sector}<br />🏢 {insNombre(t.institucionId)}<br />👤 {t.responsable}<br />Límite: {fh(t.limite)} {vencida && <span className="chip critico">Vencida</span>}</div>
                {t.evidencia && <div className="sub" style={{ margin: "4px 0 0", fontSize: ".78rem" }}>Evidencia: {t.evidencia}</div>}
                {puedeMover(t) && TRANSICIONES[t.estado].filter((a) => a !== "pendiente").map((a) => <button key={a} className="btn sec chico" style={{ marginRight: 6 }} onClick={() => { setCambio({ t, a }); setMsg({}); }}>→ {a}</button>)}
              </div>); })}
          </div>); })}
      </div>
      <h2 style={{ marginTop: 18 }}>Carga por institución</h2>
      <div className="tarjeta"><div className="rejilla c3">{e.instituciones.filter((i) => i.activa).map((i) => { const n = e.tareas.filter((t) => t.institucionId === i.id && t.estado !== "atendida" && t.estado !== "cerrada").length; return <div key={i.id}><div className="acciones" style={{ justifyContent: "space-between", fontSize: ".86rem" }}><span>{i.nombre}</span><b>{n} activas</b></div><div className="barra-nivel"><span style={{ width: `${Math.min(100, n * 25)}%`, background: "#1d4467" }} /></div></div>; })}</div></div>
      {nueva && <NuevaTarea sesion={sesion} onCerrar={() => setNueva(false)} onOk={(m) => { setMsg({ ok: m }); setNueva(false); }} />}
      {cambio && <CambioEstado sesion={sesion} t={cambio.t} a={cambio.a} onCerrar={() => setCambio(null)} onOk={(m) => { setMsg({ ok: m }); setCambio(null); }} />}
    </Pagina>
  );
}

function NuevaTarea({ sesion, onCerrar, onOk }: { sesion: Sesion; onCerrar: () => void; onOk: (m: string) => void }) {
  const e = useEstado();
  const manana = new Date(Date.now() + 6 * 3600000); const local = new Date(manana.getTime() - manana.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [d, setD] = useState({ solicitudId: "", institucionId: "", responsable: "", descripcion: "", limite: local });
  const [err, setErr] = useState<string[]>([]);
  const usuarios = e.usuarios.filter((u) => u.activo && (!d.institucionId || u.institucionId === d.institucionId) && ["institucion", "campo", "almacen", "coordinador"].includes(u.rol));
  const guardar = () => { const r = crearTarea({ ...d, limite: d.limite ? new Date(d.limite).getTime() : NaN }, sesion.correo, sesion.rol); if (!r.ok) setErr(r.errores); else onOk(`Tarea ${r.valor} creada y asignada.`); };
  return <Modal titulo="Nueva tarea" onCerrar={onCerrar}>
    <Campo id="t-sol" etiqueta="Solicitud *"><select id="t-sol" value={d.solicitudId} onChange={(ev) => setD({ ...d, solicitudId: ev.target.value })}><option value="">— Seleccione —</option>{e.solicitudes.filter((s) => s.estado !== "cerrada" && s.estado !== "atendida").map((s) => <option key={s.id} value={s.id}>{s.id} · {s.necesidad} · {s.prioridad ?? "sin clasificar"} · {s.sector}</option>)}</select></Campo>
    <Campo id="t-ins" etiqueta="Institución *" ayuda="Solo se listan instituciones activas"><select id="t-ins" value={d.institucionId} onChange={(ev) => setD({ ...d, institucionId: ev.target.value, responsable: "" })}><option value="">— Seleccione —</option>{e.instituciones.filter((i) => i.activa).map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}</select></Campo>
    <Campo id="t-resp" etiqueta="Responsable *"><select id="t-resp" value={d.responsable} onChange={(ev) => setD({ ...d, responsable: ev.target.value })}><option value="">— Seleccione —</option>{usuarios.map((u) => <option key={u.id} value={u.correo}>{u.nombre} ({u.correo})</option>)}</select></Campo>
    <Campo id="t-desc" etiqueta="Descripción *"><input id="t-desc" value={d.descripcion} onChange={(ev) => setD({ ...d, descripcion: ev.target.value })} /></Campo>
    <Campo id="t-lim" etiqueta="Fecha y hora límite *"><input id="t-lim" type="datetime-local" value={d.limite} onChange={(ev) => setD({ ...d, limite: ev.target.value })} /></Campo>
    <Mensajes errores={err} />
    <button className="btn grande" onClick={guardar}>Crear tarea</button>
  </Modal>;
}

function CambioEstado({ sesion, t, a, onCerrar, onOk }: { sesion: Sesion; t: Tarea; a: EstadoSolicitud; onCerrar: () => void; onOk: (m: string) => void }) {
  const [ev, setEv] = useState("");
  const [foto, setFoto] = useState("");
  const [err, setErr] = useState<string[]>([]);
  const guardar = () => { const evidencia = [ev.trim(), foto ? `foto: ${foto}` : ""].filter(Boolean).join(" · "); const r = cambiarEstado(t.id, a, evidencia, sesion.correo, sesion.rol, sesion.institucionId); if (!r.ok) setErr(r.errores); else onOk(`${t.id}: estado cambiado a «${a}».`); };
  return <Modal titulo={`${t.id}: ${t.estado} → ${a}`} onCerrar={onCerrar}>
    <p className="sub">{t.descripcion}</p>
    <Campo id="e-obs" etiqueta={a === "atendida" ? "Evidencia / observación * (mín. 10 caracteres)" : "Observación (opcional)"}><textarea id="e-obs" value={ev} onChange={(x) => setEv(x.target.value)} /></Campo>
    {a === "atendida" && <Campo id="e-foto" etiqueta="Foto de evidencia (opcional si hay observación)"><input id="e-foto" type="file" accept="image/*" capture="environment" onChange={(x) => setFoto(x.target.files?.[0]?.name ?? "")} /></Campo>}
    <Mensajes errores={err} />
    <button className="btn grande" onClick={guardar}>Confirmar cambio</button>
  </Modal>;
}

// ---------- HU10: Mapa y trazabilidad ----------
export function MapaPagina({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const [capas, setCapas] = useState<Capas>({ solicitudes: true, almacenes: true, sectores: true, atendidas: false });
  const [sel, setSel] = useState<string | null>(null);
  const s = e.solicitudes.find((x) => x.id === sel);
  const os = s && e.ordenes.find((o) => o.solicitudId === s.id);
  const rutas = os ? [{ de: [e.almacenes[0].lat, e.almacenes[0].lng] as [number, number], a: [s!.lat, s!.lng] as [number, number] }] : [];
  const hist = s ? e.historial.filter((h) => h.registro === s.id || h.registro === s.reporteId).slice().reverse() : [];
  const t0 = performance.now();
  const capa = (k: keyof Capas, t: string) => <label style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: "normal", margin: 0, minHeight: 36 }}><input type="checkbox" checked={capas[k]} onChange={(ev) => setCapas({ ...capas, [k]: ev.target.checked })} />{t}</label>;
  return (
    <Pagina titulo="Mapa y trazabilidad" hu="HU10 · HU09" sub="Ubicación de las solicitudes por prioridad, almacenes y línea de tiempo completa de cada atención.">
      <div className="rejilla c21">
        <div className="tarjeta">
          <div className="acciones" style={{ justifyContent: "space-between", marginBottom: 8 }}><div className="acciones" role="group" aria-label="Capas del mapa">{capa("solicitudes", "Solicitudes")}{capa("almacenes", "Almacenes")}{capa("sectores", "Sectores")}{capa("atendidas", "Incluir atendidas")}</div><LeyendaMapa /></div>
          <Mapa solicitudes={e.solicitudes} almacenes={e.almacenes} capas={capas} seleccion={sel} onSeleccion={setSel} rutas={rutas} alto={540} />
          <p className="sub" style={{ fontSize: ".78rem" }} data-ms={Math.round(performance.now() - t0)}>Seleccione un marcador (clic o Enter) para ver su trazabilidad.</p>
        </div>
        <div className="rejilla" style={{ alignContent: "start" }}>
          <div className="tarjeta">{s ? <>
            <div className="cabecera"><h2>Trazabilidad · {s.id}</h2><ChipEstado e={s.estado} /></div>
            <p className="sub" style={{ marginTop: 0 }}>{s.necesidad} · {s.sector} · <ChipPrioridad p={s.prioridad} /></p>
            <ul className="linea-tiempo">{hist.map((h) => <li key={h.id}><b>{hora(h.ts)}</b> · {h.accion}<br /><span className="sub">{h.detalle} · {h.usuario}{h.dispositivo !== "web" ? ` · ${h.dispositivo}` : ""}</span></li>)}</ul>
          </> : <p className="sub">Ninguna solicitud seleccionada.</p>}</div>
          <div className="tarjeta"><div className="cabecera"><h2>Sismos publicados por el IGP</h2><span className="chip ref">REFERENCIAL</span></div>
            <table aria-label="Sismos de referencia"><thead><tr><th>Hora</th><th className="num">Mag.</th><th>Referencia</th></tr></thead><tbody>{e.sismos.lista.slice().reverse().map((x) => <tr key={x.id}><td>{hora(x.ts)}</td><td className="num"><b>{x.magnitud.toFixed(1)}</b></td><td>{x.referencia}<br /><span className="sub">Prof. {x.profundidadKm} km</span></td></tr>)}</tbody></table>
            <p className="sub" style={{ fontSize: ".78rem" }}>Última consulta: {fh(e.sismos.consultado)}. Datos de demostración; en producción se consulta el servicio público del IGP y, si no responde, se muestra el último dato guardado.</p>
          </div>
          {sesion.rol === "consulta" && <p className="aviso info">Rol de consulta: solo visualización.</p>}
        </div>
      </div>
    </Pagina>
  );
}

// ---------- HU07: Instituciones ----------
const TIPOS = ["Gobierno local", "Primera respuesta", "Salud", "Seguridad", "Organización humanitaria", "Otro"];
export function Instituciones({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const edita = puedeEditar(sesion.rol, "instituciones");
  const vacio = { id: undefined as string | undefined, nombre: "", tipo: "", enlace: "", telefono: "", activa: true };
  const [d, setD] = useState(vacio);
  const [msg, setMsg] = useState<{ ok?: string; errores?: string[] }>({});
  const guardar = (ev: React.FormEvent) => { ev.preventDefault(); const r = guardarInstitucion(d, sesion.correo, sesion.rol); if (!r.ok) setMsg({ errores: r.errores }); else { setMsg({ ok: d.id ? `Institución ${d.id} actualizada.` : `Institución ${r.valor} registrada.` }); setD(vacio); } };
  return (
    <Pagina titulo="Instituciones participantes" hu="HU07" sub="Entidades que pueden recibir tareas. Una institución inactiva no aparece en las listas de asignación.">
      <Mensajes ok={msg.ok} errores={msg.errores} />
      <div className="rejilla c21">
        <div className="tarjeta" style={{ padding: 0 }}><div className="tabla-scroll"><table aria-label="Instituciones"><thead><tr><th>Código</th><th>Institución</th><th>Tipo</th><th>Enlace</th><th>Estado</th><th className="num">Tareas activas</th>{edita && <th />}</tr></thead>
          <tbody>{e.instituciones.map((i) => <tr key={i.id}><td><b>{i.id}</b></td><td>{i.nombre}</td><td>{i.tipo}</td><td>{i.enlace.nombre}<br /><span className="sub">{i.enlace.telefono}</span></td><td>{i.activa ? <span className="chip ok">Activa</span> : <span className="chip sin">Inactiva</span>}</td>
            <td className="num">{e.tareas.filter((t) => t.institucionId === i.id && t.estado !== "atendida").length}</td>
            {edita && <td><button className="btn sec chico" onClick={() => setD({ id: i.id, nombre: i.nombre, tipo: i.tipo, enlace: i.enlace.nombre, telefono: i.enlace.telefono, activa: i.activa })}>Editar</button></td>}</tr>)}</tbody></table></div></div>
        {edita ? <form className="tarjeta" onSubmit={guardar} noValidate aria-label="Formulario de institución">
          <h2>{d.id ? `Editar ${d.id}` : "Registrar institución"}</h2>
          <Campo id="i-nom" etiqueta="Nombre *"><input id="i-nom" value={d.nombre} onChange={(ev) => setD({ ...d, nombre: ev.target.value })} /></Campo>
          <Campo id="i-tipo" etiqueta="Tipo *"><select id="i-tipo" value={d.tipo} onChange={(ev) => setD({ ...d, tipo: ev.target.value })}><option value="">— Seleccione —</option>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select></Campo>
          <Campo id="i-enl" etiqueta="Responsable de enlace *"><input id="i-enl" value={d.enlace} onChange={(ev) => setD({ ...d, enlace: ev.target.value })} /></Campo>
          <Campo id="i-tel" etiqueta="Teléfono de enlace *"><input id="i-tel" inputMode="tel" value={d.telefono} onChange={(ev) => setD({ ...d, telefono: ev.target.value })} /></Campo>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: "normal" }}><input type="checkbox" checked={d.activa} onChange={(ev) => setD({ ...d, activa: ev.target.checked })} />Institución activa</label>
          <div className="acciones" style={{ marginTop: 12 }}><button className="btn" type="submit">{d.id ? "Guardar cambios" : "Registrar institución"}</button>{d.id && <button className="btn sec" type="button" onClick={() => setD(vacio)}>Cancelar</button>}</div>
        </form> : <div className="tarjeta"><p className="aviso info">Solo el administrador registra instituciones.</p></div>}
      </div>
    </Pagina>
  );
}
