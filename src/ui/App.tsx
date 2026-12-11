import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { get, actualizar } from "../data/store";
import { historial } from "../data/api";
import { puedeVer, registrarIntento, estaBloqueado, hashClave, NOMBRE_ROL, type Rol } from "../domain/seguridad";
import { CLAVE_DEMO } from "../data/semilla";
import { useEstado } from "./comunes";
import { fijarSesionSync, enLinea, suscribirCola, sincronizar } from "../data/campo";
import * as P from "../pages";
import { supabaseActivo, entrarSupabase, reanudarSupabase, salirSupabase, programarEnvio, leerEstadoBD, suscribirBD } from "../data/supabase";

function useBD() { return useSyncExternalStore(suscribirBD, leerEstadoBD); }

export interface Sesion { correo: string; nombre: string; rol: Rol; institucionId?: string }

interface Ruta { ruta: string; texto: string; modulo: string; grupo: string; icono: string; comp: (s: Sesion) => ReactNode }
export const RUTAS: Ruta[] = [
  { ruta: "tablero", texto: "Panel de control", modulo: "tablero", grupo: "Operación", icono: "▦", comp: (s) => <P.Tablero sesion={s} /> },
  { ruta: "reportes", texto: "Reportes y solicitudes", modulo: "reportes", grupo: "Operación", icono: "!", comp: (s) => <P.Reportes sesion={s} /> },
  { ruta: "inventario", texto: "Inventario", modulo: "inventario", grupo: "Operación", icono: "▤", comp: (s) => <P.Inventario sesion={s} /> },
  { ruta: "asignacion", texto: "Asignación de recursos", modulo: "asignacion", grupo: "Operación", icono: "⇄", comp: (s) => <P.Asignacion sesion={s} /> },
  { ruta: "coordinacion", texto: "Coordinación multiagencia", modulo: "coordinacion", grupo: "Operación", icono: "☰", comp: (s) => <P.Coordinacion sesion={s} /> },
  { ruta: "mapa", texto: "Mapa y trazabilidad", modulo: "mapa", grupo: "Operación", icono: "⌖", comp: (s) => <P.MapaPagina sesion={s} /> },
  { ruta: "campo", texto: "App de campo (PWA)", modulo: "campo", grupo: "Campo", icono: "◉", comp: (s) => <P.Campo sesion={s} /> },
  { ruta: "instituciones", texto: "Instituciones", modulo: "instituciones", grupo: "Administración", icono: "⌂", comp: (s) => <P.Instituciones sesion={s} /> },
  { ruta: "historial", texto: "Historial de operaciones", modulo: "historial", grupo: "Administración", icono: "⟲", comp: () => <P.Historial /> },
  { ruta: "usuarios", texto: "Usuarios y roles", modulo: "usuarios", grupo: "Administración", icono: "☺", comp: (s) => <P.Usuarios sesion={s} /> },
  { ruta: "calidad", texto: "Rendimiento y accesibilidad", modulo: "calidad", grupo: "Administración", icono: "◐", comp: () => <P.Calidad /> },
];

function useRuta() {
  const [r, setR] = useState(() => location.hash.replace(/^#\/?/, "").split("?")[0]);
  useEffect(() => { const f = () => setR(location.hash.replace(/^#\/?/, "").split("?")[0]); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return r;
}
export function irA(ruta: string) { location.hash = "#/" + ruta; }
export function parametro(nombre: string): string | null { const q = location.hash.split("?")[1]; return q ? new URLSearchParams(q).get(nombre) : null; }

export default function App() {
  const e = useEstado();
  const [sesion, setSesion] = useState<Sesion | null>(() => { try { return JSON.parse(sessionStorage.getItem("sismoalert:sesion") ?? "null"); } catch { return null; } });
  const ruta = useRuta();
  const bd = useBD();
  const [online, setOnline] = useState(enLinea());
  // Con Supabase: al recargar la página se retoma la sesión guardada (o se vuelve a pedir el ingreso)
  useEffect(() => {
    if (!supabaseActivo || !sesion) return;
    void reanudarSupabase().then((ok) => { if (!ok) { sessionStorage.removeItem("sismoalert:sesion"); setSesion(null); } });
  }, []);
  useEffect(() => { const f = () => setOnline(enLinea()); addEventListener("online", f); addEventListener("offline", f); const d = suscribirCola(f); return () => { removeEventListener("online", f); removeEventListener("offline", f); d(); }; }, []);
  useEffect(() => { document.documentElement.classList.toggle("alto-contraste", e.ajustes.altoContraste); document.documentElement.classList.toggle("texto-grande", e.ajustes.textoGrande); }, [e.ajustes]);
  useEffect(() => {
    fijarSesionSync(sesion ? { correo: sesion.correo, rol: sesion.rol, institucionId: sesion.institucionId } : null);
    if (!sesion) return;
    const f = () => { void sincronizar(); programarEnvio(); };
    addEventListener("online", f); const t = setInterval(f, 4000);
    return () => { removeEventListener("online", f); clearInterval(t); };
  }, [sesion]);

  if (ruta === "acerca") return <P.Acerca />;
  if (!sesion) return <Login onEntrar={(s) => { sessionStorage.setItem("sismoalert:sesion", JSON.stringify(s)); setSesion(s); irA(s.rol === "campo" ? "campo" : s.rol === "institucion" ? "coordinacion" : "tablero"); }} />;

  const visibles = RUTAS.filter((r) => puedeVer(sesion.rol, r.modulo));
  const actual = RUTAS.find((r) => r.ruta === ruta);
  const permitido = actual && puedeVer(sesion.rol, actual.modulo);
  if (!actual) setTimeout(() => irA(visibles[0].ruta));
  const destino = actual ? (permitido ? actual.comp(sesion) : <P.Denegado />) : null;
  const salir = async () => { actualizar((x) => historial(x, sesion.correo, "cerrar sesión", "usuario", sesion.correo, "Fin de sesión")); if (supabaseActivo) await salirSupabase(); sessionStorage.removeItem("sismoalert:sesion"); setSesion(null); irA("login"); };
  const grupos = [...new Set(visibles.map((v) => v.grupo))];
  const ini = sesion.nombre.split(" ").filter((w) => /^[A-ZÁÉÍÓÚ]/.test(w)).slice(0, 2).map((w) => w[0]).join("");

  return (
    <div className="app">
      <a className="saltar" href="#contenido" onClick={(ev) => { ev.preventDefault(); document.getElementById("titulo-pagina")?.focus(); }}>Saltar al contenido</a>
      <aside className="lateral" aria-label="Menú lateral">
        <div className="marca"><div className="logo" aria-hidden="true">SA</div><div><b>SismoAlert EA</b><small>Coordinación logística · El Agustino</small></div></div>
        <nav className="nav" aria-label="Navegación principal">
          {grupos.map((g) => <div key={g}><div className="grupo">{g}</div>{visibles.filter((v) => v.grupo === g).map((v) => <a key={v.ruta} href={`#/${v.ruta}`} aria-current={ruta === v.ruta ? "page" : undefined}><span className="ico" aria-hidden="true">{v.icono}</span>{v.texto}</a>)}</div>)}
          <div className="grupo">Ayuda</div><a href="#/acerca"><span className="ico" aria-hidden="true">?</span>Acerca del prototipo</a>
        </nav>
        <div className="pie"><span className="punto" style={{ background: online ? "#3ccf7a" : "#f2a900" }} /> {online ? (bd.modo === "supabase" ? "Base de datos Supabase en línea" : "Servidor central en línea") : "Sin conexión"}<br />{bd.modo === "supabase" ? "PostgreSQL · datos ficticios" : "Prototipo académico · datos ficticios"}</div>
      </aside>
      <div className="principal">
        <header className="barra">
          <div className="estado" aria-live="polite"><span className="punto" style={{ background: online ? "#1d7a43" : "#c0321f" }} aria-hidden="true" />{online ? "En línea" : "Sin conexión: los registros de campo se guardan en el dispositivo"}{online && bd.modo === "supabase" && <span className="sub" style={{ marginLeft: 8 }}>· Supabase{bd.enviando ? " · guardando…" : bd.ultimaSync ? ` · sincronizado ${new Date(bd.ultimaSync).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : ""}</span>}</div>
          <div className="usuario"><div className="av" aria-hidden="true">{ini || "U"}</div><span><b>{sesion.nombre}</b><br />{NOMBRE_ROL[sesion.rol]}</span><button className="btn sec chico" onClick={salir}>Cerrar sesión</button></div>
        </header>
        <main id="contenido" className="contenido">{bd.error && <div className="aviso mal" role="alert">{bd.error}</div>}{destino}</main>
      </div>
    </div>
  );
}

const DEMO: [string, string][] = [["coordinador@sismoalert.pe", "Coordinadora"], ["almacen@sismoalert.pe", "Almacén"], ["bomberos@sismoalert.pe", "Bomberos"], ["campo@sismoalert.pe", "Brigadista (PWA)"], ["admin@sismoalert.pe", "Administrador"], ["supervisor@sismoalert.pe", "Supervisor"], ["consulta@sismoalert.pe", "Consulta"]];

function Login({ onEntrar }: { onEntrar: (s: Sesion) => void }) {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [errCampos, setErrCampos] = useState<{ correo?: string; clave?: string }>({});
  useEffect(() => { document.title = "Iniciar sesión · SismoAlert EA"; }, []);
  const entrar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const c = correo.trim().toLowerCase();
    const ec = { correo: !/^\S+@\S+\.\S+$/.test(c) ? "Ingrese un correo válido" : undefined, clave: !clave ? "Ingrese su contraseña" : undefined };
    setErrCampos(ec); if (ec.correo || ec.clave) return;
    const e = get(); const ahora = Date.now();
    const int = e.intentos[c] ?? { fallidos: 0, bloqueadoHasta: null };
    if (estaBloqueado(int, ahora)) { setMsg(`Cuenta bloqueada temporalmente por intentos fallidos. Intente nuevamente en ${Math.ceil((int.bloqueadoHasta! - ahora) / 60000)} min.`); return; }
    if (supabaseActivo) {
      const r = await entrarSupabase(c, clave);
      if (!r.ok && !r.credenciales) { setMsg(`No se pudo conectar con la base de datos: ${r.error}`); return; }
      const nuevoS = registrarIntento(int, r.ok, ahora);
      const detalle = r.ok ? `Rol ${r.usuario.rol} · Supabase Auth` : `Intento ${nuevoS.fallidos}`;
      actualizar((s) => { s.intentos[c] = nuevoS; historial(s, c, r.ok ? "inicio de sesión" : "inicio de sesión fallido", "usuario", c, detalle); });
      if (!r.ok) { setMsg(estaBloqueado(nuevoS, ahora) ? "Cuenta bloqueada 15 minutos tras 5 intentos fallidos." : `Correo o contraseña incorrectos (intento ${nuevoS.fallidos} de 5).`); return; }
      onEntrar({ correo: r.usuario.correo, nombre: r.usuario.nombre, rol: r.usuario.rol, institucionId: r.usuario.institucionId });
      return;
    }
    const u = e.usuarios.find((x) => x.correo === c && x.activo);
    const ok = !!u && u.hash === (await hashClave(clave));
    const nuevo = registrarIntento(int, ok, ahora);
    actualizar((s) => { s.intentos[c] = nuevo; historial(s, c, ok ? "inicio de sesión" : "inicio de sesión fallido", "usuario", c, ok ? `Rol ${u!.rol}` : `Intento ${nuevo.fallidos}`); });
    if (!ok) { setMsg(estaBloqueado(nuevo, ahora) ? "Cuenta bloqueada 15 minutos tras 5 intentos fallidos." : `Correo o contraseña incorrectos (intento ${nuevo.fallidos} de 5).`); return; }
    onEntrar({ correo: u!.correo, nombre: u!.nombre, rol: u!.rol, institucionId: u!.institucionId });
  };
  return (
    <main className="login">
      <div className="lado">
        <div className="marca"><div className="logo" style={{ width: 48, height: 48 }}>SA</div><div><b style={{ fontSize: "1.2rem" }}>SismoAlert EA</b><small>Sistema web y PWA de coordinación logística</small></div></div>
        <div><div style={{ fontSize: "2.1rem", fontWeight: 800, lineHeight: 1.2, maxWidth: 560 }}>Coordinación y trazabilidad de la respuesta logística multiagencia ante sismos</div>
          <p style={{ color: "#c9d6e3", maxWidth: 540, fontSize: "1.05rem" }}>Registro de emergencias, inventario de ayuda humanitaria, asignación de responsables y seguimiento en una sola plataforma, también en campo y sin conexión.</p></div>
        <div style={{ fontSize: ".8rem", color: "#9fb4c8" }}>Distrito de El Agustino · Lima · Prototipo académico — Taller de Proyectos 2</div>
      </div>
      <form className="caja" onSubmit={entrar} noValidate aria-labelledby="t-login">
        <h1 id="t-login">Iniciar sesión</h1>
        <p className="sub">Acceso exclusivo para personal autorizado de las instituciones participantes.</p>
        <div className="campo"><label htmlFor="correo">Correo institucional</label><input id="correo" type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} aria-invalid={!!errCampos.correo} aria-describedby={errCampos.correo ? "correo-error" : undefined} />{errCampos.correo && <div className="error" id="correo-error">{errCampos.correo}</div>}</div>
        <div className="campo"><label htmlFor="clave">Contraseña</label><input id="clave" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} aria-invalid={!!errCampos.clave} aria-describedby={errCampos.clave ? "clave-error" : undefined} />{errCampos.clave && <div className="error" id="clave-error">{errCampos.clave}</div>}</div>
        <div aria-live="assertive">{msg && <div className="aviso mal" role="alert">{msg}</div>}</div>
        <button className="btn grande" type="submit">Ingresar</button>
        <div className="demo"><b>Cuentas de demostración</b> (contraseña <code>{CLAVE_DEMO}</code>):<br />
          {DEMO.map(([c, n], i) => <span key={c}>{i > 0 && " · "}<button type="button" onClick={() => { setCorreo(c); setClave(CLAVE_DEMO); }}>{n}</button></span>)}
          <br /><a href="#/acerca">Acerca del prototipo y mapa de pantallas</a></div>
        <p className="sub" style={{ fontSize: ".78rem" }}>Tras 5 intentos fallidos la cuenta se bloquea 15 minutos. Los permisos dependen del rol (7 perfiles).</p>
      </form>
    </main>
  );
}
