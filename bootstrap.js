const screenNames = ['home', 'buscar', 'mapa', 'avisos', 'favoritas', 'creditos', 'detalle'];
const screenRoot = document.querySelector('#app-screens');

try {
  const screens = await Promise.all(screenNames.map(async name => {
    const response = await fetch(`./screens/${name}.html`);
    if (!response.ok) throw new Error(`No se pudo cargar la pantalla ${name}`);
    return response.text();
  }));

  screenRoot.innerHTML = screens.join('\n');
  await import('./app.js');
} catch (error) {
  screenRoot.innerHTML = '<div class="empty-state screen-load-error" role="alert"><span class="material">wifi_off</span>No se pudieron cargar las pantallas. Comprueba la conexión y recarga la app.</div>';
  console.error('Error al iniciar Better TUSSAM:', error);
}
