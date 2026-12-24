// Petit moteur d'affichage local de la maquette (React doit être chargé avant).
// Il ne sert qu'à la maquette, pas à la future application.
window.DCLogic = class extends React.Component {};
document.addEventListener('DOMContentLoaded', () => {
  const src = document.querySelector('x-dc');
  const code = document.querySelector('script[data-dc-script]').textContent;
  src.querySelectorAll('helmet link, helmet style').forEach((n) => document.head.appendChild(n));
  const helmet = src.querySelector('helmet'); if (helmet) helmet.remove();
  const get = (p, s) => { p = p.trim(); if (p === 'true') return true; if (p === 'false') return false; return p.split('.').reduce((o, k) => (o == null ? o : o[k]), s); };
  const val = (t, s) => { const m = /^\{\{([^}]+)\}\}$/.exec(t); return m ? get(m[1], s) : t.replace(/\{\{([^}]+)\}\}/g, (_, p) => get(p, s) ?? ''); };
  const NOMS = { onclick: 'onClick', onchange: 'onChange', onsubmit: 'onSubmit', onkeydown: 'onKeyDown', autocomplete: 'autoComplete', maxlength: 'maxLength', class: 'className', for: 'htmlFor' };
  const camel = (k) => k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const css = (t) => Object.fromEntries(t.split(';').filter((x) => x.includes(':')).map((x) => { const i = x.indexOf(':'); return [camel(x.slice(0, i).trim()), x.slice(i + 1).trim()]; }));
  const enfants = (n, s) => [...n.childNodes].map((c, i) => rendu(c, s, i));
  function rendu(n, s, key) {
    if (n.nodeType === 3) return n.data.includes('{{') ? n.data.replace(/\{\{([^}]+)\}\}/g, (_, p) => get(p, s) ?? '') : n.data;
    if (n.nodeType !== 1) return null;
    const tag = n.localName;
    if (tag === 'sc-if') return val(n.getAttribute('value'), s) ? React.createElement(React.Fragment, { key }, ...enfants(n, s)) : null;
    if (tag === 'sc-for') return (val(n.getAttribute('list'), s) || []).map((it, i) => React.createElement(React.Fragment, { key: key + '-' + i }, ...enfants(n, { ...s, [n.getAttribute('as')]: it })));
    const p = { key };
    for (const a of n.attributes) {
      const v = val(a.value, s);
      p[NOMS[a.name] || (/^(aria|data)-/.test(a.name) ? a.name : camel(a.name))] = a.name === 'style' ? css(v) : v;
    }
    return React.createElement(tag, p, ...enfants(n, s));
  }
  const Component = new Function('DCLogic', code + '\nreturn Component;')(window.DCLogic);
  Component.prototype.render = function () { return enfants(src, this.renderVals()); };
  const q = Object.fromEntries(new URLSearchParams(location.search));
  const racine = document.createElement('div');
  src.replaceWith(racine);
  ReactDOM.createRoot(racine).render(React.createElement(Component, { ...q, fige: !!q.fige }));
});
