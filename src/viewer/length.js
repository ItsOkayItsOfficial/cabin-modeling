/** Feet and inches, as text. */
export function formatFt(ft) {
  const total = Math.round(Math.abs(ft) * 12);
  const f = Math.floor(total / 12);
  const i = total % 12;
  return `${ft < 0 && total ? '−' : ''}${f && !i ? `${f}′` : f ? `${f}′ ${i}″` : `${i}″`}`;
}

/** Reads 12' 4", 12ft 4in, 12 4, 12.5 (feet) or 150" (inches). Returns null when it is none of these. */
export function parseFt(text) {
  const s = String(text).trim().toLowerCase().replace(/[′’]/g, "'").replace(/[″”]|''/g, '"').replace(/−/g, '-');
  const num = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
  const inches = s.match(new RegExp(`^(-?)${num}\\s*(?:"|in|inch|inches)$`));
  if (inches) return (inches[1] ? -1 : 1) * (+inches[2] / 12);
  const m = s.match(new RegExp(`^(-?)${num}\\s*(?:'|ft|feet|foot)?(?:[\\s-]*${num}\\s*(?:"|in|inch|inches)?)?$`));
  if (!m) return null;
  const v = +m[2] + (m[3] ? +m[3] / 12 : 0);
  return m[1] ? -v : v;
}
