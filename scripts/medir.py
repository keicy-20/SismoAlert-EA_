"""Mide las 4 métricas de rendimiento del PA3 sobre el prototipo compilado."""
import json, gzip, os, statistics, time
from playwright.sync_api import sync_playwright
URL = 'http://localhost:4173'; CL = 'Sismo2026!'
R = {}
def p95(v): v = sorted(v); return v[max(0, -(-95 * len(v) // 100) - 1)]
def resumen(v): return {'n': len(v), 'prom': round(statistics.mean(v), 1), 'mediana': round(statistics.median(v), 1), 'p95': round(p95(v), 1), 'min': round(min(v), 1), 'max': round(max(v), 1), 'valores': [round(x, 1) for x in v]}

def login(pg, correo):
    pg.goto(URL + '/'); pg.get_by_label('Correo institucional').fill(correo); pg.get_by_label('Contraseña').fill(CL)
    pg.get_by_role('button', name='Ingresar').click(); pg.wait_for_selector('#titulo-pagina')

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    # ---- MR1 · Tiempo de carga inicial ----
    for perfil in ['escritorio', 'movil']:
        fcp, carga = [], []
        for i in range(20):
            ctx = b.new_context(viewport={'width': 1366, 'height': 820} if perfil == 'escritorio' else {'width': 390, 'height': 844}, is_mobile=perfil == 'movil')
            pg = ctx.new_page()
            if perfil == 'movil':
                cdp = ctx.new_cdp_session(pg)
                cdp.send('Network.enable'); cdp.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 150, 'downloadThroughput': 1.6 * 1024 * 1024 / 8, 'uploadThroughput': 750 * 1024 / 8})
                cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
            pg.goto(URL + '/', wait_until='load'); pg.wait_for_selector('#t-login')
            m = pg.evaluate("""() => { const n = performance.getEntriesByType('navigation')[0]; const f = performance.getEntriesByName('first-contentful-paint')[0];
              return { fcp: f ? f.startTime : 0, load: n.loadEventEnd - n.startTime, interactivo: performance.now() }; }""")
            fcp.append(m['fcp']); carga.append(m['interactivo']); ctx.close()
        R[f'MR1_{perfil}'] = {'fcp': resumen(fcp), 'listo': resumen(carga)}
    # ---- MR2 · Tiempo de respuesta de operaciones ----
    ctx = b.new_context(viewport={'width': 1366, 'height': 820}); pg = ctx.new_page(); login(pg, 'coordinador@sismoalert.pe')
    ops = {'Registrar reporte': [], 'Filtrar bandeja': [], 'Confirmar asignación': [], 'Cambiar de pantalla': []}
    for i in range(20):
        pg.goto(URL + '/#/reportes'); pg.wait_for_selector('#titulo-pagina')
        pg.get_by_role('button', name='+ Registrar reporte').click()
        pg.get_by_label('Tipo de emergencia *').select_option('Heridos'); pg.get_by_label('Descripción * (mín. 10 caracteres)').fill(f'Persona herida número {i} en la vía')
        pg.get_by_label('Sector *').select_option('San Pedro'); pg.get_by_label('Latitud *').fill(f'{-12.0552 + i*0.0006:.6f}'); pg.get_by_label('Longitud *').fill('-77.000800'); pg.get_by_label('Personas afectadas (aprox.) *').fill('1'); pg.get_by_label('salud').check()
        t = pg.evaluate("performance.now()"); pg.get_by_role('button', name='Guardar reporte').click(); pg.get_by_role('status').filter(has_text='Reporte registrado').wait_for(); ops['Registrar reporte'].append(pg.evaluate("performance.now()") - t)
        t = pg.evaluate("performance.now()"); pg.get_by_label('Prioridad', exact=True).select_option('alta' if i % 2 else 'sin clasificar'); pg.wait_for_function("document.querySelectorAll('tbody tr').length > 0"); ops['Filtrar bandeja'].append(pg.evaluate("performance.now()") - t)
        t = pg.evaluate("performance.now()"); pg.get_by_role('link', name='Inventario').click(); pg.get_by_role('heading', name='Inventario de recursos humanitarios').wait_for(); ops['Cambiar de pantalla'].append(pg.evaluate("performance.now()") - t)
        pg.goto(URL + '/#/asignacion?solicitud=SOL-0003'); pg.reload(); pg.wait_for_selector('#titulo-pagina')
        pg.get_by_role('textbox', name='Raciones alimentarias').fill('1')
        t = pg.evaluate("performance.now()"); pg.get_by_role('button', name='Confirmar asignación').click(); pg.get_by_role('status').filter(has_text='Asignación confirmada').wait_for(); ops['Confirmar asignación'].append(pg.evaluate("performance.now()") - t)
    R['MR2'] = {k: resumen(v) for k, v in ops.items()}
    pg.goto(URL + '/#/calidad'); pg.get_by_role('button', name='Ejecutar medición').click(); pg.wait_for_timeout(500)
    R['MR2_5000'] = pg.locator('.kpi').first.inner_text()
    # memoria tras recorrer pantallas
    for r in ['tablero', 'reportes', 'inventario', 'asignacion', 'coordinacion', 'mapa', 'historial', 'instituciones', 'calidad']:
        pg.goto(URL + '/#/' + r); pg.wait_for_timeout(150)
    R['MR4_heap_MB'] = round(pg.evaluate("performance.memory.usedJSHeapSize") / 1048576, 1)
    R['MR4_registros'] = pg.evaluate("JSON.parse(localStorage.getItem('sismoalert:v1')).solicitudes.length")
    R['MR4_localStorage_KB'] = round(pg.evaluate("localStorage.getItem('sismoalert:v1').length") / 1024, 1)
    ctx.close()
    # ---- MR3 · Sincronización ----
    tiempos, total, primer = [], 0, 0
    for ronda in range(5):
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, geolocation={'latitude': -12.0478, 'longitude': -77.0118}, permissions=['geolocation'])
        pg = ctx.new_page(); login(pg, 'campo@sismoalert.pe'); ctx.set_offline(True)
        pg.get_by_role('tab', name='Reportar').click()
        for i in range(10):
            pg.get_by_label('Tipo de emergencia *').select_option('Falta de agua'); pg.get_by_label('Descripción * (mín. 10 caracteres)').fill(f'Familias sin agua, registro {ronda}-{i}')
            pg.get_by_label('Sector *').select_option('Ancieta Alta'); pg.get_by_role('button', name='📍 Tomar ubicación GPS').click(); pg.get_by_text('Ubicación: -12').wait_for()
            pg.get_by_label('Personas afectadas (aprox.) *').fill('10'); pg.get_by_label('agua', exact=True).check(); n0 = pg.evaluate("document.body.innerText.split('Guardado localmente').length"); antes = pg.locator('[aria-live]').all_inner_texts(); pg.get_by_role('button', name='Guardar reporte').click()
            try: pg.wait_for_function("(a) => [...document.querySelectorAll('[aria-live]')].map(e => e.innerText).join('|') !== a && document.body.innerText.includes('Guardado localmente')", arg='|'.join(antes), timeout=5000)
            except Exception: print('FALLO', ronda, i, pg.locator('[aria-live]').all_inner_texts()); raise
        pg.get_by_role('tab', name='Pendientes (10)').click()
        t = time.time(); ctx.set_offline(False)
        pg.wait_for_function("document.querySelectorAll('[data-estado-sync=\"sincronizado\"]').length === 10", timeout=30000)
        tiempos.append((time.time() - t) * 1000)
        log = pg.evaluate("JSON.parse(localStorage.getItem('sismoalert:v1')).syncLog")
        nuevos = [l for l in log if l['usuario'] == 'campo@sismoalert.pe' and not l['uuid'].startswith('00000000')]
        total += len(nuevos); primer += len([l for l in nuevos if l['resultado'] == 'creado' and l['intento'] == 1])
        dup = pg.evaluate("(() => { const e = JSON.parse(localStorage.getItem('sismoalert:v1')); const u = e.reportes.map(r => r.uuid); return u.length - new Set(u).size; })()")
        R.setdefault('MR3_duplicados', 0); R['MR3_duplicados'] += dup
        ctx.close()
    R['MR3'] = {'tiempo_10_registros_ms': resumen(tiempos), 'registros': total, 'primer_intento': primer, 'tasa': round(primer / total * 100, 1)}
    b.close()
# ---- MR4 · tamaño de la aplicación ----
d = '/home/claude/localtools/dist/assets'
R['MR4_bundle'] = {f: {'KB': round(os.path.getsize(f'{d}/{f}') / 1024, 1), 'gzip_KB': round(len(gzip.compress(open(f'{d}/{f}', 'rb').read())) / 1024, 1)} for f in os.listdir(d)}
json.dump(R, open('/home/claude/localtools/metricas.json', 'w'), indent=1, ensure_ascii=False)
print(json.dumps({k: (v if not isinstance(v, dict) else {kk: (vv if not isinstance(vv, dict) else {x: y for x, y in vv.items() if x != 'valores'}) for kk, vv in v.items()}) for k, v in R.items()}, indent=1, ensure_ascii=False))
