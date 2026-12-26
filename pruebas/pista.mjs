/** Gastos: las etiquetas de la previsión y la cabecera no se pisan, la frase del % se lee entera y el gasto medio no se sale de su tarjeta, en cada skin, a 360 y 412 px, con la media al principio, en medio y al final. */
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { build, preview } from 'vite';
import { chromium } from 'playwright-core';

const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const HOY = '2026-11-11';
const CASOS = [
  { nombre: 'principio', gastos: [{ fecha: HOY, importe: 98000 }], entre: [0, 10] },
  { nombre: 'medio', gastos: [{ fecha: HOY, importe: 60 }], entre: [35, 65] },
  { nombre: 'final', gastos: [{ fecha: '2026-10-20', importe: 9000 }], entre: [85, 100] },
  { nombre: 'principio, con varios anuales este mes', gastos: [{ fecha: HOY, importe: 9000 }, ...['Seguro', 'Impuesto de circulación'].map(concepto => ({ fecha: HOY, importe: 412.35, categoria: 'seguro', concepto, recurrente: { cadaMeses: 12 } }))], entre: [0, 10], frase: /\d\.\d{3} %.*Seguro anual.*circulación anual/ }
];
let servidor, navegador, url;

before(async () => {
  await build({ logLevel: 'silent' });
  servidor = await preview({ logLevel: 'silent', preview: { port: 0, host: '127.0.0.1' } });
  url = servidor.resolvedUrls.local[0];
  navegador = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
});

after(async () => { await navegador?.close(); await new Promise(r => servidor ? servidor.httpServer.close(r) : r()); });

/** Por cada pista visible (panel y hoja «Por qué»): cajas del texto, posición de la media en % y su raya. */
const medir = () => [...document.querySelectorAll('.pista')].map(p => {
  const P = p.getBoundingClientRect(), caja = r => ({ izq: r.left - P.left, der: r.right - P.left, arriba: r.top - P.top, abajo: r.bottom - P.top });
  const etiquetas = [...p.querySelectorAll('.et')].map(e => { const r = document.createRange(); r.selectNodeContents(e); return { texto: e.textContent, ...caja(r.getBoundingClientRect()) }; });
  const raya = caja(p.querySelector('.media').getBoundingClientRect());
  return { ancho: P.width, etiquetas, raya, x: raya.izq / P.width * 100 };
});

/** Frase del %: su texto y las líneas que se salen de la barra, pisan las etiquetas o tocan lo de debajo. */
const medirFrase = () => {
  const p = document.querySelector('.panelG .pista p'), pista = p.parentElement, P = pista.getBoundingClientRect();
  const suelo = pista.nextElementSibling.getBoundingClientRect().top, techo = Math.max(...[...pista.querySelectorAll('.et')].map(e => e.getBoundingClientRect().bottom));
  const r = document.createRange(); r.selectNodeContents(p);
  const fallos = [...r.getClientRects()].flatMap(c => [
    c.right > P.right + 0.5 && `la frase se corta ${(c.right - P.right).toFixed(1)} px`,
    c.bottom > suelo && `la frase pisa lo de debajo ${(c.bottom - suelo).toFixed(1)} px`,
    c.top < techo && `la frase pisa las etiquetas ${(techo - c.top).toFixed(1)} px`
  ].filter(Boolean));
  return { texto: p.textContent, fallos };
};

/** Cabecera y «Gasto medio»: textos de la izquierda que tocan la previsión y textos que pasan del margen derecho. */
const medirPanel = () => {
  const cajas = q => [...document.querySelectorAll(q)].flatMap(e => {
    const nodos = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), lista = [];
    while (nodos.nextNode()) {
      const r = document.createRange(); r.selectNodeContents(nodos.currentNode);
      for (const c of r.getClientRects()) if (c.width > 1) lista.push({ texto: nodos.currentNode.data.trim(), izq: c.left, der: c.right, arriba: c.top, abajo: c.bottom });
    }
    return lista;
  });
  const salen = (q, contenedor) => {
    const limite = contenedor.getBoundingClientRect().right - parseFloat(getComputedStyle(contenedor).paddingRight);
    return cajas(q).filter(c => c.der > limite + 0.5).map(c => `«${c.texto}» se sale ${(c.der - limite).toFixed(1)} px`);
  };
  const prevision = cajas('.prev');
  const choques = cajas('.cabG, .heroe>div:first-child').flatMap(a => prevision.map(b => ({ a, b, x: Math.min(a.der, b.der) - Math.max(a.izq, b.izq), y: Math.min(a.abajo, b.abajo) - Math.max(a.arriba, b.arriba) }))).filter(c => c.x > 0 && c.y > 0);
  return [
    ...choques.map(c => `«${c.a.texto}» y «${c.b.texto}» se pisan ${c.x.toFixed(1)} px`),
    ...salen('.prev', document.querySelector('.heroe')),
    ...salen('.med', document.querySelector('.med').parentElement)
  ];
};

describe('textos de Gastos', { concurrency: true }, () => {
  test('un nombre con < o & se lee tal cual', async () => {
    const nombre = 'Seguro <b>coche</b> & moto';
    const pagina = await (await navegador.newContext({ viewport: { width: 360, height: 915 } })).newPage();
    await pagina.route(/\.glb$/, r => r.abort());
    await pagina.goto(`${url}?hoy=${HOY}&limpio&sin-sw#gastos`);
    await pagina.waitForFunction('window.__app && window.__app.listo', null, { timeout: 30000 });
    const textos = await pagina.evaluate(async g => {
      const { cliente, pantallas } = window.__app;
      await cliente.anotarGasto(g); await pantallas.gastos.pintar(); pantallas.gastos.abrirPorque();
      return ['.panelG .pista p', '.panelG .ult', '.hPorque'].map(q => document.querySelector(q).textContent);
    }, { fecha: HOY, importe: 300, categoria: 'seguro', concepto: nombre, recurrente: { cadaMeses: 12 } });
    assert.deepEqual(textos.map(t => t.includes(nombre)), [true, true, true], 'frase del %, últimos gastos y «Por qué»');
  });

  for (const caso of CASOS) test(`media al ${caso.nombre}`, async () => {
    const pagina = await (await navegador.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    await pagina.route(/\.glb$/, r => r.abort());
    await pagina.goto(`${url}?hoy=${HOY}&limpio&sin-sw#gastos`);
    await pagina.waitForFunction('window.__app && window.__app.listo', null, { timeout: 30000 });
    await pagina.evaluate(async gastos => {
      const { cliente, pantallas } = window.__app;
      for (const g of gastos) await cliente.anotarGasto({ categoria: 'mantenimiento', concepto: 'Ejemplo', ...g });
      await pantallas.gastos.pintar(); pantallas.gastos.abrirPorque();
    }, caso.gastos);
    const skins = await pagina.evaluate(() => {
      for (const t of [window.TEMA_BASE, ...Object.values(window.TEMAS)]) if (t.fuentes?.titulo) t.fuentes.titulo = t.fuentes.titulo.replace('"Inter Display",', ''); // la app no incluye esa fuente
      return Object.keys(window.TEMAS);
    });
    assert.ok(skins.length >= 6, `skins ${skins.length}`);
    const fallos = [];
    for (const skin of skins) {
      await pagina.evaluate(async id => { window.__app.ponerTema(id); await document.fonts.ready; }, skin);
      for (const ancho of [360, 412]) {
        await pagina.setViewportSize({ width: ancho, height: 915 });
        const pistas = await pagina.evaluate(medir);
        assert.equal(pistas.length, 2);
        const frase = await pagina.evaluate(medirFrase);
        if (caso.frase) assert.match(frase.texto, caso.frase);
        fallos.push(...frase.fallos.map(f => `${skin} ${ancho} panel: ${f}`));
        fallos.push(...(await pagina.evaluate(medirPanel)).map(f => `${skin} ${ancho} panel: ${f}`));
        pistas.forEach((m, n) => {
          const donde = `${skin} ${ancho} ${n ? 'hoja' : 'panel'}`, [a, b, c] = m.etiquetas;
          assert.ok(m.x >= caso.entre[0] && m.x <= caso.entre[1], `${donde}: media al ${m.x.toFixed(1)} %`);
          for (const [i, j] of [[a, b], [b, c]]) if (j.izq - i.der < 4) fallos.push(`${donde}: «${i.texto}» y «${j.texto}» a ${(j.izq - i.der).toFixed(1)} px`);
          if (a.izq < -0.5 || c.der > m.ancho + 0.5) fallos.push(`${donde}: etiqueta fuera de la barra`);
          for (const e of m.etiquetas) if (m.raya.abajo > e.arriba + 1 && m.raya.izq < e.der && m.raya.der > e.izq) fallos.push(`${donde}: la raya cruza «${e.texto}»`);
        });
      }
    }
    assert.deepEqual(fallos, []);
  });
});
