/* Pruebas de los datos reales del Focus: histórico de ITV y lectura del propietario, km/día derivado, próxima correa y ficha. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lecturas, ritmoKm, conKilometraje } from '../src/nucleo/kilometraje.js';
import { vencimiento, proximosVencimientos } from '../src/nucleo/reglas.js';
import { masMeses } from '../src/nucleo/fechas.js';
import { crearApi } from '../src/nucleo/api.js';
import { repositorioLocal, almacenArchivos } from '../src/nucleo/almacen.js';

const semilla = JSON.parse(fs.readFileSync(new URL('../datos/semilla.json', import.meta.url)));
const HOY = '2026-11-11', FOCUS = conKilometraje(semilla.vehiculos[0]);
const api = () => crearApi({ semilla, repo: repositorioLocal('t:', null), archivos: almacenArchivos('t', null), hoy: () => HOY });

test('histórico de ITV: 10 inspecciones de la tarjeta ITV, dos el 25/11/2025', () => {
  const l = FOCUS.inspecciones.filter(x => x.resultado);
  assert.deepEqual(l.map(x => [x.fecha, x.km, x.resultado]), [
    ['2015-06-05', 64468, 'favorable'], ['2017-06-13', 90167, 'favorable'], ['2019-06-10', 111547, 'favorable'],
    ['2021-07-07', 127740, 'favorable'], ['2022-06-09', 134193, 'favorable'], ['2023-07-25', 143411, 'favorable'],
    ['2024-09-23', 150415, 'favorable'], ['2025-11-25', 160348, 'desfavorable'], ['2025-11-25', 160356, 'favorable'],
    ['2026-11-02', 165360, 'favorable']]);
  assert.ok(l.every(x => x.fuente === 'Tarjeta ITV'));
});

test('odómetro y km/día salen de la última lectura: la del propietario del 07/12/2026, no la ITV', () => {
  const u = FOCUS.inspecciones.at(-1);
  assert.deepEqual([u.fecha, u.km, u.fuente, u.resultado], ['2026-12-07', 165786, 'Lectura del propietario (PincheOrcaAsesina)', undefined]);
  assert.deepEqual(FOCUS.odometro, { km: 165786, fecha: '2026-12-07', fuente: 'Lectura 07/12/2026' });
  assert.equal(FOCUS.kmDia, 12.2);
  assert.equal(FOCUS.kmDiaFuente, '426 km en 35 días (ITV 02/11/2026 → lectura 07/12/2026)');
  assert.ok(!('odometro' in semilla.vehiculos[0]) && !('kmDia' in semilla.vehiculos[0]));
});

test('km/día: una sola fecha no da ritmo; el mismo día cuenta la lectura mayor', () => {
  assert.equal(ritmoKm([{ fecha: '2026-01-01', km: 1000 }]), null);
  const r = ritmoKm([{ fecha: '2026-01-11', km: 1200 }, { fecha: '2026-01-01', km: 1000 }, { fecha: '2026-01-11', km: 1100 }]);
  assert.equal(r.kmDia, 20);
  assert.deepEqual(lecturas([{ fecha: '2026-01-11', km: 2 }, { fecha: '2026-01-11', km: 1 }]).map(x => x.km), [1, 2]);
  assert.equal(conKilometraje({ odometro: { km: 5 } }).odometro.km, 5);
});

test('correa: cambiada ~01/2024 a ~146.300 km (estimado); próxima 01/2034 o 296.300 km, sin verificar', () => {
  const t = FOCUS.tareas.find(x => x.clave === 'correa');
  assert.deepEqual([t.ultima.fecha, t.ultima.km, t.ultima.estimado, t.fuente.tipo, t.intervalo.verificado], ['2024-01-01', 146300, true, 'estimado', false]);
  const c = proximosVencimientos(FOCUS, HOY).vencimientos.find(x => x.clave === 'correa');
  assert.deepEqual([c.vence.fecha, c.vence.km, c.faltan.km, c.estado, c.nivel], ['2034-01-01', 296300, 130514, 'a-verificar', 'ambar']);
  assert.doesNotMatch(JSON.stringify(semilla), /123\.000|123000/);
});

test('desde la última vez: con dato firme da su color normal; vencida sigue en rojo', () => {
  const ctx = { hoy: HOY, odometro: FOCUS.odometro, kmDia: FOCUS.kmDia, horizonte: masMeses(HOY, 3) };
  const firme = vencimiento({ clave: 'x', regla: { tipo: 'desde-ultima' }, ultima: { fecha: '2024-01-01', km: 146300 }, intervalo: { meses: 120, km: 150000 } }, ctx);
  assert.deepEqual([firme.estado, firme.nivel], ['al-dia', 'verde']);
  const vieja = vencimiento({ clave: 'y', regla: { tipo: 'desde-ultima' }, ultima: { fecha: '2010-01-01', km: 10000, estimado: true }, intervalo: { meses: 120, km: 150000 } }, ctx);
  assert.deepEqual([vieja.estado, vieja.nivel], ['vencido', 'rojo']);
});

test('ficha: reforma Eibach a 1.445 mm y las dos medidas homologadas, sin elegir la montada', async () => {
  const f = (await api().despachar({ ruta: '/vehiculos/focus/ficha' })).cuerpo, campo = k => f.grupos.flatMap(g => g.campos).find(c => c.clave === k);
  assert.deepEqual([campo('reforma').valor, campo('reforma').fuente.tipo], ['Muelles Eibach · altura 1.445 mm', 'documento']);
  assert.equal(campo('neumaticos').valor, '205/55 R16 91V · 215/50 R17 91V');
  assert.match(campo('neumaticos').fuente.cita, /por confirmar/);
  assert.equal(campo('correa').fuente.tipo, 'estimado');
});

test('API: Taller trae el histórico de km y la próxima ITV sigue en 25/11/2027', async () => {
  const a = api(), t = (await a.despachar({ ruta: '/vehiculos/focus/taller' })).cuerpo;
  assert.deepEqual([t.kilometraje.lecturas.length, t.kilometraje.kmDia, t.odometro.km], [11, 12.2, 165786]);
  const p = (await a.despachar({ ruta: '/vehiculos/focus/panel' })).cuerpo;
  assert.equal(p.vencimientos.find(v => v.clave === 'itv').vence.fecha, '2027-11-25');
});
