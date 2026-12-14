import { MAP_ZOOM_LABELS_CLASS } from './mapStyles';

// Función ES5 compartida: se incrusta en el WebView nativo y se compila una vez en web.
export const DECLUTTER_JS = `
function vbDeclutter(root) {
  if (!root || !root.querySelectorAll || !root.getBoundingClientRect) return;
  var nodes = root.querySelectorAll('.leaflet-tooltip.vb-label');
  var i;
  // El rótulo repite el nombre accesible del marcador: se oculta al lector y se suelta el
  // aria-describedby que Leaflet pone en el ícono, para que el nombre no se lea dos veces.
  for (i = 0; i < nodes.length; i++) {
    nodes[i].classList.remove('vb-label--hidden');
    nodes[i].setAttribute('aria-hidden', 'true');
    if (nodes[i].id) {
      var described = root.querySelector('[aria-describedby="' + nodes[i].id + '"]');
      if (described) described.removeAttribute('aria-describedby');
    }
  }
  if (!nodes.length) return;

  var rootRect = root.getBoundingClientRect();
  if (rootRect.width <= 0 || rootRect.height <= 0) return;

  var zoomOn = root.classList.contains('${MAP_ZOOM_LABELS_CLASS}');
  var items = [];
  for (i = 0; i < nodes.length; i++) {
    var el = nodes[i];
    if (!zoomOn && !el.classList.contains('vb-label--always')) continue;
    var rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (
      rect.right <= rootRect.left ||
      rect.left >= rootRect.right ||
      rect.bottom <= rootRect.top ||
      rect.top >= rootRect.bottom
    ) {
      continue;
    }
    var cls = typeof el.className === 'string' ? el.className : '';
    var match = /\\bvb-prio-([0-9])\\b/.exec(cls);
    var prio = match ? parseInt(match[1], 10) : 0;
    items.push({ el: el, rect: rect, prio: prio, index: i });
  }

  items.sort(function (a, b) {
    if (b.prio !== a.prio) return b.prio - a.prio;
    return a.index - b.index;
  });

  var pad = 2;
  var accepted = [];
  for (i = 0; i < items.length; i++) {
    var r = items[i].rect;
    var overlaps = false;
    for (var j = 0; j < accepted.length; j++) {
      var a = accepted[j];
      if (
        r.left < a.right + pad &&
        r.right + pad > a.left &&
        r.top < a.bottom + pad &&
        r.bottom + pad > a.top
      ) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) {
      items[i].el.classList.add('vb-label--hidden');
    } else {
      accepted.push(r);
    }
  }
}
`.trim();
