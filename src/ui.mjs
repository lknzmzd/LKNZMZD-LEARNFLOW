export const $ = id => document.getElementById(id);
export const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's');
export const titleCase = text => text[0].toUpperCase() + text.slice(1);
export const displayDate = time => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const distinct = list => [...new Set(list.filter(Boolean))].sort((a,b) => a.localeCompare(b));

export function element(tag, cls, ...children) {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  item.append(...children);
  return item;
}

export function graphic(sprite, name, cls) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '/assets/' + sprite + '.svg#' + name);
  svg.append(use);
  return svg;
}

export function button(text, cls, action, icon) {
  const item = element('button', cls, text);
  item.type = 'button';
  if (icon) item.prepend(graphic('icons', icon, 'icon'));
  item.addEventListener('click', action);
  return item;
}

export function tool(text, icon, action) {
  const item = button('', 'circle tool', action, icon);
  item.title = text;
  item.setAttribute('aria-label', text);
  return item;
}

export function link(text, cls, href) {
  const item = element('a', cls, text);
  item.href = href;
  return item;
}

export function empty(icon, heading, detail, ...actions) {
  return element('div', 'empty', graphic('steps', icon, 'art'), element('h2', '', heading),
    element('p', 'sub', detail), element('div', 'actions', ...actions));
}

export function options(target, labels, all) {
  const old = target.value;
  target.replaceChildren(...distinct(labels).map(label => new Option(label, label)));
  if (all) {
    target.prepend(new Option(all, ''));
    target.value = labels.includes(old) ? old : '';
  }
}
