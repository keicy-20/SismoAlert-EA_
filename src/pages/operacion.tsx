import { useMemo, useState } from "react";
import { Pagina, Kpi, ChipPrioridad, ChipEstado, Campo, Mensajes, useEstado, nf, fh, hora, descargar } from "../ui/comunes";
import { Mapa, LeyendaMapa } from "../ui/Mapa";
import { registrarReporte, clasificar, resolverDuplicado, registrarRecurso, movimiento, asignar, sugerencia } from "../data/api";
import { NECESIDADES, TIPOS_EMERGENCIA, SECTORES, ordenarBandeja, filtrar, paginar, aCSV, type Prioridad } from "../domain/reportes";
import { nivelStock, type TipoMovimiento } from "../domain/inventario";
import { tasaDuplicados, trazabilidad, tasaSync } from "../domain/indicadores";
import { puedeEditar } from "../domain/seguridad";
import { CENTRO_SECTOR } from "../data/semilla";
import { irA, parametro, type Sesion } from "../ui/App";

const COLOR_NIVEL: Record<string, string> = { disponible: "#1d7a43", "bajo mínimo": "#d4870a", "crítico": "#c0321f" };

// ---------- Panel de control (vista general · IG02, IG03, IG04) ----------
export function Tablero({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const activas = e.solicitudes.filter((s) => s.estado !== "cerrada");
  const cuenta = (est: string) => activas.filter((s) => s.estado === est).length;
  const criticos = e.recursos.filter((r) => nivelStock(r.stock, r.minimo) !== "disponible");
  const sismo = e.sismos.lista[e.sismos.lista.length - 1];
  const [sel, setSel] = useState<string | null>(null);
  const s = e.solicitudes.find((x) => x.id === sel);
  return (
    <Pagina titulo="Panel de control" hu="Vista general · HU03 · HU05 · HU10" sub={`Situación del distrito · actualizado ${hora(Date.now())}`}>
      <div className="rejilla c5" style={{ marginBottom: 16 }}>
        <Kpi etiqueta="Solicitudes pendientes" valor={String(cuenta("pendiente"))} detalle={`${activas.filter((x) => x.estado === "pendiente" && x.prioridad === "alta").length} de prioridad alta`} color="#c0321f" />
        <Kpi etiqueta="Asignadas / en proceso" valor={String(cuenta("asignada") + cuenta("en proceso"))} detalle={`${new Set(activas.map((x) => x.institucionId).filter(Boolean)).size} instituciones activas`} color="#1f5bc4" />
        <Kpi etiqueta="Atendidas" valor={String(cuenta("atendida"))} detalle="con evidencia registrada" color="#1d7a43" />
        <Kpi etiqueta="Recursos bajo mínimo" valor={String(criticos.length)} detalle={criticos.slice(0, 3).map((r) => r.nombre.split(" ")[0]).join(", ")} color="#a8650a" />
        <Kpi etiqueta="Trazabilidad (IG03)" valor={`${nf(trazabilidad(e.solicitudes, e.historial.map((h) => ({ registro: h.registro }))), 0)} %`} detalle={`Duplicados ${nf(tasaDuplicados(e.solicitudes), 1)} % · sync 1.er intento ${nf(tasaSync(e.syncLog), 0)} %`} color="#6b35b8" />
      </div>
      <div className="rejilla c21">
        <div className="tarjeta"><div className="cabecera"><h2>Solicitudes activas en El Agustino</h2><LeyendaMapa /></div>
          <Mapa solicitudes={e.solicitudes} almacenes={e.almacenes} capas={{ solicitudes: true, almacenes: true, sectores: true, atendidas: false }} seleccion={sel} onSeleccion={setSel} alto={440} />
          {s && <div className="aviso info"><b>{s.id}</b> · {s.necesidad} · <ChipPrioridad p={s.prioridad} /> <ChipEstado e={s.estado} /> — {s.descripcion} <button className="btn sec chico" onClick={() => irA(`reportes?id=${s.id}`)}>Ver detalle</button></div>}
        </div>
        <div className="rejilla" style={{ alignContent: "start" }}>
          <div className="tarjeta"><div className="cabecera"><h2>Último sismo publicado por el IGP</h2><span className="chip ref">REFERENCIAL</span></div>
            {sismo && <div className="acciones" style={{ alignItems: "center" }}><div style={{ background: "#fff1e9", borderRadius: 10, padding: "8px 14px", textAlign: "center" }}><div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#e85d2a" }}>{nf(sismo.magnitud, 1)}</div><small>magnitud</small></div>
              <div style={{ fontSize: ".86rem" }}><b>{sismo.referencia}</b><br />Profundidad {sismo.profundidadKm} km · {hora(sismo.ts)}<br /><span className="sub">Consultado {fh(e.sismos.consultado)} · datos de demostración</span></div></div>}
          </div>
          <div className="tarjeta"><h2>Inventario crítico</h2>
            {e.recursos.slice().sort((a, b) => a.stock / a.minimo - b.stock / b.minimo).slice(0, 5).map((r) => { const n = nivelStock(r.stock, r.minimo); return <div key={r.id} style={{ marginBottom: 10 }}><div className="acciones" style={{ justifyContent: "space-between", fontSize: ".86rem" }}><span>{r.nombre}</span><b>{r.stock} / {r.minimo} {r.unidad}</b></div><div className="barra-nivel" role="img" aria-label={`${r.nombre}: ${n}`}><span style={{ width: `${Math.min(100, (r.stock / r.minimo) * 60)}%`, background: COLOR_NIVEL[n] }} /></div></div>; })}
          </div>
          <div className="tarjeta"><h2>Accesos rápidos</h2><div className="acciones">
            {puedeEditar(sesion.rol, "reportes") && <button className="btn" onClick={() => irA("reportes?nuevo=1")}>+ Nuevo reporte</button>}
            {puedeEditar(sesion.rol, "asignacion") && <button className="btn sec" onClick={() => irA("asignacion")}>Asignar recursos</button>}
            <button className="btn sec" onClick={() => irA("mapa")}>Ver mapa</button></div></div>
        </div>
      </div>
    </Pagina>
  );
}

// ---------- HU01 · HU02 · HU03: Reportes y solicitudes ----------
const vacio = { tipo: "", descripcion: "", sector: "", lat: "", lng: "", afectados: "", necesidades: [] as string[], contacto: "", telefono: "" };
export function Reportes({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const edita = puedeEditar(sesion.rol, "reportes");
  const [f, setF] = useState({ estado: "", prioridad: "", sector: "", necesidad: "", texto: "" });
  const [pag, setPag] = useState(1);
  const [form, setForm] = useState({ ...vacio });
  const [abierto, setAbierto] = useState(parametro("nuevo") === "1");
  const [sel, setSel] = useState<string | null>(parametro("id"));
  const [msg, setMsg] = useState<{ ok?: string; errores?: string[]; avisos?: string[] }>({});
  const lista = useMemo(() => ordenarBandeja(filtrar(e.solicitudes, { ...f, estado: f.estado || undefined, prioridad: f.prioridad || undefined, sector: f.sector || undefined, necesidad: f.necesidad || undefined })), [e.solicitudes, f]);
  const { items, paginas } = paginar(lista, pag, 10);
  const s = e.solicitudes.find((x) => x.id === sel);
  const rep = s && e.reportes.find((r) => r.id === s.reporteId);
  const gps = () => {
    const c = CENTRO_SECTOR[form.sector] ?? [-12.0478, -77.0];
    const fijar = (la: number, ln: number) => setForm((x) => ({ ...x, lat: la.toFixed(6), lng: ln.toFixed(6) }));
    if (!navigator.geolocation) return fijar(c[0], c[1]);
    navigator.geolocation.getCurrentPosition((p) => fijar(p.coords.latitude, p.coords.longitude), () => fijar(c[0] + 0.0004, c[1] + 0.0003), { timeout: 4000 });
  };
  const guardar = (ev: React.FormEvent) => {
    ev.preventDefault();
    const r = registrarReporte({ tipo: form.tipo, descripcion: form.descripcion, sector: form.sector, lat: form.lat === "" ? null : Number(form.lat), lng: form.lng === "" ? null : Number(form.lng), afectados: form.afectados === "" ? NaN : Number(form.afectados), necesidades: form.necesidades, contacto: form.contacto ? { nombre: form.contacto, telefono: form.telefono } : undefined }, sesion.correo, sesion.rol);
    if (!r.ok) { setMsg({ errores: r.errores }); return; }
    setMsg({ ok: `Reporte registrado: ${r.valor.reporte.id} (${r.valor.solicitudes.map((x) => x.id).join(", ")})`, avisos: r.avisos });
    setForm({ ...vacio }); setSel(r.valor.solicitudes[0].id); setAbierto(false);
  };
  const exportar = () => descargar("solicitudes.csv", aCSV(["Código", "Necesidad", "Prioridad", "Estado", "Sector", "Afectados", "Registrada"], lista.map((x) => [x.id, x.necesidad, x.prioridad ?? "sin clasificar", x.estado, x.sector, x.afectados, fh(x.creada)])));
  const marcarNec = (n: string) => setForm((x) => ({ ...x, necesidades: x.necesidades.includes(n) ? x.necesidades.filter((y) => y !== n) : [...x.necesidades, n] }));
  const err = (t: string) => msg.errores?.find((x) => x.toLowerCase().includes(t));
  return (
    <Pagina titulo="Reportes y solicitudes de ayuda" hu="HU01 · HU02 · HU03" sub="Registro único, clasificación por prioridad, detección de duplicados y consulta con filtros."
      acciones={<><button className="btn sec" onClick={exportar}>Exportar CSV</button>{edita && <button className="btn" onClick={() => { setAbierto(true); setMsg({}); }}>+ Registrar reporte</button>}</>}>
      <div className="tarjeta" style={{ marginBottom: 14 }}>
        <div className="rejilla c5" style={{ gap: 10 }}>
          <Campo id="f-estado" etiqueta="Estado"><select id="f-estado" value={f.estado} onChange={(ev) => { setF({ ...f, estado: ev.target.value }); setPag(1); }}><option value="">Todos</option>{["pendiente", "asignada", "en proceso", "atendida", "cerrada"].map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo id="f-prioridad" etiqueta="Prioridad"><select id="f-prioridad" value={f.prioridad} onChange={(ev) => { setF({ ...f, prioridad: ev.target.value }); setPag(1); }}><option value="">Todas</option>{["alta", "media", "baja", "sin clasificar"].map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo id="f-sector" etiqueta="Sector"><select id="f-sector" value={f.sector} onChange={(ev) => { setF({ ...f, sector: ev.target.value }); setPag(1); }}><option value="">Todo el distrito</option>{SECTORES.map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo id="f-necesidad" etiqueta="Necesidad"><select id="f-necesidad" value={f.necesidad} onChange={(ev) => { setF({ ...f, necesidad: ev.target.value }); setPag(1); }}><option value="">Todas</option>{NECESIDADES.map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo id="f-texto" etiqueta="Buscar código o texto"><input id="f-texto" value={f.texto} onChange={(ev) => { setF({ ...f, texto: ev.target.value }); setPag(1); }} placeholder="SOL-0002, agua…" /></Campo>
        </div>
      </div>
      <Mensajes ok={msg.ok} avisos={msg.avisos} errores={abierto ? undefined : msg.errores} />
      <div className={`rejilla ${abierto || s ? "c21" : ""}`}>
        <div className="tarjeta" style={{ padding: 0, overflow: "hidden" }}>
          <div className="tabla-scroll"><table aria-label="Bandeja de solicitudes">
            <thead><tr><th>Código</th><th>Necesidad</th><th>Sector</th><th>Prioridad</th><th>Estado</th><th className="num">Afect.</th><th>Hora</th></tr></thead>
            <tbody>{items.map((x) => <tr key={x.id} className={sel === x.id ? "sel" : ""} onClick={() => { setSel(x.id); setAbierto(false); }} style={{ cursor: "pointer" }}>
              <td><button className="btn sec chico" onClick={() => { setSel(x.id); setAbierto(false); }} aria-label={`Ver ${x.id}`}>{x.id}</button>{x.posibleDuplicado && <div><span className="chip media">¿Duplicado?</span></div>}</td>
              <td>{x.necesidad}<div className="sub" style={{ margin: 0, fontSize: ".78rem" }}>{x.descripcion.slice(0, 48)}…</div></td><td>{x.sector}</td><td><ChipPrioridad p={x.prioridad} /></td><td><ChipEstado e={x.estado} /></td><td className="num">{x.afectados}</td><td>{hora(x.creada)}</td></tr>)}</tbody>
          </table></div>
          {!lista.length && <p className="sub" style={{ padding: 16 }} role="status">No hay registros con los filtros seleccionados. <button className="btn sec chico" onClick={() => setF({ estado: "", prioridad: "", sector: "", necesidad: "", texto: "" })}>Limpiar filtros</button></p>}
          <div className="acciones" style={{ justifyContent: "space-between", padding: "10px 14px" }}><span className="sub" style={{ margin: 0 }}>{lista.length} registros · página {Math.min(pag, paginas)} de {paginas}</span>
            <span className="acciones"><button className="btn sec chico" disabled={pag <= 1} onClick={() => setPag(pag - 1)}>‹ Anterior</button><button className="btn sec chico" disabled={pag >= paginas} onClick={() => setPag(pag + 1)}>Siguiente ›</button></span></div>
        </div>
        {abierto && edita && <form className="tarjeta" onSubmit={guardar} noValidate aria-labelledby="t-nuevo">
          <div className="cabecera"><h2 id="t-nuevo">Nuevo reporte de emergencia</h2><button type="button" className="btn sec chico" onClick={() => setAbierto(false)}>Cerrar</button></div>
          <Campo id="r-tipo" etiqueta="Tipo de emergencia *" error={err("tipo")}><select id="r-tipo" value={form.tipo} onChange={(ev) => setForm({ ...form, tipo: ev.target.value })} aria-invalid={!!err("tipo")}><option value="">— Seleccione —</option>{TIPOS_EMERGENCIA.map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <Campo id="r-desc" etiqueta="Descripción * (mín. 10 caracteres)" error={err("describa")}><textarea id="r-desc" value={form.descripcion} onChange={(ev) => setForm({ ...form, descripcion: ev.target.value })} aria-invalid={!!err("describa")} maxLength={500} /></Campo>
          <Campo id="r-sector" etiqueta="Sector *" error={err("sector")}><select id="r-sector" value={form.sector} onChange={(ev) => setForm({ ...form, sector: ev.target.value })} aria-invalid={!!err("sector")}><option value="">— Seleccione —</option>{SECTORES.map((x) => <option key={x}>{x}</option>)}</select></Campo>
          <div className="rejilla c2" style={{ gap: 10 }}>
            <Campo id="r-lat" etiqueta="Latitud *" error={err("ubicación")}><input id="r-lat" inputMode="decimal" value={form.lat} onChange={(ev) => setForm({ ...form, lat: ev.target.value })} aria-invalid={!!err("ubicación")} /></Campo>
            <Campo id="r-lng" etiqueta="Longitud *"><input id="r-lng" inputMode="decimal" value={form.lng} onChange={(ev) => setForm({ ...form, lng: ev.target.value })} /></Campo>
          </div>
          <button type="button" className="btn sec" onClick={gps} style={{ marginBottom: 12 }}>📍 Capturar ubicación (GPS)</button>
          <Campo id="r-afect" etiqueta="Personas afectadas (aprox.) *" error={err("afectadas")}><input id="r-afect" inputMode="numeric" value={form.afectados} onChange={(ev) => setForm({ ...form, afectados: ev.target.value })} aria-invalid={!!err("afectadas")} /></Campo>
          <fieldset style={{ border: 0, padding: 0, margin: "0 0 12px" }}><legend style={{ fontWeight: "bold", fontSize: ".85rem", marginBottom: 6 }}>Necesidades * (genera una solicitud por cada una)</legend>
            <div className="acciones">{NECESIDADES.map((n) => <label key={n} style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: "normal", margin: 0, minHeight: 36 }}><input type="checkbox" checked={form.necesidades.includes(n)} onChange={() => marcarNec(n)} />{n}</label>)}</div>
            {err("necesidad") && <div className="error">{err("necesidad")}</div>}</fieldset>
          <div className="rejilla c2" style={{ gap: 10 }}>
            <Campo id="r-cont" etiqueta="Contacto en el lugar (opcional)"><input id="r-cont" value={form.contacto} onChange={(ev) => setForm({ ...form, contacto: ev.target.value })} /></Campo>
            <Campo id="r-tel" etiqueta="Teléfono (opcional)"><input id="r-tel" inputMode="tel" value={form.telefono} onChange={(ev) => setForm({ ...form, telefono: ev.target.value })} /></Campo>
          </div>
          <Mensajes errores={msg.errores} />
          <button className="btn grande" type="submit">Guardar reporte</button>
        </form>}
        {!abierto && s && rep && <DetalleSolicitud key={s.id} id={s.id} sesion={sesion} />}
      </div>
    </Pagina>
  );
}

function DetalleSolicitud({ id, sesion }: { id: string; sesion: Sesion }) {
  const e = useEstado();
  const s = e.solicitudes.find((x) => x.id === id)!;
  const rep = e.reportes.find((r) => r.id === s.reporteId)!;
  const edita = puedeEditar(sesion.rol, "reportes");
  const [nec, setNec] = useState(s.necesidad);
  const [pr, setPr] = useState<Prioridad | "">(s.prioridad ?? sugerencia(s));
  const [msg, setMsg] = useState<{ ok?: string; errores?: string[] }>({});
  const hist = e.historial.filter((h) => h.registro === s.id || h.registro === rep.id).slice().reverse();
  const ver = sesion.rol === "consulta" ? null : rep.contacto;
  return (
    <div className="tarjeta" aria-labelledby="t-det">
      <div className="cabecera"><h2 id="t-det">Solicitud {s.id}</h2><span className="acciones"><ChipPrioridad p={s.prioridad} /><ChipEstado e={s.estado} /></span></div>
      <p style={{ fontSize: ".9rem", margin: "4px 0 10px" }}><b>{rep.tipo}</b> · {s.sector} · {s.afectados} afectados<br />{s.descripcion}<br /><span className="sub">Reporte {rep.id} · {rep.origen === "pwa" ? "registrado en campo (PWA)" : "registrado en web"} por {rep.registradoPor} · {fh(rep.creada)}</span>
        {ver && <><br /><span className="sub">Contacto: {ver.nombre} · {ver.telefono}</span></>}</p>
      {s.posibleDuplicado && <div className="aviso alerta" role="status"><b>Posible duplicado de {s.posibleDuplicado.join(", ")}</b> (misma necesidad a ≤ 100 m en las últimas 2 h).
        {edita && <div className="acciones" style={{ marginTop: 8 }}><button className="btn chico" onClick={() => { resolverDuplicado(s.id, s.posibleDuplicado![0], sesion.correo, sesion.rol); setMsg({ ok: `Vinculada como duplicada de ${s.posibleDuplicado![0]} y cerrada.` }); }}>Vincular como duplicada</button><button className="btn sec chico" onClick={() => { resolverDuplicado(s.id, null, sesion.correo, sesion.rol); setMsg({ ok: "Confirmada como solicitud nueva." }); }}>Es una solicitud nueva</button></div>}</div>}
      {edita && s.estado !== "cerrada" && <div className="rejilla c2" style={{ gap: 10 }}>
        <Campo id="c-nec" etiqueta="Tipo de necesidad"><select id="c-nec" value={nec} onChange={(ev) => setNec(ev.target.value)}>{NECESIDADES.map((x) => <option key={x}>{x}</option>)}</select></Campo>
        <Campo id="c-pr" etiqueta="Prioridad de la solicitud" ayuda={`Sugerida por el sistema: ${sugerencia(s)}`}><select id="c-pr" value={pr} onChange={(ev) => setPr(ev.target.value as Prioridad)}><option value="">— Seleccione —</option><option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option></select></Campo>
      </div>}
      {edita && s.estado !== "cerrada" && <div className="acciones"><button className="btn" onClick={() => { if (!pr) { setMsg({ errores: ["Seleccione la prioridad"] }); return; } clasificar(s.id, nec, pr, sesion.correo, sesion.rol); setMsg({ ok: `Solicitud ${s.id} clasificada con prioridad ${pr}.` }); }}>Guardar clasificación</button>
        {s.prioridad && <button className="btn sec" onClick={() => irA(`asignacion?solicitud=${s.id}`)}>Asignar recursos</button>}</div>}
      {!edita && <p className="aviso info">Su rol permite consultar, pero no clasificar solicitudes.</p>}
      <Mensajes ok={msg.ok} errores={msg.errores} />
      <h3 style={{ marginTop: 14 }}>Línea de tiempo</h3>
      <ul className="linea-tiempo">{hist.map((h) => <li key={h.id}><b>{hora(h.ts)}</b> · {h.accion} — {h.detalle}<br /><span className="sub">{h.usuario}{h.dispositivo !== "web" ? ` · ${h.dispositivo}` : ""}</span></li>)}</ul>
    </div>
  );
}

// ---------- HU04 · HU05: Inventario ----------
export function Inventario({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const edita = puedeEditar(sesion.rol, "inventario");
  const [nuevo, setNuevo] = useState({ nombre: "", categoria: "", unidad: "", almacen: "", stock: "", minimo: "" });
  const [mov, setMov] = useState({ recurso: "", tipo: "salida" as TipoMovimiento, cantidad: "", motivo: "" });
  const [vista, setVista] = useState<"mov" | "nuevo">("mov");
  const [msg, setMsg] = useState<{ ok?: string; errores?: string[]; avisos?: string[] }>({});
  const almacen = (id: string) => e.almacenes.find((a) => a.id === id)?.nombre ?? id;
  const regRecurso = (ev: React.FormEvent) => { ev.preventDefault();
    const r = registrarRecurso({ nombre: nuevo.nombre, categoria: nuevo.categoria, unidad: nuevo.unidad, almacen: nuevo.almacen, stock: nuevo.stock === "" ? NaN : Number(nuevo.stock), minimo: nuevo.minimo === "" ? NaN : Number(nuevo.minimo) }, sesion.correo, sesion.rol);
    if (!r.ok) setMsg({ errores: r.errores }); else { setMsg({ ok: `Recurso ${r.valor} registrado.` }); setNuevo({ nombre: "", categoria: "", unidad: "", almacen: "", stock: "", minimo: "" }); } };
  const regMov = (ev: React.FormEvent) => { ev.preventDefault();
    if (!mov.recurso) { setMsg({ errores: ["Seleccione el recurso"] }); return; }
    const r = movimiento(mov.recurso, mov.tipo, mov.cantidad === "" ? NaN : Number(mov.cantidad), mov.motivo, sesion.correo, sesion.rol);
    if (!r.ok) setMsg({ errores: r.errores }); else { const rec = e.recursos.find((x) => x.id === mov.recurso)!; setMsg({ ok: `Movimiento registrado. Stock de ${rec.nombre}: ${r.valor.stock} ${rec.unidad}.`, avisos: r.valor.alerta ? [`Alerta: ${rec.nombre} está por debajo del stock mínimo (${rec.minimo}). Se notificó al responsable de almacén.`] : undefined }); setMov({ ...mov, cantidad: "", motivo: "" }); } };
  const criticos = e.recursos.filter((r) => nivelStock(r.stock, r.minimo) !== "disponible").length;
  return (
    <Pagina titulo="Inventario de recursos humanitarios" hu="HU04 · HU05" sub="Existencias por almacén, movimientos (kardex) y alertas de stock mínimo. El stock nunca puede quedar negativo.">
      <div className="rejilla c4" style={{ marginBottom: 16 }}>
        <Kpi etiqueta="Recursos registrados" valor={String(e.recursos.length)} detalle={`${e.almacenes.length} almacenes`} />
        <Kpi etiqueta="Bajo stock mínimo" valor={String(criticos)} detalle="alerta automática" color="#c0321f" />
        <Kpi etiqueta="Movimientos registrados" valor={String(e.movimientos.length)} detalle="trazables en el kardex" />
        <Kpi etiqueta="Órdenes de salida" valor={String(e.ordenes.length)} detalle="generadas por asignación" color="#1f5bc4" />
      </div>
      <Mensajes ok={msg.ok} errores={msg.errores} avisos={msg.avisos} />
      <div className="rejilla c21">
        <div className="tarjeta" style={{ padding: 0 }}><div className="tabla-scroll"><table aria-label="Existencias por recurso">
          <thead><tr><th>Código</th><th>Recurso</th><th>Categoría</th><th>Almacén</th><th className="num">Stock</th><th className="num">Mínimo</th><th>Nivel</th></tr></thead>
          <tbody>{e.recursos.map((r) => { const n = nivelStock(r.stock, r.minimo); return <tr key={r.id} data-recurso={r.id}><td><b>{r.id}</b></td><td>{r.nombre}</td><td>{r.categoria}</td><td>{almacen(r.almacenId)}</td><td className="num"><b>{r.stock}</b> {r.unidad}</td><td className="num">{r.minimo}</td>
            <td><div className="barra-nivel" aria-hidden="true"><span style={{ width: `${Math.min(100, (r.stock / Math.max(1, r.minimo)) * 60)}%`, background: COLOR_NIVEL[n] }} /></div><span className={`chip ${n === "disponible" ? "ok" : n === "crítico" ? "critico" : "bajo"}`}>{n[0].toUpperCase() + n.slice(1)}</span></td></tr>; })}</tbody>
        </table></div>
          <h3 style={{ padding: "14px 14px 0" }}>Últimos movimientos (kardex)</h3>
          <div className="tabla-scroll"><table aria-label="Kardex"><thead><tr><th>Hora</th><th>Tipo</th><th>Recurso</th><th className="num">Cant.</th><th className="num">Stock</th><th>Motivo</th><th>Usuario</th></tr></thead>
            <tbody>{e.movimientos.slice(0, 8).map((m) => <tr key={m.id}><td>{hora(m.ts)}</td><td>{m.tipo}</td><td>{e.recursos.find((r) => r.id === m.recursoId)?.nombre}</td><td className="num">{m.tipo === "salida" ? "−" : m.cantidad < 0 ? "" : "+"}{m.cantidad}</td><td className="num">{m.stockResultante}</td><td>{m.motivo}</td><td>{m.usuario.split("@")[0]}</td></tr>)}</tbody></table></div>
        </div>
        {edita ? <div className="tarjeta">
          <div className="pestanas" role="tablist"><button role="tab" aria-selected={vista === "mov"} className={`btn ${vista === "mov" ? "" : "sec"}`} onClick={() => { setVista("mov"); setMsg({}); }}>Movimiento</button><button role="tab" aria-selected={vista === "nuevo"} className={`btn ${vista === "nuevo" ? "" : "sec"}`} onClick={() => { setVista("nuevo"); setMsg({}); }}>Nuevo recurso</button></div>
          {vista === "mov" ? <form onSubmit={regMov} noValidate aria-label="Registrar movimiento">
            <Campo id="m-rec" etiqueta="Recurso *"><select id="m-rec" value={mov.recurso} onChange={(ev) => setMov({ ...mov, recurso: ev.target.value })}><option value="">— Seleccione —</option>{e.recursos.map((r) => <option key={r.id} value={r.id}>{r.nombre} ({r.stock} {r.unidad})</option>)}</select></Campo>
            <Campo id="m-tipo" etiqueta="Tipo *"><select id="m-tipo" value={mov.tipo} onChange={(ev) => setMov({ ...mov, tipo: ev.target.value as TipoMovimiento })}><option value="ingreso">Ingreso</option><option value="salida">Salida</option><option value="ajuste">Ajuste (+/−)</option></select></Campo>
            <Campo id="m-cant" etiqueta="Cantidad *"><input id="m-cant" inputMode="numeric" value={mov.cantidad} onChange={(ev) => setMov({ ...mov, cantidad: ev.target.value })} /></Campo>
            <Campo id="m-mot" etiqueta="Motivo *"><input id="m-mot" value={mov.motivo} onChange={(ev) => setMov({ ...mov, motivo: ev.target.value })} placeholder="Donación, despacho, conteo físico…" /></Campo>
            <button className="btn grande" type="submit">Registrar movimiento</button>
          </form> : <form onSubmit={regRecurso} noValidate aria-label="Registrar recurso">
            <Campo id="n-nom" etiqueta="Nombre del recurso *"><input id="n-nom" value={nuevo.nombre} onChange={(ev) => setNuevo({ ...nuevo, nombre: ev.target.value })} /></Campo>
            <div className="rejilla c2" style={{ gap: 10 }}>
              <Campo id="n-cat" etiqueta="Categoría *"><select id="n-cat" value={nuevo.categoria} onChange={(ev) => setNuevo({ ...nuevo, categoria: ev.target.value })}><option value="">—</option>{["Agua", "Alimentos", "Abrigo", "Higiene", "Techo", "Salud", "Equipos"].map((x) => <option key={x}>{x}</option>)}</select></Campo>
              <Campo id="n-uni" etiqueta="Unidad *"><input id="n-uni" value={nuevo.unidad} onChange={(ev) => setNuevo({ ...nuevo, unidad: ev.target.value })} placeholder="und., bid., kits" /></Campo>
            </div>
            <Campo id="n-alm" etiqueta="Almacén *"><select id="n-alm" value={nuevo.almacen} onChange={(ev) => setNuevo({ ...nuevo, almacen: ev.target.value })}><option value="">— Seleccione —</option>{e.almacenes.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select></Campo>
            <div className="rejilla c2" style={{ gap: 10 }}>
              <Campo id="n-stock" etiqueta="Stock inicial *"><input id="n-stock" inputMode="numeric" value={nuevo.stock} onChange={(ev) => setNuevo({ ...nuevo, stock: ev.target.value })} /></Campo>
              <Campo id="n-min" etiqueta="Stock mínimo *"><input id="n-min" inputMode="numeric" value={nuevo.minimo} onChange={(ev) => setNuevo({ ...nuevo, minimo: ev.target.value })} /></Campo>
            </div>
            <button className="btn grande" type="submit">Registrar recurso</button>
          </form>}
        </div> : <div className="tarjeta"><p className="aviso info">Su rol permite consultar el inventario, pero no registrar movimientos.</p></div>}
      </div>
    </Pagina>
  );
}

// ---------- HU06: Asignación de recursos ----------
export function Asignacion({ sesion }: { sesion: Sesion }) {
  const e = useEstado();
  const edita = puedeEditar(sesion.rol, "asignacion") && sesion.rol !== "almacen";
  const elegibles = ordenarBandeja(e.solicitudes.filter((s) => s.prioridad && (s.estado === "pendiente" || s.estado === "asignada" || s.estado === "en proceso")));
  const [solId, setSolId] = useState<string>(parametro("solicitud") ?? elegibles[0]?.id ?? "");
  const [cant, setCant] = useState<Record<string, string>>({});
  const [ins, setIns] = useState("INS-01");
  const [resp, setResp] = useState("Luis Huamán");
  const [entrega, setEntrega] = useState("Hoy, en el día");
  const [msg, setMsg] = useState<{ ok?: string; errores?: string[] }>({});
  const s = e.solicitudes.find((x) => x.id === solId);
  const lineas = Object.entries(cant).map(([recursoId, v]) => ({ recursoId, cantidad: v === "" ? 0 : Number(v) }));
  const errLinea = (id: string) => { const r = e.recursos.find((x) => x.id === id)!; const v = Number(cant[id] || 0); if (!cant[id]) return null; if (!Number.isInteger(v) || v < 0) return "Cantidad inválida"; if (v > r.stock) return `Stock insuficiente de ${r.nombre}: solicita ${v}, disponible ${r.stock}`; return null; };
  const hayError = e.recursos.some((r) => errLinea(r.id));
  const confirmar = () => { const r = asignar(solId, lineas, ins, resp, entrega, sesion.correo, sesion.rol); if (!r.ok) setMsg({ errores: r.errores }); else { setMsg({ ok: `Asignación confirmada. Orden de salida ${r.valor} generada; la solicitud ${solId} pasa a «Asignada».` }); setCant({}); } };
  const ultima = e.ordenes.find((o) => o.solicitudId === solId);
  const imprimir = () => { if (!ultima) return; const w = window.open("", "_blank"); if (!w) return; w.document.write(`<html><head><title>${ultima.id}</title></head><body style="font-family:Arial;padding:30px"><h2>Orden de salida ${ultima.id}</h2><p>Solicitud: ${ultima.solicitudId}<br>Institución: ${e.instituciones.find((i) => i.id === ultima.institucionId)?.nombre}<br>Responsable: ${ultima.responsable}<br>Entrega: ${ultima.entrega}<br>Fecha: ${fh(ultima.ts)}</p><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Recurso</th><th>Cantidad</th></tr>${ultima.lineas.map((l) => `<tr><td>${l.nombre}</td><td>${l.cantidad} ${l.unidad}</td></tr>`).join("")}</table><p style="margin-top:60px">Firma de quien entrega ____________ &nbsp;&nbsp; Firma de quien recibe ____________</p><script>print()</script></body></html>`); w.document.close(); };
  return (
    <Pagina titulo="Asignación de recursos" hu="HU06" sub="Vincula recursos del inventario a una solicitud clasificada, valida el stock en línea y genera la orden de salida.">
      {!elegibles.length ? <p className="aviso info">No hay solicitudes clasificadas por atender.</p> : <div className="rejilla c12">
        <div className="tarjeta">
          <Campo id="a-sol" etiqueta="Solicitud"><select id="a-sol" value={solId} onChange={(ev) => { setSolId(ev.target.value); setCant({}); setMsg({}); }}>{elegibles.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.necesidad} · {x.prioridad} · {x.sector}</option>)}</select></Campo>
          {s && <><p style={{ fontSize: ".9rem" }}><ChipPrioridad p={s.prioridad} /> <ChipEstado e={s.estado} /><br /><b>Necesidad:</b> {s.necesidad}<br /><b>Sector:</b> {s.sector}<br /><b>Afectados:</b> ≈ {s.afectados}<br />{s.descripcion}</p>
            <h3>Órdenes de salida de esta solicitud</h3>
            {e.ordenes.filter((o) => o.solicitudId === s.id).map((o) => <div key={o.id} className="ficha"><b>{o.id}</b> · {fh(o.ts)}<br />{o.lineas.map((l) => `${l.cantidad} ${l.unidad} ${l.nombre}`).join(", ")}</div>)}
            {ultima && <button className="btn sec" onClick={imprimir}>Imprimir orden {ultima.id}</button>}</>}
        </div>
        <div className="tarjeta">
          <h2>Recursos a asignar</h2>
          <div className="tabla-scroll"><table aria-label="Recursos disponibles"><thead><tr><th>Recurso</th><th className="num">Disponible</th><th style={{ width: 130 }}>Cantidad</th><th>Validación</th></tr></thead>
            <tbody>{e.recursos.map((r) => { const er = errLinea(r.id); return <tr key={r.id}><td>{r.nombre}<div className="sub" style={{ margin: 0, fontSize: ".78rem" }}>{e.almacenes.find((a) => a.id === r.almacenId)?.nombre}</div></td><td className="num">{r.stock} {r.unidad}</td>
              <td><label className="sr" htmlFor={`q-${r.id}`}>{r.nombre}</label><input id={`q-${r.id}`} aria-label={r.nombre} inputMode="numeric" value={cant[r.id] ?? ""} disabled={!edita} onChange={(ev) => setCant({ ...cant, [r.id]: ev.target.value })} aria-invalid={!!er} /></td>
              <td>{cant[r.id] ? (er ? <span className="chip critico">✕ {er.startsWith("Stock") ? "Stock insuficiente" : er}</span> : <span className="chip ok">✓ Suficiente</span>) : ""}</td></tr>; })}</tbody></table></div>
          {hayError && <div className="aviso mal" role="alert">{e.recursos.map((r) => errLinea(r.id)).filter(Boolean).map((x) => <div key={x!}>{x}</div>)}</div>}
          <div className="rejilla c3" style={{ gap: 10, marginTop: 10 }}>
            <Campo id="a-ins" etiqueta="Institución del despacho"><select id="a-ins" value={ins} onChange={(ev) => setIns(ev.target.value)}>{e.instituciones.filter((i) => i.activa).map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}</select></Campo>
            <Campo id="a-resp" etiqueta="Responsable"><input id="a-resp" value={resp} onChange={(ev) => setResp(ev.target.value)} /></Campo>
            <Campo id="a-ent" etiqueta="Entrega estimada"><input id="a-ent" value={entrega} onChange={(ev) => setEntrega(ev.target.value)} /></Campo>
          </div>
          <Mensajes ok={msg.ok} errores={msg.errores} />
          {edita ? <button className="btn grande" disabled={hayError || !lineas.some((l) => l.cantidad > 0)} onClick={confirmar}>Confirmar asignación</button> : <p className="aviso info">Solo el coordinador de emergencias confirma asignaciones; su rol permite consultar.</p>}
        </div>
      </div>}
    </Pagina>
  );
}
