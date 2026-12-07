/** Kilometraje real: lecturas de las ITV y del propietario, odómetro y ritmo en km/día derivados de ellas. */
import { dias } from './fechas.js';

const dma = f => f.split('-').reverse().join('/');
const miles = n => n.toLocaleString('es-ES', { useGrouping: 'always' });

/** Inspecciones ordenadas por fecha y, el mismo día, por km. */
export function lecturas(inspecciones = []) {
  return [...inspecciones].sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.km - b.km);
}

/** Km/día entre las dos últimas fechas con lectura (la mayor de cada día); null con menos de dos. */
export function ritmoKm(lista) {
  const porDia = new Map(lecturas(lista).map(l => [l.fecha, l]));
  const [a, b] = [...porDia.values()].slice(-2);
  if (!b) return null;
  const d = dias(a.fecha, b.fecha), km = b.km - a.km;
  return { kmDia: Math.round(km / d * 10) / 10, fuente: `${miles(km)} km en ${d} días (${a.resultado ? 'ITV' : 'lectura'} ${dma(a.fecha)} → ${b.resultado ? 'ITV' : 'lectura'} ${dma(b.fecha)})` };
}

/** Vehículo con odómetro y km/día leídos de su última lectura; sin lecturas queda igual. */
export function conKilometraje(v) {
  const l = lecturas(v.inspecciones);
  if (!l.length) return v;
  const u = l[l.length - 1], r = ritmoKm(l);
  return { ...v, inspecciones: l, odometro: { km: u.km, fecha: u.fecha, fuente: `${u.resultado ? 'ITV' : 'Lectura'} ${dma(u.fecha)}` }, ...(r && { kmDia: r.kmDia, kmDiaFuente: r.fuente }) };
}
