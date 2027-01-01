import { buildRedRud } from './cars_red.js';
import { buildLiLi } from './cars_lili.js';
import { buildArat } from './cars_arat.js';

export function buildCar(type, opts = {}) {
  if (type === 'lili') return buildLiLi(opts);
  if (type === 'arat') return buildArat(opts);
  return buildRedRud(opts);
}
