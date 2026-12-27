import { escape, number, quantity, round } from './format.js';

export function unitFactor(material, unit) {
  if (unit === material.unit) return 1;
  return material.units?.find(alternative => alternative.name === unit)?.factor;
}

export function toBaseQuantity(value, material, unit = material.unit) {
  const factor = unitFactor(material, unit);
  return Number.isFinite(factor) ? round(Number(value) * factor) : NaN;
}

export function unitConversionLabel(value, material, unit = material.unit) {
  const factor = unitFactor(material, unit);
  if (!Number.isFinite(factor)) return '';
  if (unit === material.unit) return quantity(value, material.unit);
  return `${quantity(value, unit)} = ${quantity(round(Number(value) * factor), material.unit)}`;
}

export function stockQuantity(value, material) {
  const alternatives = (material.units || []).map(alternative =>
    ` (${number(round(Number(value) / alternative.factor))} ${escape(alternative.name)})`,
  ).join('');
  return `${quantity(value, material.unit)}${alternatives}`;
}
