/** Barra de previsión de Gastos: las etiquetas no se pisan, en cada skin, a 360 y 412 px, con la media al principio, en medio y al final. */
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { build, preview } from 'vite';
import { chromium } from 'playwright-core';

const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const HOY = '2026-11-11';
const CASOS = [
  { nombre: 'principio', gasto: { fecha: HOY, importe: 9000 }, entre: [0, 10] },
  { nombre: 'medio', gasto: { fecha: HOY, importe: 60 }, entre: [35, 65] },
  { nombre: 'final', gasto: { fecha: '2026-10-20', importe: 9000 }, entre: [85, 100] }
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

describe('etiquetas de la pista', { concurrency: true }, () => {
  for (const caso of CASOS) test(`media al ${caso.nombre}`, async () => {
    const pagina = await (await navegador.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    await pagina.route(/\.glb$/, r => r.abort());
    await pagina.goto(`${url}?hoy=${HOY}&limpio&sin-sw#gastos`);
    await pagina.waitForFunction('window.__app && window.__app.listo', null, { timeout: 30000 });
    await pagina.evaluate(async g => {
      const { cliente, pantallas } = window.__app;
      await cliente.anotarGasto({ ...g, categoria: 'mantenimiento', concepto: 'Ejemplo' });
      await pantallas.gastos.pintar(); pantallas.gastos.abrirPorque();
    }, caso.gasto);
    const skins = await pagina.evaluate(() => Object.keys(window.TEMAS));
    assert.ok(skins.length >= 6, `skins ${skins.length}`);
    const fallos = [];
    for (const skin of skins) {
      await pagina.evaluate(async id => { window.__app.ponerTema(id); await document.fonts.ready; }, skin);
      for (const ancho of [360, 412]) {
        await pagina.setViewportSize({ width: ancho, height: 915 });
        const pistas = await pagina.evaluate(medir);
        assert.equal(pistas.length, 2);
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
