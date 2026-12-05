/* Nearby Commons photos strip. Usage: mountNearbyPhotos(container, {lat, lon, image}, onPick) */
(function () {
  var API = 'https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch&ggsnamespace=6' +
    '&ggslimit=40&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=480&format=json&origin=*';
  // Geotagged but not photos of the place: ISS Earth views, AntWeb specimen shots.
  var JUNK = /^File:ISS\d|casent\d|specimen|herbarium/i;
  var TIMEOUT = 4000, MAX = 8, MIN_PHOTOS = 2, PLACEHOLDERS = 4;
  var CSS =
    '.nearby-wrap{margin:12px 0 4px;font-family:"Zen Kaku Gothic New",sans-serif}' +
    '.nearby-label{display:inline-block;background:#0f1b33;color:#fffdf5;font-size:12px;font-weight:700;' +
    'padding:3px 10px;border-radius:999px;margin-bottom:8px;letter-spacing:.04em}' +
    '.nearby-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 6px 8px 2px;' +
    '-webkit-overflow-scrolling:touch;scrollbar-width:none}' +
    '.nearby-strip::-webkit-scrollbar{display:none}' +
    '.nearby-thumb{flex:0 0 auto;height:120px;padding:0;border:3px solid #0f1b33;border-radius:8px;overflow:hidden;' +
    'background:#fffdf5;box-shadow:3px 3px 0 #0f1b33;scroll-snap-align:start;cursor:pointer;' +
    'transition:transform .1s,box-shadow .1s}' +
    '.nearby-thumb:active{transform:translate(2px,2px);box-shadow:1px 1px 0 #0f1b33}' +
    '.nearby-thumb img{display:block;height:100%;width:auto}' +
    '.nearby-thumb.nearby-selected{border-color:#e8553a;box-shadow:3px 3px 0 #e8553a}' +
    '.nearby-ph{flex:0 0 auto;width:160px;height:120px;border:3px solid #0f1b33;border-radius:8px;' +
    'background:#ece6d3;box-sizing:border-box}';

  function injectStyle() {
    if (document.getElementById('nearby-style')) return;
    var s = document.createElement('style');
    s.id = 'nearby-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function fileKey(s) {
    try { s = decodeURIComponent(s); } catch (e) {}
    return s.replace(/^.*[\/:]/, '').replace(/\?.*$/, '').replace(/ /g, '_').toLowerCase();
  }

  function fetchJson(url, signal) {
    return fetch(url, { signal: signal }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function pick(data, ownKey) {
    var pages = (data && data.query && data.query.pages) || {};
    return Object.keys(pages).map(function (k) { return pages[k]; })
      .sort(function (a, b) { return (a.index || 0) - (b.index || 0); })
      .filter(function (p) {
        var ii = p.imageinfo && p.imageinfo[0];
        if (!ii || ii.mime !== 'image/jpeg' || !ii.thumburl || ii.width < 400) return false;
        if (ownKey && fileKey(p.title) === ownKey) return false;
        if (JUNK.test(p.title)) return false;
        var ratio = ii.width / ii.height;
        return ratio >= 1.1 && ratio <= 2.4;
      })
      .slice(0, MAX)
      .map(function (p) {
        var ii = p.imageinfo[0];
        return {
          thumb: ii.thumburl,
          large: ii.thumburl.replace(/\/\d+px-/, '/960px-'),
          title: p.title.replace(/^File:/, '').replace(/\.[^.]+$/, '')
        };
      });
  }

  function collapse(container) {
    container.innerHTML = '';
    container.style.display = 'none';
  }

  window.mountNearbyPhotos = function (container, place, onPick) {
    injectStyle();
    var token = {};
    container.__nearbyToken = token;
    if (container.__nearbyAbort) container.__nearbyAbort.abort();
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    container.__nearbyAbort = ctrl;
    var live = function () { return container.__nearbyToken === token; };

    container.style.display = '';
    container.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'nearby-wrap';
    var label = document.createElement('div');
    label.className = 'nearby-label';
    label.textContent = '近くで撮られた写真';
    var strip = document.createElement('div');
    strip.className = 'nearby-strip';
    for (var i = 0; i < PLACEHOLDERS; i++) {
      var ph = document.createElement('div');
      ph.className = 'nearby-ph';
      strip.appendChild(ph);
    }
    wrap.appendChild(label);
    wrap.appendChild(strip);
    container.appendChild(wrap);

    if (!place || !isFinite(place.lat) || !isFinite(place.lon)) { collapse(container); return; }
    var ownKey = place.image ? fileKey(place.image) : '';
    var base = API + '&ggscoord=' + place.lat + '|' + place.lon + '&ggsradius=';
    var signal = ctrl && ctrl.signal;

    var timer = setTimeout(function () {
      if (!live()) return;
      if (ctrl) ctrl.abort();
      collapse(container);
    }, TIMEOUT);

    fetchJson(base + 5000, signal)
      .then(function (d) {
        var photos = pick(d, ownKey);
        return photos.length >= MIN_PHOTOS ? photos
          : fetchJson(base + 10000, signal).then(function (d2) { return pick(d2, ownKey); });
      })
      .then(function (photos) {
        clearTimeout(timer);
        if (!live()) return;
        if (photos.length < MIN_PHOTOS) { collapse(container); return; }
        strip.innerHTML = '';
        photos.forEach(function (p) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'nearby-thumb';
          var img = document.createElement('img');
          img.loading = 'lazy';
          img.decoding = 'async';
          img.src = p.thumb;
          img.alt = p.title;
          img.onerror = function () { b.remove(); };
          b.appendChild(img);
          b.addEventListener('click', function () {
            var sel = strip.querySelector('.nearby-selected');
            if (sel) sel.classList.remove('nearby-selected');
            b.classList.add('nearby-selected');
            if (typeof onPick === 'function') onPick(p.large, p.title);
          });
          strip.appendChild(b);
        });
      })
      .catch(function () {
        clearTimeout(timer);
        if (live()) collapse(container);
      });
  };
})();
