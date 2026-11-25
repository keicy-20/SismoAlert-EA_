"""Auditoría automática de usabilidad/accesibilidad sobre el prototipo (WCAG 2.2: etiquetas, contraste, objetivos táctiles)."""
import json
from playwright.sync_api import sync_playwright
URL = 'http://localhost:4173'; CL = 'Sismo2026!'
JS = r"""() => {
  const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g); if (!m) return null; const [r,g,b] = m.slice(0,3).map(Number).map(v => { v/=255; return v<=0.03928? v/12.92 : Math.pow((v+0.055)/1.055,2.4); }); return 0.2126*r+0.7152*g+0.0722*b; };
  const fondo = (el) => { while (el) { const c = getComputedStyle(el).backgroundColor; if (c && !c.includes('rgba(0, 0, 0, 0)') && c !== 'transparent') { const a = c.match(/rgba\([^)]*,\s*([\d.]+)\)/); if (!a || Number(a[1]) > 0.9) return c; } el = el.parentElement; } return 'rgb(255,255,255)'; };
  const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const ctrls = [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].filter(visible);
  const sinEtiqueta = ctrls.filter(c => !(c.labels && c.labels.length) && !c.getAttribute('aria-label') && !c.getAttribute('aria-labelledby'));
  const inter = [...document.querySelectorAll('button, a[href], input:not([type=checkbox]):not([type=radio]):not([type=file]), select, [role=button]')].filter(visible).filter(e => !e.closest('svg') || e.getAttribute('role') === 'button');
  const pequenos = inter.filter(e => { const r = e.getBoundingClientRect(); return r.height < 24 || r.width < 24; });
  const menos44 = inter.filter(e => e.getBoundingClientRect().height < 44);
  const textos = [...document.querySelectorAll('p, span, td, th, label, button, a, h1, h2, h3, li, b, small, div')].filter(e => visible(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1));
  let fallos = []; const ratios = [];
  for (const e of textos) { const s = getComputedStyle(e); const l1 = lum(s.color), l2 = lum(fondo(e)); if (l1 == null || l2 == null) continue; const r = (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05); const grande = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700); ratios.push(r); if (r < (grande ? 3 : 4.5)) fallos.push({ t: e.textContent.trim().slice(0,40), r: Math.round(r*100)/100, color: s.color, fondo: fondo(e) }); }
  const imgsSinAlt = [...document.querySelectorAll('img')].filter(i => !i.hasAttribute('alt')).length;
  const svgsSinNombre = [...document.querySelectorAll('svg[role=img]')].filter(s => !s.getAttribute('aria-label')).length;
  return { controles: ctrls.length, sinEtiqueta: sinEtiqueta.map(c => c.id || c.name || c.outerHTML.slice(0,60)), interactivos: inter.length, menores24: pequenos.length, menores44: menos44.length, textos: textos.length, fallosContraste: fallos.slice(0,8), nFallosContraste: fallos.length, contrasteMin: Math.round(Math.min(...ratios)*100)/100, imgsSinAlt, svgsSinNombre, h1: document.querySelectorAll('h1').length, lang: document.documentElement.lang };
}"""
pantallas = [('coordinador@sismoalert.pe', ['tablero', 'reportes', 'asignacion?solicitud=SOL-0002', 'coordinacion', 'mapa', 'historial']), ('almacen@sismoalert.pe', ['inventario']), ('admin@sismoalert.pe', ['instituciones', 'usuarios', 'calidad'])]
res = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1366, 'height': 820}); pg = ctx.new_page()
    pg.goto(URL + '/'); res['login'] = pg.evaluate(JS)
    for correo, rutas in pantallas:
        pg.goto(URL + '/'); pg.evaluate("sessionStorage.clear()"); pg.reload()
        pg.get_by_label('Correo institucional').fill(correo); pg.get_by_label('Contraseña').fill(CL); pg.get_by_role('button', name='Ingresar').click(); pg.wait_for_selector('#titulo-pagina')
        for r in rutas:
            pg.goto(URL + '/#/' + r); pg.reload(); pg.wait_for_selector('#titulo-pagina'); pg.wait_for_timeout(250)
            if r == 'reportes': pg.get_by_role('button', name='+ Registrar reporte').click()
            res[r.split('?')[0]] = pg.evaluate(JS)
    # móvil (PWA)
    m = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pg = m.new_page()
    pg.goto(URL + '/'); pg.get_by_label('Correo institucional').fill('campo@sismoalert.pe'); pg.get_by_label('Contraseña').fill(CL); pg.get_by_role('button', name='Ingresar').click(); pg.wait_for_selector('#titulo-pagina')
    res['campo_tareas'] = pg.evaluate(JS); pg.get_by_role('tab', name='Reportar').click(); res['campo_reportar'] = pg.evaluate(JS); pg.get_by_role('tab', name='Pendientes (0)').click(); res['campo_pendientes'] = pg.evaluate(JS)
    # Navegación solo con teclado: ¿se alcanza el botón Ingresar con Tab?
    pg2 = b.new_page(); pg2.goto(URL + '/'); pasos = 0; alcanzado = False
    for _ in range(30):
        pg2.keyboard.press('Tab'); pasos += 1
        if pg2.evaluate("document.activeElement && document.activeElement.textContent.trim() === 'Ingresar'"): alcanzado = True; break
    res['teclado'] = {'ingresar_alcanzado': alcanzado, 'tabs': pasos}
    b.close()
json.dump(res, open('/home/claude/localtools/auditoria.json', 'w'), indent=1, ensure_ascii=False)
for k, v in res.items():
    if k == 'teclado': print(k, v); continue
    print(f"{k:18} ctrl={v['controles']:3} sinEtiq={len(v['sinEtiqueta'])} inter={v['interactivos']:3} <24px={v['menores24']} <44px={v['menores44']:2} contrasteMin={v['contrasteMin']} fallosContr={v['nFallosContraste']} svgSinNombre={v['svgsSinNombre']} h1={v['h1']}")
    if v['sinEtiqueta']: print('   sin etiqueta:', v['sinEtiqueta'])
    if v['fallosContraste']: print('   contraste:', v['fallosContraste'][:3])
