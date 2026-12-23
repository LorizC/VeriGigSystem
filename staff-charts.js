const number = n => n.toLocaleString("en-PH", { maximumFractionDigits: 2 });

// Each segment is [label, value, color, optional comparison markup].
function breakdown(title, description, rows, ring = false) {
  const total = rows.reduce((sum, [, value]) => sum + value, 0);
  let offset = 0;
  const segments = rows.map(([, value, color]) => {
    if (!value) return "";
    const width = value / total * 100;
    const shape = ring
      ? `<circle cx="60" cy="60" r="50" pathLength="100" stroke="${color}" stroke-dasharray="${width} 100" stroke-dashoffset="-${offset}"/>`
      : `<rect x="${offset}" width="${width}" height="10" fill="${color}"/>`;
    offset += width;
    return shape;
  }).join("");
  const graphic = ring ? `<div class="role-ring">
    <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50" stroke="var(--bg)"/>${segments}</svg>
    <div><strong>${number(total)}</strong>Total</div></div>` :
    `<svg class="split-track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">${segments}</svg>`;
  return `<article class="panel breakdown"><h2>${title}</h2><p>${description}</p>
    <div class="${ring ? "ring-layout" : "split-layout"}">${graphic}
      <dl class="chart-key">${rows.map(([label, value, color, note]) => `<div>
        <dt><svg aria-hidden="true" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="${color}"/></svg>${label}</dt>
        <dd>${number(value)}${note || ""}</dd></div>`).join("")}</dl>
    </div></article>`;
}

function registrations({ series, interval, subtitle }) {
  const peak = Math.max(0, ...series.map(([, n]) => n));
  const step = Math.max(1, Math.ceil(peak / 4));
  const divisions = Math.max(1, Math.ceil(peak / step));
  const firstPeak = series.findIndex(([, n]) => n === peak);
  const points = series.map(([, n], i) => [600 * (i + 0.5) / series.length, 160 - 160 * n / (step * divisions)]);
  const path = points.map(([x,y], i) => (i ? "L" : "M") + x + " " + y).join(" ");
  const ticks = Array.from({ length: divisions + 1 }, (_, i) => i);
  const labels = series.length <= 7 ? null : new Set([0,1,2,3,4].map(i => Math.round((series.length - 1) * i / 4)));
  return `<article class="panel trend">
    <div class="trend-heading"><h2>${interval[0].toUpperCase() + interval.slice(1)} registrations</h2>
      ${peak ? `<span class="vg-credit">Peak · ${number(peak)} on ${series[firstPeak][0]}</span>` : ""}</div>
    <p>${subtitle}</p>
    <div class="trend-body"><div class="trend-scale" aria-hidden="true">${ticks.map(i => `<span>${number((divisions-i)*step)}</span>`).join("")}</div>
    <div class="plot">
      <svg class="trend-line" viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="registration-fill" x2="0" y2="1">
          <stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/>
        </linearGradient></defs>
        ${ticks.map(i => `<path d="M0 ${160*i/divisions}H600" stroke="var(--line)" stroke-dasharray="4 4"/>`).join("")}
        ${points.length > 1 ? `<path d="${path} L${points.at(-1)[0]} 160 L${points[0][0]} 160Z" fill="url(#registration-fill)" stroke="none"/>
          <path d="${path}" stroke-width="2.6" vector-effect="non-scaling-stroke"/>` : ""}
        ${points.map(([x,y], i) => points.length <= 14 || i === firstPeak
          ? `<path d="M${x} ${y}h.01" stroke="${peak && i === firstPeak ? "#059669" : "currentColor"}" stroke-width="8" vector-effect="non-scaling-stroke"/>` : "").join("")}
      </svg>
      ${series.map(([label, value], i) => `<div class="column" tabindex="0" aria-label="${label}, ${value} registrations">
        <span>${label} · ${number(value)}</span><time>${!labels || labels.has(i) ? label : ""}</time></div>`).join("")}
    </div></div>
    ${!peak ? "<p>No registrations in this period.</p>" : ""}</article>`;
}

module.exports = { breakdown, registrations };
