// Kleine bouwhulpen. Tekst gaat altijd als tekst het scherm op (nooit als HTML).

const SVG_NS = 'http://www.w3.org/2000/svg';

function vul(node, attrs, kinderen) {
  for (const [naam, waarde] of Object.entries(attrs ?? {})) {
    if (waarde == null || waarde === false) continue;
    if (naam === 'class') node.setAttribute('class', Array.isArray(waarde) ? waarde.filter(Boolean).join(' ') : waarde);
    else if (naam === 'tekst') node.textContent = waarde;
    else if (naam === 'op') for (const [soort, fn] of Object.entries(waarde)) node.addEventListener(soort, fn);
    else if (naam === 'stijl') for (const [k, v] of Object.entries(waarde)) node.style.setProperty(k, v);
    else node.setAttribute(naam, waarde === true ? '' : String(waarde));
  }
  for (const kind of kinderen.flat(Infinity)) {
    if (kind == null || kind === false) continue;
    node.append(kind instanceof Node ? kind : document.createTextNode(String(kind)));
  }
  return node;
}

/** el('div', { class: 'x', op: { click: fn } }, 'tekst', kind, …) */
export function el(tag, attrs, ...kinderen) {
  return vul(document.createElement(tag), attrs, kinderen);
}

export function svg(tag, attrs, ...kinderen) {
  return vul(document.createElementNS(SVG_NS, tag), attrs, kinderen);
}

export function leeg(node) {
  node.replaceChildren();
  return node;
}
