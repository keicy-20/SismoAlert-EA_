import { useEffect, useState } from "react";
import { Pagina, ChipPrioridad, ChipEstado, Campo as CampoF, Mensajes, useEstado, fh, hora } from "../ui/comunes";
import { guardarLocal, listarCola, suscribirCola, sincronizar, fijarSinSenal, sinSenalSimulada, enLinea, limpiarSincronizados, dispositivo } from "../data/campo";
import { actualizar } from "../data/store";
import { validarReporte, NECESIDADES, TIPOS_EMERGENCIA, SECTORES } from "../domain/reportes";
import { validarTransicion, TRANSICIONES } from "../domain/estados";
import { MAX_INTENTOS_AUTO, type RegistroLocal } from "../domain/sync";
import { CENTRO_SECTOR } from "../data/semilla";
import type { Sesion } from "../ui/App";

// ---------- HU11 · HU12: App de campo (PWA) ----------
export function Campo({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const [vista, setVista] = useState<"tareas" | "reportar" | "pendientes">("tareas");
  const [cola, setCola] = useState<RegistroLocal[]>([]);
  const [online, setOnline] = useState(enLinea());
  useEffect(() => { const f = async () => { setCola(await listarCola()); setOnline(enLinea()); }; void f(); const d = suscribirCola(() => void f()); addEventListener("online", f); addEventListener("offline", f); return () => { d(); removeEventListener("online", f); removeEventListener("offline", f); }; }, []);
  const pendientes = cola.filter((r) => r.estado !== "sincronizado").length;
  const mias = e.tareas.filter((t) => t.estado !== "cerrada" && (sesion.rol === "admin" || t.responsable === sesion.correo || (sesion.institucionId && t.institucionId === sesion.institucionId && t.responsable === sesion.correo)));
  return (
    <Pagina titulo="App de campo (PWA)" hu="HU11 · HU12 · HU15" sub="Diseñada para el celular: funciona sin conexión, guarda en el dispositivo (IndexedDB) y sincroniza sola al recuperar la señal. Instálela con «Agregar a pantalla de inicio».">
      <div className="movil">
        <div className="tarjeta" style={{ marginBottom: 12 }}>
          {online ? <div className="aviso ok" style={{ margin: 0 }} role="status">● En línea · los registros se envían automáticamente</div> : <div className="offline" role="status">⚠ Sin conexión · trabajando en modo local (IndexedDB). Sus registros se enviarán al recuperar la señal.</div>}
          <label style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: "normal", marginTop: 10 }}><input type="checkbox" checked={sinSenalSimulada()} onChange={(ev) => { fijarSinSenal(ev.target.checked); setOnline(enLinea()); }} />Simular trabajo sin señal (demostración)</label>
          <label style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: "normal" }}><input type="checkbox" checked={e.ajustes.servidorCaido} onChange={(ev) => actualizar((x) => { x.ajustes.servidorCaido = ev.target.checked; })} />Simular servidor sin respuesta (demostración de reintentos)</label>
          <div className="sub" style={{ margin: "6px 0 0", fontSize: ".78rem" }}>Dispositivo: {dispositivo()}</div>
        </div>
        <div className="pestanas" role="tablist" aria-label="Secciones de la app de campo">
          <button role="tab" aria-selected={vista === "tareas"} className={`btn ${vista === "tareas" ? "" : "sec"}`} onClick={() => setVista("tareas")}>Tareas ({mias.filter((t) => t.estado !== "atendida").length})</button>
          <button role="tab" aria-selected={vista === "reportar"} className={`btn ${vista === "reportar" ? "" : "sec"}`} onClick={() => setVista("reportar")}>Reportar</button>
          <button role="tab" aria-selected={vista === "pendientes"} className={`btn ${vista === "pendientes" ? "" : "sec"}`} onClick={() => setVista("pendientes")}>Pendientes ({pendientes})</button>
        </div>
        {vista === "tareas" && <Tareas sesion={sesion} />}
        {vista === "reportar" && <Reportar />}
        {vista === "pendientes" && <Pendientes cola={cola} online={online} />}
      </div>
    </Pagina>
  );
}

function Tareas({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const [abierta, setAbierta] = useState<string | null>(null);
  const [obs, setObs] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; errores?: string[] }>({});
  const mias = e.tareas.filter((t) => t.estado !== "cerrada" && (t.responsable === sesion.correo || sesion.rol === "admin"));
  const enviar = async (id: string, de: string, a: "en proceso" | "atendida") => {
    const er = validarTransicion(de as never, a, obs); if (er.length) { setMsg({ errores: er }); return; }
    await guardarLocal("estado-tarea", { tareaId: id, a, evidencia: obs.trim() });
    setMsg({ ok: enLinea() ? `Cambio de ${id} a «${a}» enviado.` : `Cambio de ${id} a «${a}» guardado en el celular; se enviará al recuperar la señal.` });
    setObs(""); setAbierta(null); void sincronizar();
  };
  if (!mias.length) return <div className="tarjeta"><p className="sub">No tiene tareas asignadas. Puede registrar un reporte desde la pestaña «Reportar».</p></div>;
  return <div>
    <Mensajes ok={msg.ok} errores={msg.errores} />
    {mias.map((t) => { const s = e.solicitudes.find((x) => x.id === t.solicitudId); return (
      <article className="tarjeta" key={t.id} style={{ marginBottom: 10 }} data-tarea={t.id}>
        <div className="acciones" style={{ justifyContent: "space-between" }}><b>{t.id}</b>{s && <ChipPrioridad p={s.prioridad} />}</div>
        <p style={{ margin: "6px 0", fontWeight: "bold" }}>{t.descripcion}</p>
        <p className="sub" style={{ margin: 0 }}>📍 {s?.sector} · límite {fh(t.limite)}</p>
        <div style={{ margin: "8px 0" }}><ChipEstado e={t.estado} /></div>
        {abierta === t.id ? <div>
          <CampoF id={`obs-${t.id}`} etiqueta="Observación / evidencia (obligatoria para «atendida»)"><textarea id={`obs-${t.id}`} value={obs} onChange={(ev) => setObs(ev.target.value)} /></CampoF>
          <div className="rejilla" style={{ gap: 8 }}>{TRANSICIONES[t.estado].filter((a): a is "en proceso" | "atendida" => a === "en proceso" || a === "atendida").map((a) => <button key={a} className="btn grande" onClick={() => void enviar(t.id, t.estado, a)}>Marcar «{a}»</button>)}
            <button className="btn sec" onClick={() => setAbierta(null)}>Cancelar</button></div>
        </div> : (t.estado !== "atendida" && <button className="btn grande" onClick={() => { setAbierta(t.id); setMsg({}); }}>Actualizar estado</button>)}
      </article>); })}
  </div>;
}

const vacio = { tipo: "", descripcion: "", sector: "", lat: null as number | null, lng: null as number | null, precision: 0, afectados: "", necesidades: [] as string[], foto: "" };
function Reportar() {
  const [f, setF] = useState({ ...vacio });
  const [msg, setMsg] = useState<{ ok?: string; errores?: string[] }>({});
  const gps = () => {
    const c = CENTRO_SECTOR[f.sector] ?? [-12.0478, -77.0118];
    const fijar = (la: number, ln: number, p: number) => setF((x) => ({ ...x, lat: +la.toFixed(6), lng: +ln.toFixed(6), precision: Math.round(p) }));
    if (!navigator.geolocation) return fijar(c[0], c[1], 15);
    navigator.geolocation.getCurrentPosition((p) => fijar(p.coords.latitude, p.coords.longitude, p.coords.accuracy), () => fijar(c[0] + 0.0003, c[1] - 0.0002, 15), { timeout: 4000, enableHighAccuracy: true });
  };
  const guardar = async () => {
    const datos = { tipo: f.tipo, descripcion: f.descripcion, sector: f.sector, lat: f.lat, lng: f.lng, afectados: f.afectados === "" ? NaN : Number(f.afectados), necesidades: f.necesidades, foto: f.foto || undefined };
    const er = validarReporte(datos); if (er.length) { setMsg({ errores: er }); return; }
    const r = await guardarLocal("reporte", datos);
    setMsg({ ok: `✓ Guardado localmente · Pendiente de sincronización (ID local ${r.uuid.slice(0, 8)} · ${hora(r.creado)})` });
    setF({ ...vacio }); void sincronizar();
  };
  return <div className="tarjeta">
    <h2>Nuevo reporte</h2>
    <CampoF id="p-tipo" etiqueta="Tipo de emergencia *"><select id="p-tipo" value={f.tipo} onChange={(ev) => setF({ ...f, tipo: ev.target.value })}><option value="">— Seleccione —</option>{TIPOS_EMERGENCIA.map((x) => <option key={x}>{x}</option>)}</select></CampoF>
    <CampoF id="p-desc" etiqueta="Descripción * (mín. 10 caracteres)"><textarea id="p-desc" value={f.descripcion} onChange={(ev) => setF({ ...f, descripcion: ev.target.value })} /></CampoF>
    <CampoF id="p-sector" etiqueta="Sector *"><select id="p-sector" value={f.sector} onChange={(ev) => setF({ ...f, sector: ev.target.value })}><option value="">— Seleccione —</option>{SECTORES.map((x) => <option key={x}>{x}</option>)}</select></CampoF>
    <button className="btn sec grande" type="button" onClick={gps} style={{ marginBottom: 6 }}>📍 Tomar ubicación GPS</button>
    <p className="sub" aria-live="polite">{f.lat !== null ? `Ubicación: ${f.lat}, ${f.lng} (±${f.precision} m)` : "Sin ubicación"}</p>
    <CampoF id="p-af" etiqueta="Personas afectadas (aprox.) *"><input id="p-af" inputMode="numeric" value={f.afectados} onChange={(ev) => setF({ ...f, afectados: ev.target.value })} /></CampoF>
    <fieldset style={{ border: 0, padding: 0, margin: "0 0 12px" }}><legend style={{ fontWeight: "bold", fontSize: ".85rem", marginBottom: 6 }}>Necesidades *</legend>
      <div className="acciones">{NECESIDADES.map((n) => <label key={n} style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: "normal", margin: 0, minHeight: 40 }}><input type="checkbox" checked={f.necesidades.includes(n)} onChange={() => setF((x) => ({ ...x, necesidades: x.necesidades.includes(n) ? x.necesidades.filter((y) => y !== n) : [...x.necesidades, n] }))} />{n}</label>)}</div></fieldset>
    <CampoF id="p-foto" etiqueta="Foto (opcional)"><input id="p-foto" type="file" accept="image/*" capture="environment" onChange={(ev) => setF({ ...f, foto: ev.target.files?.[0]?.name ?? "" })} /></CampoF>
    <Mensajes ok={msg.ok} errores={msg.errores} />
    <button className="btn grande" onClick={() => void guardar()}>Guardar reporte</button>
  </div>;
}

function Pendientes({ cola, online }: { cola: RegistroLocal[]; online: boolean }) {
  const [msg, setMsg] = useState<string | null>(null);
  const total = cola.length, ok = cola.filter((r) => r.estado === "sincronizado").length;
  const etiqueta = (r: RegistroLocal) => r.tipo === "reporte" ? `Reporte · ${(r.datos as { tipo: string }).tipo}` : `Estado ${(r.datos as { tareaId: string; a: string }).tareaId} → ${(r.datos as { a: string }).a}`;
  return <div className="tarjeta">
    <h2>Cola de sincronización</h2>
    {online ? <div className="aviso ok" role="status">● Conexión disponible</div> : <div className="offline" role="status">⚠ Sin conexión: los registros esperan en el dispositivo</div>}
    {total > 0 && <><div className="acciones" style={{ justifyContent: "space-between", fontSize: ".88rem" }}><b>Progreso</b><span>{ok} de {total} sincronizados</span></div><div className="barra-nivel" style={{ height: 10, margin: "6px 0 12px" }}><span style={{ width: `${(ok / total) * 100}%`, background: "#1f5bc4" }} /></div></>}
    {!total && <p className="sub">No hay registros en el dispositivo.</p>}
    {cola.map((r) => <div className="ficha" key={r.uuid} data-uuid={r.uuid} data-estado-sync={r.estado}>
      <div className="acciones" style={{ justifyContent: "space-between" }}><b>{etiqueta(r)}</b><span className={`chip ${r.estado}`}>{r.estado === "sincronizado" ? "Sincronizado" : r.estado === "enviando" ? "Enviando…" : r.estado === "error" ? "Error" : "Pendiente"}</span></div>
      <div className="sub" style={{ margin: "4px 0 0", fontSize: ".78rem" }}>{r.uuid.slice(0, 8)}{r.codigoServidor ? ` → ${r.codigoServidor}` : ""} · {hora(r.creado)} · intentos {r.intentos}/{MAX_INTENTOS_AUTO}{r.error ? ` · ${r.error}` : ""}</div>
    </div>)}
    <div className="aviso alerta" style={{ fontSize: ".82rem" }}><b>Control de duplicidad:</b> cada registro lleva un UUID; si el servidor ya lo recibió, no lo crea de nuevo.</div>
    <div className="rejilla" style={{ gap: 8 }}>
      <button className="btn" disabled={!online} onClick={async () => { const r = await sincronizar(true); setMsg(`Sincronización: ${r.enviados} enviados, ${r.errores} con error.`); }}>Reintentar pendientes ahora</button>
      <button className="btn sec" onClick={() => void limpiarSincronizados()}>Limpiar sincronizados del dispositivo</button>
    </div>
    {msg && <p className="sub" role="status">{msg}</p>}
  </div>;
}
