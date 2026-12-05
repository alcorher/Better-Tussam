(() => {
  'use strict';
  const $ = (q, root = document) => root.querySelector(q);
  const $$ = (q, root = document) => [...root.querySelectorAll(q)];
  const store = {
    get(key, fallback) { try { const value = localStorage.getItem(`tussam.${key}`); return value === null ? fallback : JSON.parse(value); } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(`tussam.${key}`, JSON.stringify(value)); } catch { /* storage may be disabled */ } }
  };
  const defaultApi = window.location.protocol === 'https:' ? '/api' : 'http://localhost:8081';
  const state = {
    api: store.get('api', defaultApi), stops: [], lines: [], nearby: [], favorites: store.get('favorites', []), favoriteDetails: store.get('favoriteDetails', {}),
    selected: null, filter: 'all', query: '', location: null, map: null, markers: [], mapReady: false, toastTimer: null,
    route: null, mapRoutes: new Map(), mapLineIntent: new Set(), lineMetadata: new Map(), theme: store.get('theme','dark'), busMarkers: new Map(), busTimer: null,
    currentView:'inicio',detailReturnView:'buscar',stopLimit:120,busRefreshing:false,installPrompt:null,arrivalTimer:null,arrivalBusy:false,lineDetailTimer:null,lineDetailMap:null,lineDetailMapLayer:null
  };
  const sevilla = { lat: 37.3891, lon: -5.9845 };
  const officialLineLayer = 'https://services7.arcgis.com/jj1NqXxfLjbkZQH0/ArcGIS/rest/services/transporte_WFL1/FeatureServer/0/query';
  const deviceId = store.get('deviceId', crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
  store.set('deviceId', deviceId);

  const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const lineKind = (n) => /^T/i.test(n) ? 'tram' : /^[CE]/i.test(n) ? 'circular' : '';
  const lineKey = value => String(value??'').trim().toLocaleUpperCase('es').replace(/^0+(?=\d)/,'');
  const destinationKey = value => String(value??'').trim().toLocaleUpperCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/g,'');
  const lineColor = (line) => {
    const key=lineKey(line?.numero??line?.linea??line?.LabelLinea);
    const official = state.lineMetadata.get(key)?.color ?? line?.color ?? line?.color_hex ?? line?.colorHex ?? line?.colorLinea;
    if (typeof official === 'string' && (window.CSS?.supports?.('color', official) ?? /^#[\da-f]{3,8}$/i.test(official))) return official;
    return lineKind(line?.numero ?? line?.linea) === 'tram' ? '#d97706' : lineKind(line?.numero ?? line?.linea) === 'circular' ? '#2563eb' : '#d9232e';
  };
  const lineTextColor = color => {const hex=String(color||'').match(/^#([\da-f]{3}|[\da-f]{6})$/i);if(!hex)return '#fff';const value=hex[1].length===3?hex[1].split('').map(v=>v+v).join(''):hex[1];const [r,g,b]=[0,2,4].map(i=>parseInt(value.slice(i,i+2),16));return (r*299+g*587+b*114)/1000>158?'#202734':'#fff';};
  const alternateDirectionColor = color => {
    const match=String(color||'').match(/^#([\da-f]{6})$/i);if(!match)return '#2867d8';
    const [r,g,b]=[0,2,4].map(i=>parseInt(match[1].slice(i,i+2),16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b);let h=0,s=0,l=(max+min)/2;
    if(max!==min){const d=max-min;s=d/(1-Math.abs(2*l-1));switch(max){case r:h=((g-b)/d+(g<b?6:0))/6;break;case g:h=((b-r)/d+2)/6;break;default:h=((r-g)/d+4)/6;}}
    h=(h*360+210)%360;s=Math.max(.68,s);l=Math.min(.52,Math.max(.38,l));const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;let rgb=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];return `#${rgb.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('')}`;
  };
  const normalizeBase = (value) => value.trim().replace(/\/+$/, '');
  const proxyEndpoint = path => `${normalizeBase(state.api)==='/api'?'/api':''}${path}`;
  async function loadOfficialLineColors() {
    const params=new URLSearchParams({where:'1=1',outFields:'LabelLinea,Color,NombreLine',returnGeometry:'false',f:'json'});
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
    try {const response=await fetch(`${officialLineLayer}?${params}`,{signal:controller.signal,headers:{Accept:'application/json'}});if(!response.ok)throw new Error(`ArcGIS HTTP ${response.status}`);const data=await response.json();if(data.error)throw new Error(data.error.message||'ArcGIS no disponible');for(const feature of data.features||[]){const attributes=feature.attributes||{},key=lineKey(attributes.LabelLinea),color=attributes.Color;if(key&&!state.lineMetadata.has(key))state.lineMetadata.set(key,{color:typeof color==='string'&&window.CSS?.supports?.('color',color)?color:null,name:attributes.NombreLine||''});}return state.lineMetadata.size>0;}catch{return false;}finally{clearTimeout(timer);}
  }
  function applyTheme() {
    document.body.dataset.theme=state.theme;
    const light=state.theme==='light';$('#theme-toggle').setAttribute('aria-label',light?'Activar modo oscuro':'Activar modo claro');$('#theme-toggle').title=light?'Activar modo oscuro':'Activar modo claro';$('#theme-toggle .material').textContent=light?'dark_mode':'light_mode';$('meta[name="theme-color"]').content=light?'#f4f6fa':'#0f1115';
  }
  function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove('show'), 2600); }
  function endpoint(path) { return `${normalizeBase(state.api)}${path}`; }
  async function api(path, timeout = 12000) {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(endpoint(path), { signal: controller.signal, headers: { 'X-Device-ID': deviceId, Accept: 'application/json' } });
      if (!response.ok) { let detail = ''; try { detail = (await response.json()).detail || ''; } catch {} throw new Error(detail || `HTTP ${response.status}`); }
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  const asArray = (value) => Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : Array.isArray(value?.results) ? value.results : [];
  const distance = (a, b) => { const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r; const h = Math.sin(dLat/2)**2 + Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLon/2)**2; return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1-h)); };
  const stopDistance = (stop, origin) => Number.isFinite(+stop.distancia) ? +stop.distancia : distance(origin, { lat:+stop.latitud, lon:+stop.longitud });
  function setConnection(kind, text) { const el = $('.live-state'); el.className = `live-state ${kind}`; $('#connection-label').textContent = text; }
  function renderStop(stop, meters, extraClass = '') {
    const address = stop.direccion_completa || [stop.calle, stop.numero].filter(Boolean).join(' ') || stop.municipio || 'Sevilla';
    return `<button class="stop-card ${extraClass}" data-stop="${safe(stop.codigo)}"><span class="stop-symbol"><span class="material">location_on</span></span><span class="stop-copy"><span class="stop-name">${safe(stop.nombre || `Parada ${stop.codigo}`)}</span><span class="stop-meta">#${safe(stop.codigo)} · ${safe(address)}</span></span>${Number.isFinite(meters) ? `<span class="stop-distance">${Math.round(meters)} m</span>` : '<span class="material chevron">chevron_right</span>'}</button>`;
  }
  function renderHomeStops() {
    const origin = state.location || sevilla;
    const nearbyHeading = $('#nearby-heading');
    if (nearbyHeading) nearbyHeading.textContent = state.location ? 'Paradas cerca de ti' : 'Paradas en el centro';
    const list = state.nearby.length ? state.nearby : state.stops.map(stop => ({ ...stop, distancia: stopDistance(stop, origin) })).sort((a,b) => a.distancia-b.distancia).slice(0,4);
    $('#nearby-list').innerHTML = list.length ? list.slice(0,4).map(s => renderStop(s, +s.distancia)).join('') : `<div class="empty-state"><span class="material">wifi_off</span>No se han podido cargar las paradas.<br>Revisa la conexión con la API.</div>`;
    const favorites = state.favorites.map(favoriteStop).filter(Boolean);
    $('#favorites-list').innerHTML = favorites.length ? `${favorites.slice(0,3).map(s => renderStop(s, NaN, 'favorite-card')).join('')}<button class="text-action all-favorites-action" data-go="favoritas">Ver todas (${favorites.length}) <span class="material">arrow_forward</span></button>` : `<div class="home-empty"><span class="material">star</span><span>${state.stops.length?'Aún no tienes paradas favoritas.':'Conecta con la API para consultar tus paradas favoritas.'}</span><button class="text-action" data-go="buscar">Buscar paradas <span class="material">arrow_forward</span></button></div>`;
    renderAllFavorites();
    if (state.location) $('#locate-btn').innerHTML = '<span class="material">my_location</span> Cerca de mí';
  }
  function renderAllFavorites(){
    const root=$('#all-favorites-list');if(!root)return;
    const favorites=state.favorites.map(favoriteStop).filter(Boolean);
    root.innerHTML=favorites.length?favorites.map(stop=>`<div class="favorite-entry">${renderStop(stop,NaN,'favorite-card')}<button class="remove-favorite" type="button" data-remove-favorite="${safe(stop.codigo)}" aria-label="Quitar ${safe(stop.nombre||`parada ${stop.codigo}`)} de favoritas"><span class="material">star</span></button></div>`).join(''):`<div class="empty-state"><span class="material">star</span>No tienes paradas favoritas todavía.<br>Busca una parada y pulsa la estrella para guardarla.</div>`;
  }
  function favoriteStop(code){return state.stops.find(s=>String(s.codigo)===String(code))||state.favoriteDetails[String(code)]||null;}
  function rememberFavoriteStops(stops){let changed=false;for(const stop of stops){const code=String(stop.codigo);if(state.favorites.some(item=>String(item)===code)){state.favoriteDetails[code]={...(state.favoriteDetails[code]||{}),...stop};changed=true;}}if(changed)store.set('favoriteDetails',state.favoriteDetails);}
  function lineMatches(line) { const n = String(line.numero || line.linea || ''); const name = line.nombre || ''; const query = state.query.toLocaleLowerCase('es').replace(/^#/, ''); return (!query || `${n} ${name}`.toLocaleLowerCase('es').includes(query)) && (state.filter === 'all' || state.filter === 'lineas'); }
  function stopMatches(stop) { const query = state.query.toLocaleLowerCase('es').replace(/^#/, ''); const combined = `${stop.codigo} ${stop.nombre} ${stop.direccion_completa || ''} ${stop.calle || ''}`.toLocaleLowerCase('es'); return (!query || combined.includes(query)) && (state.filter === 'all' || state.filter === 'paradas'); }
  function renderDirectory() {
    const results = [];
    if (state.filter !== 'paradas') state.lines.filter(lineMatches).forEach(line => {
      const num = String(line.numero || line.linea || '');
      results.push({ type:'line', html:`<button class="line-card" data-line="${safe(num)}"><span class="line-badge ${lineKind(num)}" style="background:${safe(lineColor(line))};color:${lineTextColor(lineColor(line))}">${safe(num)}</span><span class="stop-copy"><span class="stop-name">${safe(line.nombre || `Línea ${num}`)}</span><span class="stop-meta">Línea TUSSAM · ver recorrido y paradas</span></span><span class="material chevron">chevron_right</span></button>` });
    });
    const matchingStops=state.filter==='lineas'?[]:state.stops.filter(stopMatches);
    matchingStops.slice(0,state.stopLimit).forEach(stop => results.push({ type:'stop', html:renderStop(stop, NaN) }));
    $('#results-count').textContent = `${results.length} ${state.filter === 'lineas' ? 'líneas' : state.filter === 'paradas' ? 'paradas' : 'resultados'}${matchingStops.length>state.stopLimit?` · ${matchingStops.length-state.stopLimit} paradas más`:''}`;
    $('#directory-results').innerHTML = `${results.length ? results.map(x=>x.html).join('') : `<div class="empty-state"><span class="material">search_off</span>No hay resultados para esta búsqueda.</div>`}${matchingStops.length>state.stopLimit?'<button class="secondary-btn load-more-stops" data-more-stops>Mostrar más paradas</button>':''}`;
  }
  async function loadCatalog() {
    try {
      const [lines, stops] = await Promise.all([api('/lineas'), api('/paradas'), loadOfficialLineColors()]);
      state.lines = asArray(lines).map(line=>{const metadata=state.lineMetadata.get(lineKey(line.numero||line.linea));return {...line,nombre:line.nombre||metadata?.name||line.nombre,color:metadata?.color||line.color};}); state.stops = asArray(stops); rememberFavoriteStops(state.stops);
      if (!state.lines.length && !state.stops.length) throw new Error('La API no contiene líneas ni paradas.');
      setConnection('connected', `${state.lines.length} líneas · ${state.stops.length} paradas`);
      $('#api-note').innerHTML = '<span class="material">verified</span><span>Datos de la API configurada. Las llegadas muestran el estado real devuelto por el servicio y pueden usar caché reciente.</span>';
      renderHomeStops(); renderDirectory(); renderMapLineOptions(); if (state.mapReady) renderMapMarkers();
      return true;
    } catch (error) {
      setConnection('error', error.name === 'AbortError' ? 'API sin respuesta' : 'API sin conexión');
      $('#nearby-list').innerHTML = `<div class="empty-state"><span class="material">wifi_off</span>No se ha podido conectar con la API.<br>${safe(error.message || 'Comprueba la URL y CORS.')}</div>`;
      $('#directory-results').innerHTML = `<div class="empty-state"><span class="material">cloud_off</span>No se pudo cargar el catálogo.<br>Abre Configurar API para revisar la dirección del servicio.</div>`;
      $('#results-count').textContent = 'Sin conexión';
      renderHomeStops(); renderMapLineOptions();
      return false;
    }
  }
  function view(name, {history = true} = {}) {
    if(name==='detalle'&&!state.selected)name='inicio';
    if(history){window.history.pushState({tussamView:name},'',`#${name}`);}
    const section = name === 'inicio' ? 'home' : name;
    $$('.view').forEach(el => el.classList.toggle('active', el.id === `view-${section}`));
    $$('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.view === name));
    $$('.nav-item').forEach(el=>{if(el.dataset.view===name)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
    state.currentView=name;
    if(name!=='detalle'&&state.arrivalTimer){clearInterval(state.arrivalTimer);state.arrivalTimer=null;state.arrivalBusy=false;}
    if(name==='detalle'&&state.selected&&!state.arrivalTimer){state.arrivalTimer=setInterval(()=>loadArrivals(),30000);if(!history)loadArrivals();}
    if(name!=='buscar'&&state.lineDetailTimer){clearInterval(state.lineDetailTimer);state.lineDetailTimer=null;state.lineDetailMap?.remove();state.lineDetailMap=null;state.lineDetailMapLayer=null;}
    if(name==='buscar'&&state.route?.directions?.length&&!state.lineDetailTimer){refreshLineDetailBuses();state.lineDetailTimer=setInterval(()=>refreshLineDetailBuses(),25000);}
    if(name!=='mapa'&&state.busTimer){clearInterval(state.busTimer);state.busTimer=null;}
    if (name === 'mapa') { renderMapLineOptions(); initMap(); if(state.mapRoutes.size){if(!state.busTimer)state.busTimer=setInterval(refreshBusPositions,25000);refreshBusPositions();} }
    window.scrollTo({ top:0, behavior:'smooth' });
  }
  function openStop(stop) {
    if (!stop) return;
    state.detailReturnView=state.currentView==='detalle'?state.detailReturnView:state.currentView;
    state.selected = stop;
    if(state.favorites.some(item=>String(item)===String(stop.codigo))){state.favoriteDetails[String(stop.codigo)]={...(state.favoriteDetails[String(stop.codigo)]||{}),...stop};store.set('favoriteDetails',state.favoriteDetails);}
    $('#detail-name').textContent = stop.nombre || `Parada ${stop.codigo}`;
    $('#detail-code').textContent = `#${stop.codigo}`;
    $('#detail-address').textContent = stop.direccion_completa || [stop.calle, stop.numero].filter(Boolean).join(' ') || 'Sevilla';
    const isFav = state.favorites.includes(String(stop.codigo));
    $('#detail-favorite').classList.toggle('is-fav', isFav); $('#detail-favorite').setAttribute('aria-label', isFav ? 'Quitar de favoritas' : 'Añadir a favoritas');
    $('#detail-favorite .material').textContent = isFav ? 'star' : 'star';$('#detail-favorite').setAttribute('aria-pressed',String(isFav));
    $('#arrival-list').innerHTML = `<div class="skeleton"></div><div class="skeleton"></div>`;
    $('#arrival-timestamp').textContent = 'Consultando el servicio…'; $('#arrival-timestamp').className = 'timestamp';
    const lat = +stop.latitud, lon = +stop.longitud;
    $('#detail-map-link').innerHTML = Number.isFinite(lat) && Number.isFinite(lon) ? `<a class="text-action" target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}"><span class="material">map</span> Ver esta parada en el mapa</a>` : '';
    view('detalle'); loadArrivals(stop); if(state.arrivalTimer)clearInterval(state.arrivalTimer); state.arrivalTimer=setInterval(()=>loadArrivals(),30000);
  }
  async function loadArrivals(stop = state.selected) {
    if (!stop||state.arrivalBusy) return;
    state.arrivalBusy=true;
    const stamp = new Date();
    try {
      const data = await api(`/paradas/${encodeURIComponent(stop.codigo)}/tiempos`);
      if(String(state.selected?.codigo)!==String(stop.codigo))return;
      const times = Array.isArray(data) ? data : (data.tiempos || data.items || []);
      if (data.upstream_status === 'unavailable') {
        $('#arrival-list').innerHTML = `<div class="arrival-empty"><span class="material">cloud_off</span>El servicio de TUSSAM no está disponible ahora.<br>Inténtalo de nuevo en unos segundos.</div>`;
        $('#arrival-timestamp').textContent = data.upstream_detail || 'No se han recibido tiempos de llegada.'; $('#arrival-timestamp').className = 'timestamp error'; return;
      }
      if (!times.length) $('#arrival-list').innerHTML = `<div class="arrival-empty"><span class="material">hourglass_empty</span>No hay llegadas estimadas para esta parada en este momento.</div>`;
      else $('#arrival-list').innerHTML = times.sort((a,b)=>(a.tiempo_minutos ?? 999)-(b.tiempo_minutos ?? 999)).map(t => {
        const n = t.linea || t.numero || '?'; const mins = Number(t.tiempo_minutos); const label = !Number.isFinite(mins) ? '—' : mins <= 0 ? 'En parada' : mins === 1 ? '1 min' : `${mins} min`;
        const dist = Number(t.distancia_metros); const details = [Number.isFinite(dist) ? `${dist} m` : '', t.sentido ? `Sentido ${t.sentido === 1 ? 'ida' : 'vuelta'}` : ''].filter(Boolean).join(' · ');
        const badgeColor=t.color || lineColor({numero:n});
        return `<div class="arrival-card"><span class="arrival-line ${lineKind(n)}" style="background:${safe(badgeColor)};color:${lineTextColor(badgeColor)}">${safe(n)}</span><span class="arrival-copy"><span class="arrival-destination">${safe(t.destino || 'Destino no disponible')}</span><span class="arrival-sub">${details || (data.stale ? 'Último dato en caché' : 'Estimación TUSSAM')}</span></span><span class="arrival-time ${mins > 0 && mins <= 3 ? 'soon' : ''}">${label}${data.stale ? '<small>caché</small>' : ''}</span></div>`;
      }).join('');
      $('#arrival-timestamp').textContent = `${data.stale ? 'Dato en caché · ' : ''}Consulta ${stamp.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})}`;
      $('#arrival-timestamp').className = 'timestamp';
    } catch (error) {
      if(String(state.selected?.codigo)!==String(stop.codigo))return;
      $('#arrival-list').innerHTML = `<div class="arrival-empty"><span class="material">wifi_off</span>No se han podido consultar las llegadas.<br>Comprueba la conexión o vuelve a intentarlo.</div>`;
      $('#arrival-timestamp').textContent = error.message || 'Error de conexión'; $('#arrival-timestamp').className = 'timestamp error';
    } finally { state.arrivalBusy=false; }
  }
  function toggleFavorite() {
    if (!state.selected) return;
    const code = String(state.selected.codigo);
    state.favorites = state.favorites.some(x=>String(x)===code) ? state.favorites.filter(x => String(x) !== code) : [code, ...state.favorites];
    if(state.favorites.some(x=>String(x)===code)){state.favoriteDetails[code]={...(state.favoriteDetails[code]||{}),...state.selected};}else delete state.favoriteDetails[code];
    store.set('favorites', state.favorites);store.set('favoriteDetails',state.favoriteDetails); renderHomeStops();renderAllFavorites();
    const active = state.favorites.includes(code); $('#detail-favorite').classList.toggle('is-fav', active); $('#detail-favorite').setAttribute('aria-label', active ? 'Quitar de favoritas' : 'Añadir a favoritas'); toast(active ? 'Parada guardada en favoritos' : 'Parada eliminada de favoritos');
  }
  function initMap() {
    if (!window.L) { $('#map').innerHTML = '<div class="empty-state">No se ha podido cargar el mapa. Comprueba tu conexión a internet.</div>'; return; }
    if (!state.map) {
      state.map = L.map('map', { zoomControl:false }).setView([sevilla.lat,sevilla.lon],14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(state.map);
      L.control.zoom({position:'bottomright'}).addTo(state.map);
      state.mapReady = true;
    }
    setTimeout(() => state.map.invalidateSize(),120); renderMapMarkers();
  }
  function renderMapLineOptions() {
    const root=$('#map-line-options');if(!root)return;
    const query=($('#map-line-search')?.value||'').trim().toLocaleLowerCase('es');
    const lines=state.lines.filter(line=>`${line.numero||line.linea||''} ${line.nombre||''}`.toLocaleLowerCase('es').includes(query)).sort((a,b)=>{const aNumber=String(a.numero||a.linea||''),bNumber=String(b.numero||b.linea||'');return Number(state.mapLineIntent.has(bNumber))-Number(state.mapLineIntent.has(aNumber))||aNumber.localeCompare(bNumber,'es',{numeric:true});});
    const count=state.mapLineIntent.size;$('#map-line-count').textContent=`${count} ${count===1?'línea seleccionada':'líneas seleccionadas'}`;$('#map-clear-lines').disabled=!count;
    root.innerHTML=lines.length?lines.map(line=>{const number=String(line.numero||line.linea||'');const active=state.mapLineIntent.has(number);return `<label class="map-line-option"><input type="checkbox" data-map-line="${safe(number)}" ${active?'checked':''}><span class="map-line-dot" style="--line-color:${safe(lineColor(line))}"></span><span class="map-line-copy"><strong>${safe(number)}</strong><small>${safe(line.nombre||`Línea ${number}`)}</small></span></label>`;}).join(''):'<div class="empty-state">No hay líneas que coincidan. Comprueba la conexión de la API.</div>';
  }
  function renderMapMarkers() {
    if (!state.map || !window.L) return;
    state.markers.forEach(m => state.map.removeLayer(m)); state.markers=[];
    const routeCodes = state.mapRoutes.size ? new Set([...state.mapRoutes.values()].flatMap(r=>r.stops.map(s=>String(s.codigo)))) : null;
    const valid = state.stops.filter(s => (!routeCodes || routeCodes.has(String(s.codigo))) && Number.isFinite(+s.latitud) && Number.isFinite(+s.longitud));
    if(routeCodes) valid.length=0; // Selected route layers draw their own stops in route colors.
    const stops = state.location ? valid.map(s=>({...s, _distance:distance(state.location,{lat:+s.latitud,lon:+s.longitud})})).filter(s=>s._distance<1800).slice(0,150) : valid;
    stops.forEach(stop => {
      const marker=L.circleMarker([+stop.latitud,+stop.longitud],{radius:5,weight:1,color:'#f7d8da',fillColor:'#d9232e',fillOpacity:.95});
      marker.bindPopup(`<div class="map-popup"><strong>${safe(stop.nombre || `Parada ${stop.codigo}`)}</strong><small>#${safe(stop.codigo)}</small><br><button data-map-stop="${safe(stop.codigo)}">Ver llegadas</button></div>`).addTo(state.map);
      marker.on('popupopen',ev=>{const btn=ev.popup.getElement().querySelector('[data-map-stop]');btn?.addEventListener('click',()=>openStop(state.stops.find(s=>String(s.codigo)===String(btn.dataset.mapStop))));});
      state.markers.push(marker);
    });
    if (state.location) { const you=L.circleMarker([state.location.lat,state.location.lon],{radius:7,weight:2,color:'#fff',fillColor:'#45a4ff',fillOpacity:1}).bindPopup('Tu ubicación').addTo(state.map);state.markers.push(you);state.map.setView([state.location.lat,state.location.lon],15); }
  }
  async function fetchOfficialRouteGeometry(route) {
    if(route.geometry)return route.geometry;
    const label=/^\d{1,2}$/.test(route.number)?route.number.padStart(2,'0'):route.number.toUpperCase();
    const params=new URLSearchParams({where:`LabelLinea='${label}'`,outFields:'LabelLinea,DestinoRut,Color,NombreLine,NombreRuta,Ruta',returnGeometry:'true',outSR:'4326',f:'geojson'});
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try {const response=await fetch(`${officialLineLayer}?${params}`,{signal:controller.signal,headers:{Accept:'application/geo+json, application/json'}});if(!response.ok)throw new Error(`GIS HTTP ${response.status}`);const data=await response.json();if(data.error)throw new Error(data.error.message||'Servicio de recorridos no disponible');route.geometry=data;return data;}finally{clearTimeout(timer);}
  }
  function lineGeometryGroups(geometry){
    const groups=new Map();for(const feature of geometry?.features||[]){const properties=feature.properties||{},key=String(properties.DestinoRut||properties.NombreRuta||properties.Ruta||'Recorrido');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(feature);}
    return [...groups.entries()].sort(([a],[b])=>a.localeCompare(b,'es')).map(([destination,features],index)=>{const properties=features[0]?.properties||{},routeId=String(properties.Ruta||''),raw=String(properties.Sentido??properties.SentidoRut??properties.Direction??'');const sense=/^[12]$/.test(raw)?raw:/[12]$/.test(routeId)?routeId.slice(-1):String(index+1);return {sense,destination,features};}).sort((a,b)=>a.sense.localeCompare(b.sense));
  }
  function lineNodeRecords(data){if(Array.isArray(data))return data;for(const key of ['result','paradas','nodos','nodosLinea','nodes','items','results','data'])if(Array.isArray(data?.[key]))return data[key];return [];}
  function lineStopValue(value){if(value==null)return '';if(typeof value==='string'||typeof value==='number')return String(value);if(Array.isArray(value)){for(const item of value){const text=lineStopValue(item);if(text)return text;}return '';}if(typeof value==='object'){for(const key of ['nombre','name','descripcion','description','denominacion','label','texto','value','es','es_ES','codigo','codigoParada','id','numero']){const text=lineStopValue(value[key]);if(text)return text;}}return '';}
  function normalizeLineStop(node){const nested=node.parada&&typeof node.parada==='object'?node.parada:{};const rawCode=node.codigo??node.codigoParada??node.codParada??node.nodo??(typeof node.parada==='object'?nested.codigo??nested.id:node.parada)??node.id??node.stop_id;const code=lineStopValue(rawCode);const known=state.stops.find(stop=>String(stop.codigo)===String(code));const lat=Number(node.latitud??node.latitude??node.lat??node.y??known?.latitud),lon=Number(node.longitud??node.longitude??node.lon??node.lng??node.x??known?.longitud);const rawName=node.nombre??node.descripcion??node.name??nested.nombre??nested.descripcion??nested.name;const nombre=lineStopValue(rawName)||lineStopValue(known?.nombre)||lineStopValue(nested)||`Parada ${code||known?.codigo||''}`;return {...known,...node,codigo:code||known?.codigo,nombre,latitud:Number.isFinite(lat)?lat:known?.latitud,longitud:Number.isFinite(lon)?lon:known?.longitud};}
  function selectedLineDirection(route=state.route){return route?.directions?.find(direction=>direction.sense===route.activeDirection)||route?.directions?.[0]||null;}
  function renderLineDirectionStops(){
    const route=state.route,root=$('#line-direction-stops'),direction=selectedLineDirection(route);if(!root||!route)return;
    const stops=direction?.stops||[];root.innerHTML=stops.length?stops.map((stop,index)=>{const address=stop.direccion_completa||[stop.calle,stop.numero].filter(Boolean).join(' ')||'';const terminal=index===0||index===stops.length-1;return `<li class="line-stop-item ${terminal?'terminal':''}"><span class="line-stop-marker" aria-hidden="true"></span><button class="line-stop-card" data-stop="${safe(stop.codigo)}"><span class="line-stop-copy"><strong>${safe(stop.nombre||`Parada ${stop.codigo}`)}</strong><small>Nº ${safe(stop.codigo)}${address?` · ${safe(address)}`:''}</small></span><span class="line-stop-badge" style="--line-color:${safe(direction?.color||route.color)};--line-text:${lineTextColor(direction?.color||route.color)}">${safe(route.number)}</span></button></li>`;}).join(''):`<li class="line-direction-empty"><span class="material">route</span>${direction?.stopError?'No se pudieron cargar las paradas de este sentido. Vuelve a intentarlo más tarde.':'No hay paradas disponibles para este sentido ahora.'}</li>`;
  }
  function updateLineDetail(){
    const route=state.route;if(!route||!$('#line-direction-tabs'))return;const direction=selectedLineDirection(route),directions=route.directions||[];
    $('#line-direction-tabs').innerHTML=directions.map(item=>`<button class="line-direction-tab ${item.sense===route.activeDirection?'active':''}" data-line-direction="${safe(item.sense)}" aria-pressed="${item.sense===route.activeDirection}"><strong>${item.sense==='1'?'Ida':'Vuelta'}</strong><small>Hacia ${safe(item.destination||item.fallbackLabel)}</small></button>`).join('');
    const buses=route.buses||[],inDirection=buses.filter(bus=>bus.sense===route.activeDirection),unknown=buses.filter(bus=>!bus.sense).length;
    $('#line-live-status').innerHTML=route.busError?'<span class="line-live-dot offline"></span>No se pudo consultar la ubicación de los autobuses.':`<span class="line-live-dot ${inDirection.length?'live':''}"></span><strong>${inDirection.length} ${inDirection.length===1?'autobús':'autobuses'}</strong> en este sentido${unknown?` · ${unknown} sin sentido identificado`:''}<small>Posición en tiempo real</small>`;
    const listMode=route.detailView!=='mapa';$('#line-stops-panel').hidden=!listMode;$('#line-map-panel').hidden=listMode;
    $$('[data-line-view]').forEach(button=>{const active=button.dataset.lineView===(listMode?'paradas':'mapa');button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
    $('#line-stop-count').textContent=direction?.stops?.length||'—';renderLineDirectionStops();if(!listMode)renderLineDetailMap(route,direction);
  }
  function renderLineDetailMap(route,direction){
    const root=$('#line-live-map');if(!root||!window.L)return;
    if(!state.lineDetailMap){state.lineDetailMap=L.map(root,{zoomControl:false}).setView([sevilla.lat,sevilla.lon],13);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(state.lineDetailMap);L.control.zoom({position:'bottomright'}).addTo(state.lineDetailMap);state.lineDetailMapLayer=L.layerGroup().addTo(state.lineDetailMap);}
    setTimeout(()=>state.lineDetailMap?.invalidateSize(),80);state.lineDetailMapLayer.clearLayers();const bounds=L.latLngBounds();
    if(direction?.features?.length){const geometryLayer=L.geoJSON({type:'FeatureCollection',features:direction.features},{style:()=>({color:direction.color||route.color,weight:6,opacity:.9,lineCap:'round',lineJoin:'round'})}).addTo(state.lineDetailMapLayer);if(geometryLayer.getBounds().isValid())bounds.extend(geometryLayer.getBounds());}
    for(const stop of direction?.stops||[]){if(!Number.isFinite(+stop.latitud)||!Number.isFinite(+stop.longitud))continue;L.circleMarker([+stop.latitud,+stop.longitud],{radius:5,weight:2,color:'#fff',fillColor:direction.color||route.color,fillOpacity:1}).bindPopup(`<strong>${safe(stop.nombre||`Parada ${stop.codigo}`)}</strong><br>#${safe(stop.codigo)}`).addTo(state.lineDetailMapLayer);bounds.extend([+stop.latitud,+stop.longitud]);}
    const buses=(route.buses||[]).filter(bus=>bus.sense===route.activeDirection);for(const bus of buses){if(!bus.position)continue;const color=route.directionColors?.[bus.sense]||direction?.color||route.color,icon=L.divIcon({className:'',html:`<span class="bus-marker" style="--line-color:${safe(color)}">directions_bus</span>`,iconSize:[36,36],iconAnchor:[18,18]});L.marker(bus.position,{icon,zIndexOffset:1000}).bindPopup(`<div class="bus-popup"><strong>Línea ${safe(route.number)} · ${safe(bus.label)}</strong><span>${safe(direction?.destination||'Sentido '+(bus.sense==='1'?'ida':'vuelta'))}</span></div>`).addTo(state.lineDetailMapLayer);bounds.extend(bus.position);}
    if(bounds.isValid())state.lineDetailMap.fitBounds(bounds.pad(.12));else state.lineDetailMap.setView([sevilla.lat,sevilla.lon],13);
  }
  async function refreshLineDetailBuses(route=state.route){
    if(!route||route!==state.route)return;try{const response=await fetch(proxyEndpoint(`/proxy/buses/${encodeURIComponent(route.number)}`),{headers:{Accept:'application/json'},cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.detail||`HTTP ${response.status}`);route.buses=busRecords(data).map((bus,index)=>({raw:bus,position:busPosition(bus),sense:busDirection(bus,route),label:bus.vehiculo??bus.vehicle??bus.coche??bus.id??`Bus ${index+1}`})).filter(bus=>bus.position);route.busError=false;}catch{route.buses=[];route.busError=true;}if(route===state.route)updateLineDetail();
  }
  async function loadLineDirectionData(route){
    const [geometryResult,...stopResults]=await Promise.allSettled([fetchOfficialRouteGeometry(route),1,2].map((value,index)=>index===0?value:fetch(proxyEndpoint(`/proxy/nodos-linea/${encodeURIComponent(route.number)}/${value}`)).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.detail||`HTTP ${response.status}`);return data;})));
    if(route!==state.route)return;const geometry=geometryResult.status==='fulfilled'?geometryResult.value:null,groups=lineGeometryGroups(geometry),fallbackColor=groups.flatMap(group=>group.features).map(feature=>feature.properties?.Color).find(color=>/^#[\da-f]{6}$/i.test(color||''))||route.color;
    route.directionColors={'1':fallbackColor,'2':alternateDirectionColor(fallbackColor)};route.destinationDirections={};for(const group of groups){for(const feature of group.features){const properties=feature.properties||{},destination=properties.DestinoRut||properties.NombreRuta;if(destination)route.destinationDirections[destinationKey(destination)]=group.sense;}}
    route.directions=['1','2'].map((sense,index)=>{const group=groups.find(item=>item.sense===sense),result=stopResults[index],payload=result?.status==='fulfilled'?result.value:null,liveRecords=lineNodeRecords(payload),catalogRecords=(route.stops||[]).filter(stop=>String(stop.sentido)===sense).sort((a,b)=>(Number(a.orden)||0)-(Number(b.orden)||0)),records=liveRecords.length?liveRecords:catalogRecords,stops=records.map(normalizeLineStop).filter(stop=>stop.codigo!=null);return {sense,destination:group?.destination||'',fallbackLabel:index===0?'Ida':'Vuelta',features:group?.features||[],color:route.directionColors[sense],stops,stopError:!stops.length,stopsFromCatalog:!liveRecords.length&&stops.length>0};});
    state.stops=mergeByCode(state.stops,route.directions.flatMap(direction=>direction.stops));
    route.activeDirection=route.activeDirection||'1';route.detailView='paradas';updateLineDetail();await refreshLineDetailBuses(route);if(route===state.route&&!state.lineDetailTimer)state.lineDetailTimer=setInterval(()=>refreshLineDetailBuses(),25000);
  }
  function disposeLineDetail(){if(state.lineDetailTimer){clearInterval(state.lineDetailTimer);state.lineDetailTimer=null;}state.lineDetailMap?.remove();state.lineDetailMap=null;state.lineDetailMapLayer=null;}
  function clearBusMarkers(lineNumber) { if(!lineNumber&&state.busTimer){clearInterval(state.busTimer);state.busTimer=null;} for(const [id,marker] of state.busMarkers){if(!lineNumber||id.startsWith(`${lineNumber}:`)){state.map?.removeLayer(marker);state.busMarkers.delete(id);}} }
  function setBusFeed(kind,text){const badge=$('#bus-feed-state');badge.className=`bus-feed-state ${kind}`;badge.querySelector('span').textContent=text;}
  function busRecords(data) {
    if(Array.isArray(data)) return data;
    if(data?.features) return data.features.map(f=>({...f.properties,geometry:f.geometry}));
    for(const key of ['result','buses','vehiculos','vehículos','vehicles','data','resultado','results']) if(Array.isArray(data?.[key])) return data[key];
    return data && typeof data==='object' ? [data] : [];
  }
  function busPosition(bus) {
    const point=bus.geometry?.coordinates || bus.position?.coordinates || bus.posicion || bus.location || bus.ubicacion || bus.coordenadas;
    const rawLatE6=bus.latitudE6 ?? bus.latitudeE6, rawLonE6=bus.longitudE6 ?? bus.longitudeE6;
    const latE6=rawLatE6==null?NaN:Number(rawLatE6), lonE6=rawLonE6==null?NaN:Number(rawLonE6);
    let lat=Number.isFinite(latE6)?latE6/1_000_000:Number(bus.latitud ?? bus.latitude ?? bus.lat ?? bus.LAT ?? bus.LATITUD ?? bus.y ?? point?.lat ?? point?.latitud ?? point?.latitude ?? (Array.isArray(point)?point[1]:undefined));
    let lon=Number.isFinite(lonE6)?lonE6/1_000_000:Number(bus.longitud ?? bus.longitude ?? bus.lon ?? bus.LON ?? bus.LONGITUD ?? bus.lng ?? bus.x ?? point?.lon ?? point?.longitud ?? point?.lng ?? point?.longitude ?? (Array.isArray(point)?point[0]:undefined));
    if(bus.geometry?.coordinates && Number.isFinite(lat) && Number.isFinite(lon)) { lon=Number(bus.geometry.coordinates[0]);lat=Number(bus.geometry.coordinates[1]); }
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180) return null;
    return [lat,lon];
  }
  function busDirection(bus,route) {
    const raw=bus.sentido??bus.direction??bus.direccion??bus.sentidoNombre??bus.directionName??bus.codigoSentido??bus.codSentido??bus.idSentido;
    const value=String(raw??'').trim().toLocaleLowerCase('es');
    if(/^(?:sentido\s*)?1\b/.test(value)||/\b(ida|salida|outbound)\b/.test(value))return '1';
    if(/^(?:sentido\s*)?2\b/.test(value)||/\b(vuelta|regreso|inbound)\b/.test(value))return '2';
    const destination=String(bus.destino??bus.DestinoRut??bus.destination??'').trim().toLocaleUpperCase('es');
    return route.destinationDirections?.[destinationKey(destination)]||'';
  }
  async function refreshBusPositions() {
    if(!state.mapRoutes.size||!state.map||state.busRefreshing) return;
    state.busRefreshing=true;
    let total=0,errors=0;
    try { for(const route of [...state.mapRoutes.values()]){
      try {
      const response=await fetch(proxyEndpoint(`/proxy/buses/${encodeURIComponent(route.number)}`),{headers:{Accept:'application/json'},cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.detail||`HTTP ${response.status}`);
        if(!state.mapRoutes.has(route.number))continue;
        route.lastBusSuccess=Date.now();
        const current=new Set(),records=busRecords(data);
        records.forEach((bus,index)=>{if(!state.mapRoutes.has(route.number))return;const pos=busPosition(bus);if(!pos)return;const id=`${route.number}:${bus.vehiculo??bus.vehicle??bus.idVehiculo??bus.coche??bus.id??index}`;current.add(id);total++;
          const sense=busDirection(bus,route);const busColor=route.directionColors?.[sense]||route.color;const icon=L.divIcon({className:'',html:`<span class="bus-marker" style="--line-color:${busColor}">directions_bus</span>`,iconSize:[34,34],iconAnchor:[17,17]});const label=bus.vehiculo??bus.vehicle??bus.coche??bus.id??`Bus ${index+1}`;const detail=[sense?`Sentido ${sense}`:'',bus.hora??bus.timestamp??bus.actualizado?`Actualizado ${bus.hora??bus.timestamp??bus.actualizado}`:'Posición comunicada por TUSSAM'].filter(Boolean).join(' · ');let marker=state.busMarkers.get(id);
          if(marker){marker.setLatLng(pos);marker.setIcon(icon);marker.setPopupContent(`<div class="bus-popup"><strong>Línea ${safe(route.number)} · Bus ${safe(label)}</strong><span>${safe(detail)}</span></div>`);}else{marker=L.marker(pos,{icon,zIndexOffset:1000}).bindPopup(`<div class="bus-popup"><strong>Línea ${safe(route.number)} · Bus ${safe(label)}</strong><span>${safe(detail)}</span></div>`).addTo(state.map);state.busMarkers.set(id,marker);}
        });
        for(const [id,marker] of state.busMarkers)if(id.startsWith(`${route.number}:`)&&!current.has(id)){state.map.removeLayer(marker);state.busMarkers.delete(id);}
      }catch{errors++;if(route.lastBusSuccess&&Date.now()-route.lastBusSuccess>120000)clearBusMarkers(route.number);}
    }} finally {state.busRefreshing=false;}
    const retained=state.busMarkers.size>0;
    setBusFeed(total?'live':errors?'warn':'warn',total?`${total} bus${total===1?'':'es'} en mapa`:errors?(retained?'Feed inestable · última posición conservada':'Posiciones no disponibles'):'Sin buses activos ahora');
  }
  async function enableMapLine(number,name,stops) {
    number=String(number);state.mapLineIntent.add(number);if(state.mapRoutes.has(number))return;
    setBusFeed('',`Cargando línea ${number}…`);
    try { stops=stops||asArray(await api(`/lineas/${encodeURIComponent(number)}/paradas`));if(!stops.length)throw new Error('No hay paradas para esta línea.'); }
    catch(error){setBusFeed('warn',`No se pudo cargar ${number}`);renderMapLineOptions();toast(`No se pudo cargar la línea ${number}: ${error.message}`);return;}
    if(!state.mapLineIntent.has(number))return;
    if(state.mapRoutes.has(number))return;
    state.stops=mergeByCode(state.stops,stops);const meta=state.lines.find(x=>String(x.numero||x.linea)===number);const route={number,name:name||meta?.nombre||`Línea ${number}`,stops,color:lineColor(meta||{numero:number}),layer:L.layerGroup().addTo(state.map)};state.mapRoutes.set(number,route);
    renderMapLineOptions();renderMapMarkers();await drawMapLine(route);if(!state.mapRoutes.has(number))return;if(!state.busTimer)state.busTimer=setInterval(refreshBusPositions,25000);await refreshBusPositions();
  }
  function disableMapLine(number){number=String(number);state.mapLineIntent.delete(number);const route=state.mapRoutes.get(number);if(route){state.map.removeLayer(route.layer);state.mapRoutes.delete(number);}clearBusMarkers(number);renderMapLineOptions();renderMapMarkers();if(!state.mapRoutes.size){clearBusMarkers();setBusFeed('','Selecciona líneas');$('#route-source-note').textContent='Selecciona una o varias líneas para ver sus paradas, recorridos y autobuses disponibles.';}}
  async function drawMapLine(route) {
    const mapLayer=route.layer;if(!mapLayer)return;
    let geometry=null,error=null;
    try{geometry=await fetchOfficialRouteGeometry(route);}catch(cause){error=cause;}
    if(!state.mapRoutes.has(route.number))return;
    const directions=new Map();
    for(const feature of geometry?.features||[]){const properties=feature.properties||{},key=String(properties.DestinoRut||properties.NombreRuta||properties.Ruta||'Recorrido');if(!directions.has(key))directions.set(key,[]);directions.get(key).push(feature);}
    const orderedDirections=[...directions.entries()].sort(([a],[b])=>a.localeCompare(b,'es'));const bounds=L.latLngBounds();
    const officialColor=orderedDirections.flatMap(([,features])=>features).map(f=>f.properties?.Color).find(color=>/^#[\da-f]{6}$/i.test(color||''))||route.color;
    route.directionColors={'1':officialColor,'2':alternateDirectionColor(officialColor)};route.destinationDirections={};
    orderedDirections.forEach(([destination,features],index)=>{const properties=features[0]?.properties||{},routeId=String(properties.Ruta||''),rawSense=String(properties.Sentido??properties.SentidoRut??properties.Direction??'');const routeSense=/^[12]$/.test(rawSense)?rawSense:/[12]$/.test(routeId)?routeId.slice(-1):String(index+1);const color=route.directionColors[routeSense]||route.directionColors['1'];for(const feature of features){const name=feature.properties?.DestinoRut||feature.properties?.NombreRuta;if(name)route.destinationDirections[destinationKey(name)]=routeSense;}const layer=L.geoJSON({type:'FeatureCollection',features},{style:()=>({color,weight:6,opacity:.95,lineCap:'round',lineJoin:'round'})}).addTo(mapLayer);if(layer.getBounds().isValid())bounds.extend(layer.getBounds());});
    if(bounds.isValid()&&state.mapRoutes.size===1)state.map.fitBounds(bounds.pad(.1));
    route.stops.filter(s=>Number.isFinite(+s.latitud)&&Number.isFinite(+s.longitud)).forEach(stop=>{const marker=L.circleMarker([+stop.latitud,+stop.longitud],{radius:5,weight:2,color:'#fff',fillColor:route.color,fillOpacity:.98}).bindPopup(`<div class="route-stop-popup"><strong>${safe(stop.nombre||`Parada ${stop.codigo}`)}</strong><span>#${safe(stop.codigo)} · Línea ${safe(route.number)}</span><br><button data-map-route-stop="${safe(stop.codigo)}">Ver llegadas</button></div>`).addTo(mapLayer);marker.on('popupopen',ev=>{ev.popup.getElement().querySelector('[data-map-route-stop]')?.addEventListener('click',()=>openStop(state.stops.find(s=>String(s.codigo)===String(stop.codigo))||stop));});});
    $('#route-source-note').textContent=orderedDirections.length?`Línea ${route.number}: recorrido oficial por sentido; ida y vuelta aparecen con trazo continuo y colores distintos. Las paradas proceden de API-TUSSAM.`:error?`Línea ${route.number}: el recorrido oficial no está disponible ahora; mostramos solo sus paradas para evitar inventar conexiones. No se pudo consultar la geometría GIS.`:`Línea ${route.number}: la capa oficial no publica geometría. Mostramos solo las paradas para evitar inventar el trazado.`;
  }
  async function openRouteOnMap() {
    if(!state.route)return;
    view('mapa');await enableMapLine(state.route.number,state.route.name,state.route.stops);
    $('#map-hint').textContent='Las líneas seleccionadas muestran sus paradas y los autobuses comunicados por el servicio.';
  }
  async function locate() {
    if (!navigator.geolocation) { toast('Este navegador no permite usar la ubicación'); return; }
    toast('Solicitando tu ubicación…');
    navigator.geolocation.getCurrentPosition(async pos => {
      state.location={lat:pos.coords.latitude,lon:pos.coords.longitude};$('#location-note').hidden=true;
      try {
        const data=await api(`/cercanas?lat=${state.location.lat}&lon=${state.location.lon}&radio=1200&max_paradas=5`);
        state.nearby=Array.isArray(data.paradas)?data.paradas:[];
        for(const s of state.nearby) if(!state.stops.some(x=>String(x.codigo)===String(s.codigo))) state.stops.push(s);
        renderHomeStops();if(state.mapReady)renderMapMarkers();toast('Paradas cercanas actualizadas');
      } catch(error) { renderHomeStops();toast(`Ubicación obtenida, pero no se pudo consultar la API: ${error.message}`); }
    },error=>{const denied=error.code===1;$('#location-note').hidden=false;$('#location-note').textContent=denied?'Se muestran las paradas del centro. Para ver las más cercanas, permite la ubicación en los ajustes de permisos del navegador y vuelve a intentarlo.':'No se pudo obtener la ubicación; seguimos mostrando las paradas del centro.';toast(denied?'Ubicación bloqueada: revisa los permisos del navegador.':'No se pudo obtener tu ubicación.');},{enableHighAccuracy:true,timeout:12000,maximumAge:60000});
  }
  function renderClock(){ $('#clock').textContent=new Date().toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}); }

  $$('.nav-item').forEach(btn=>btn.addEventListener('click',()=>view(btn.dataset.view)));
  document.addEventListener('click',e=>{const btn=e.target.closest('[data-go]');if(!btn)return;e.preventDefault();view(btn.dataset.go);if(btn.dataset.go==='buscar')$('#directory-search').focus();});
  window.addEventListener('popstate',event=>{const name=event.state?.tussamView||location.hash.slice(1)||'inicio';view(name,{history:false});});
  $('#settings-open').addEventListener('click',()=>{$('#api-url').value=state.api;$('#settings-dialog').showModal();});
  $('#save-api').addEventListener('click',async e=>{e.preventDefault();const url=normalizeBase($('#api-url').value);if(url!=='/api'&&!/^https?:\/\//i.test(url)){toast('Escribe /api o una URL http o https válida');return;}state.api=url;store.set('api',url);$('#settings-dialog').close();state.stops=[];state.lines=[];state.nearby=[];await loadCatalog();toast(state.lines.length?'Conexión actualizada':'No se pudo conectar con esa API');});
  $('#directory-search').addEventListener('input',e=>{state.query=e.target.value;state.stopLimit=120;$('#clear-search').classList.toggle('hidden',!state.query);renderDirectory();});
  $('#clear-search').addEventListener('click',()=>{$('#directory-search').value='';state.query='';state.stopLimit=120;$('#clear-search').classList.add('hidden');renderDirectory();$('#directory-search').focus();});
  $$('#line-filters .filter').forEach(btn=>btn.addEventListener('click',()=>{$$('#line-filters .filter').forEach(x=>{x.classList.toggle('active',x===btn);x.setAttribute('aria-pressed',String(x===btn));});state.filter=btn.dataset.filter;state.stopLimit=120;renderDirectory();}));
  $('#refresh-directory').addEventListener('click',async()=>{await loadCatalog();toast('Catálogo actualizado');});
  $('#nearby-list').addEventListener('click',e=>{const btn=e.target.closest('[data-stop]');if(btn)openStop(state.stops.find(s=>String(s.codigo)===String(btn.dataset.stop))||state.nearby.find(s=>String(s.codigo)===String(btn.dataset.stop)));});
  $('#favorites-list').addEventListener('click',e=>{const btn=e.target.closest('[data-stop]');if(btn)openStop(favoriteStop(btn.dataset.stop));});
  $('#all-favorites-list').addEventListener('click',e=>{const remove=e.target.closest('[data-remove-favorite]');if(remove){const code=String(remove.dataset.removeFavorite);state.favorites=state.favorites.filter(item=>String(item)!==code);delete state.favoriteDetails[code];store.set('favorites',state.favorites);store.set('favoriteDetails',state.favoriteDetails);renderHomeStops();renderAllFavorites();toast('Parada eliminada de favoritas');return;}const stopBtn=e.target.closest('[data-stop]');if(stopBtn)openStop(favoriteStop(stopBtn.dataset.stop));});
  $('#directory-results').addEventListener('click',async e=>{
    const directionButton=e.target.closest('[data-line-direction]');if(directionButton&&state.route){state.route.activeDirection=directionButton.dataset.lineDirection;updateLineDetail();return;}
    const lineViewButton=e.target.closest('[data-line-view]');if(lineViewButton&&state.route){state.route.detailView=lineViewButton.dataset.lineView;updateLineDetail();return;}
    if(e.target.closest('[data-more-stops]')){state.stopLimit+=120;renderDirectory();return;}
    const mapRoute=e.target.closest('#show-line-map');
    if(mapRoute){await openRouteOnMap();return;}
    const stopBtn=e.target.closest('[data-stop]');
    if(stopBtn){const stop=state.stops.find(s=>String(s.codigo)===String(stopBtn.dataset.stop));openStop(stop);return;}
    const lineBtn=e.target.closest('[data-line]');
    if(lineBtn){
      const number=lineBtn.dataset.line;const match=state.lines.find(x=>String(x.numero)===number);
      try{
        const stops=asArray(await api(`/lineas/${encodeURIComponent(number)}/paradas`));
        if(!stops.length){toast(`No hay recorrido disponible para la línea ${number}`);return;}
        const lineName=match?.nombre||`Línea ${number}`;
        disposeLineDetail();const route={number,name:lineName,stops,color:lineColor(match||{numero:number}),directions:[],buses:[],detailView:'paradas'};state.route=route;
        const routeColor=lineColor(match||{numero:number});
        $('#directory-results').innerHTML=`<div class="line-detail"><button class="back-link" id="line-back"><span class="material">arrow_back</span> Líneas y paradas</button><header class="line-detail-header"><span class="line-detail-badge" style="--line-color:${safe(routeColor)};--line-text:${lineTextColor(routeColor)}">${safe(number)}</span><div class="line-detail-title"><p class="eyebrow">LÍNEA TUSSAM</p><h2>${safe(lineName)}</h2><p>Recorrido y servicio en tiempo real</p></div></header><div class="line-direction-tabs" id="line-direction-tabs"><button class="line-direction-tab active" data-line-direction="1" aria-pressed="true" disabled><strong>Ida</strong><small>Cargando destino…</small></button><button class="line-direction-tab" data-line-direction="2" aria-pressed="false" disabled><strong>Vuelta</strong><small>Cargando destino…</small></button></div><div class="line-live-status" id="line-live-status"><span class="line-live-dot"></span>Consultando autobuses…</div><div class="line-display-toggle" role="group" aria-label="Vista del recorrido"><button class="active" data-line-view="paradas" aria-pressed="true"><span class="material">format_list_bulleted</span> Paradas</button><button data-line-view="mapa" aria-pressed="false"><span class="material">map</span> Mapa</button></div><div id="line-stops-panel"><div class="line-stops-heading"><div><p class="eyebrow">RECORRIDO</p><h3>Paradas del sentido</h3></div><span class="line-stop-count" id="line-stop-count">—</span></div><ol class="line-stop-list" id="line-direction-stops" style="--line-color:${safe(routeColor)}"><li class="line-direction-empty"><span class="material">sync</span>Cargando paradas de ida…</li></ol></div><div id="line-map-panel" hidden><div id="line-live-map" class="line-live-map" role="img" aria-label="Mapa del recorrido y autobuses de la línea"></div><p class="line-map-caption">El mapa muestra los autobuses que TUSSAM comunica para el sentido seleccionado.</p></div></div>`;
        $('#results-count').textContent=`Recorrido ${number}`;
        $('#directory-results #line-back').addEventListener('click',()=>{disposeLineDetail();state.route=null;renderDirectory();});
        state.stops=mergeByCode(state.stops,stops);
        loadLineDirectionData(route);
      }catch(error){toast(`No se pudo cargar el recorrido: ${error.message}`);}
    }
  });
  function mergeByCode(existing, incoming){const map=new Map(existing.map(s=>[String(s.codigo),s]));incoming.forEach(s=>map.set(String(s.codigo),{...map.get(String(s.codigo)),...s}));return [...map.values()];}
  $('#detail-back').addEventListener('click',()=>view(state.detailReturnView||'buscar'));
  $('#detail-favorite').addEventListener('click',toggleFavorite);
  $('#refresh-arrivals').addEventListener('click',()=>loadArrivals());
  $('#theme-toggle').addEventListener('click',()=>{state.theme=state.theme==='dark'?'light':'dark';store.set('theme',state.theme);applyTheme();});
  $('#map-line-search').addEventListener('input',renderMapLineOptions);
  $('#map-line-options').addEventListener('change',e=>{const input=e.target.closest('[data-map-line]');if(!input)return;if(input.checked)enableMapLine(input.dataset.mapLine);else disableMapLine(input.dataset.mapLine);});
  $('#map-clear-lines').addEventListener('click',()=>{for(const number of [...state.mapLineIntent])disableMapLine(number);});
  $('#locate-btn').addEventListener('click',locate);$('#map-locate').addEventListener('click',locate);
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();state.installPrompt=event;$('#install-app').hidden=false;});
  $('#install-app').addEventListener('click',async()=>{if(!state.installPrompt)return;state.installPrompt.prompt();await state.installPrompt.userChoice;state.installPrompt=null;$('#install-app').hidden=true;});
  window.addEventListener('appinstalled',()=>{$('#install-app').hidden=true;toast('TUSSAM instalada');});
  const updateOfflineState=()=>{$('#offline-note').hidden=navigator.onLine;};window.addEventListener('online',updateOfflineState);window.addEventListener('offline',updateOfflineState);updateOfflineState();
  document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();view('buscar');$('#directory-search').focus();}});
  applyTheme();renderClock();renderHomeStops();renderDirectory();renderMapLineOptions();setInterval(renderClock,30000);const initialView=location.hash.slice(1);view(['inicio','buscar','mapa','avisos','favoritas','creditos'].includes(initialView)?initialView:'inicio',{history:false});loadCatalog();
  if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./service-worker.js').catch(()=>{});
})();
