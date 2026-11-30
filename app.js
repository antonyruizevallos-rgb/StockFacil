(function () {
  'use strict';
  const K = { prod: 'sf_productos', mov: 'sf_movimientos', ses: 'sf_sesion', usrs: 'sf_usuarios', ver: 'sf_version' };
  const mem = {};
  const $ = (s) => document.querySelector(s);
  const f2 = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- almacenamiento (localStorage con respaldo en memoria) ----------
  function leer(k, def) {
    try { const v = localStorage.getItem(k); if (v) return JSON.parse(v); } catch (e) { /* sin acceso */ }
    return k in mem ? mem[k] : def;
  }
  function guardar(k, v) {
    mem[k] = v;
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin acceso */ }
  }
  function quitar(k) {
    delete mem[k];
    try { localStorage.removeItem(k); } catch (e) { /* sin acceso */ }
  }
  const cuentas = () => leer(K.usrs, []);
  const mismoUsuario = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  // Cada cuenta tiene su propio inventario: los datos se guardan bajo el nombre de usuario.
  const dueno = () => String(leer(K.ses, null) || '').toLowerCase();
  const kProd = () => K.prod + ':' + dueno();
  const kMov = () => K.mov + ':' + dueno();
  const productos = () => leer(kProd(), []);
  const movs = () => leer(kMov(), []);

  // Versión 3: varias cuentas (se guardan para siempre en este navegador) y datos separados por cuenta.
  function iniciarDatos() {
    const v = leer(K.ver, null);
    if (v === 3) return;
    const viejo = leer('sf_usuario', null);              // versión 2: una sola cuenta
    if (v === 2 && viejo && !leer(K.usrs, null)) {
      guardar(K.usrs, [viejo]);
      guardar(K.prod + ':' + viejo.nombre.toLowerCase(), leer('sf_productos', []));
      guardar(K.mov + ':' + viejo.nombre.toLowerCase(), leer('sf_movimientos', []));
    } else if (v !== 2) {
      guardar(K.ses, null);                              // versión 1: tenía datos de ejemplo
    }
    ['sf_productos', 'sf_movimientos', 'sf_usuario'].forEach(quitar);
    if (!leer(K.usrs, null)) guardar(K.usrs, []);
    guardar(K.ver, 3);
  }

  // Contraseña guardada como huella SHA-256 (no en texto plano) cuando el navegador lo permite.
  async function huella(texto) {
    try {
      if (window.crypto && crypto.subtle) {
        const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sf:' + texto));
        return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
      }
    } catch (e) { /* sin crypto.subtle */ }
    return 'plano:' + texto;
  }

  // ---------- formato ----------
  const precio = (n) => 'S/ ' + Number(n).toFixed(2);
  function fecha(iso, hora) {
    const d = new Date(iso);
    return f2(d.getDate()) + '/' + f2(d.getMonth() + 1) + '/' + d.getFullYear() + (hora ? ' ' + f2(d.getHours()) + ':' + f2(d.getMinutes()) : '');
  }
  function hoyISO() { const d = new Date(); return d.getFullYear() + '-' + f2(d.getMonth() + 1) + '-' + f2(d.getDate()); }
  const mismoDia = (iso) => fecha(iso) === fecha(new Date().toISOString());

  // ---------- lógica de stock ----------
  function mover(id, tipo, cant, cuando) {
    const ps = productos();
    const p = ps.find((x) => x.id === id);
    if (!p) throw new Error('Producto no encontrado.');
    if (!Number.isInteger(cant) || cant < 1) throw new Error('La cantidad debe ser un número entero mayor que 0.');
    if (tipo === 'Salida' && cant > p.stock) throw new Error('Stock insuficiente. Solo quedan ' + p.stock + ' unidades.');
    p.stock += tipo === 'Entrada' ? cant : -cant;
    guardar(kProd(), ps);
    const ms = movs();
    ms.push({ id: Date.now(), productoId: id, tipo, cantidad: cant, fecha: (cuando || new Date()).toISOString() });
    guardar(kMov(), ms);
    return tipo === 'Salida' && p.stock < p.minimo ? p.nombre + ' quedó en ' + p.stock + ', por debajo del mínimo (' + p.minimo + ').' : null;
  }
  const opciones = (conStock) => productos().length ? productos().map((p) =>
    '<option value="' + p.id + '">' + esc(p.nombre) + (conStock ? ' · stock ' + p.stock : '') + '</option>').join('')
    : '<option value="">Aún no hay productos</option>';

  // ---------- páginas ----------
  const paginas = {
    login() {
      const fr = $('#registro'), fl = $('#login');
      const tabs = { login: $('#tab-login'), registro: $('#tab-registro') };
      // Siempre hay dos opciones: Registrarme (sin cuenta) e Iniciar sesión (con cuenta).
      function mostrar(cual, enfocar) {
        const esLogin = cual === 'login';
        fl.hidden = !esLogin; fr.hidden = esLogin;
        tabs.login.setAttribute('aria-selected', String(esLogin)); tabs.login.tabIndex = esLogin ? 0 : -1;
        tabs.registro.setAttribute('aria-selected', String(!esLogin)); tabs.registro.tabIndex = esLogin ? -1 : 0;
        ['#error', '#r-error', '#aviso'].forEach((id) => { $(id).textContent = ''; });
        document.title = (esLogin ? 'Iniciar sesión' : 'Registrarme') + ' · StockFácil';
        if (enfocar) (esLogin ? $('#usuario') : $('#r-usuario')).focus();
      }
      tabs.login.addEventListener('click', () => mostrar('login', true));
      tabs.registro.addEventListener('click', () => mostrar('registro', true));
      Object.keys(tabs).forEach((k) => tabs[k].addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const otro = k === 'login' ? 'registro' : 'login';
        mostrar(otro, false); tabs[otro].focus();
      }));

      fr.addEventListener('submit', async (e) => {
        e.preventDefault();
        const u = $('#r-usuario').value.trim(), c = $('#r-clave').value, c2 = $('#r-clave2').value, er = $('#r-error');
        if (u.length < 3) { er.textContent = 'El nombre de usuario debe tener al menos 3 caracteres.'; return; }
        if (c.length < 6) { er.textContent = 'La contraseña debe tener al menos 6 caracteres.'; return; }
        if (c !== c2) { er.textContent = 'Las contraseñas no coinciden.'; return; }
        const clave = await huella(c);
        const lista = cuentas();
        if (lista.some((x) => mismoUsuario(x.nombre, u))) {
          er.textContent = 'Ese nombre de usuario ya está registrado. Inicia sesión o elige otro.';
          return;
        }
        lista.push({ nombre: u, clave });
        guardar(K.usrs, lista);
        try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (x) { /* opcional */ }
        fr.reset();
        mostrar('login', false);
        $('#usuario').value = u;
        $('#aviso').textContent = 'Cuenta creada. Ahora inicia sesión.';
        $('#clave').focus();
      });

      fl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const u = $('#usuario').value.trim(), c = $('#clave').value, er = $('#error');
        $('#aviso').textContent = '';
        const reg = cuentas().find((x) => mismoUsuario(x.nombre, u));
        if (!reg) { er.textContent = 'No encontramos esa cuenta. Si aún no tienes una, usa «Registrarme».'; return; }
        if ((await huella(c)) !== reg.clave) { er.textContent = 'Contraseña incorrecta.'; return; }
        guardar(K.ses, reg.nombre);
        location.href = 'panel.html';
      });

      mostrar(cuentas().length ? 'login' : 'registro', true);
    },

    panel() {
      const ps = productos(), bajos = ps.filter((p) => p.stock < p.minimo);
      $('#total').textContent = ps.length;
      $('#bajo').textContent = bajos.length;
      $('#hoy').textContent = movs().filter((m) => mismoDia(m.fecha)).length;
      $('#alertas').innerHTML = bajos.length
        ? bajos.map((p) => '<tr><td>' + esc(p.nombre) + '</td><td>' + p.stock + '</td><td>' + p.minimo +
          '</td><td><span class="badge rojo">Stock bajo</span></td></tr>').join('')
        : '<tr><td colspan="4" class="vacio">No hay productos con stock bajo.</td></tr>';
    },

    productos() {
      const cuerpo = $('#lista'), dlg = $('#dlg'), form = $('#fprod');
      function cargarCategorias() {
        const actual = $('#categoria').value;
        const cats = [...new Set(productos().map((p) => p.categoria))].sort();
        $('#categoria').innerHTML = '<option value="">Todas las categorías</option>' +
          cats.map((c) => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
        $('#categoria').value = cats.includes(actual) ? actual : '';
      }
      function pintar() {
        const q = $('#buscar').value.trim().toLowerCase(), cat = $('#categoria').value;
        const filas = productos().filter((p) => p.nombre.toLowerCase().includes(q) && (!cat || p.categoria === cat));
        cuerpo.innerHTML = filas.length ? filas.map((p) =>
          '<tr><td>' + esc(p.nombre) + '</td><td>' + esc(p.categoria) + '</td><td>' + precio(p.precio) +
          '</td><td><span class="badge ' + (p.stock < p.minimo ? 'rojo' : 'verde') + '">' + p.stock +
          '</span></td><td>' + p.minimo + '</td><td><button class="enlace" type="button" data-acc="editar" data-id="' + p.id +
          '">Editar</button><button class="enlace peligro" type="button" data-acc="eliminar" data-id="' + p.id +
          '">Eliminar</button></td></tr>').join('')
          : '<tr><td colspan="6" class="vacio">' + (productos().length
            ? 'No se encontraron productos con ese filtro.'
            : 'Aún no hay productos. Usa «+ Agregar producto» para crear el primero.') + '</td></tr>';
      }
      function abrir(p) {
        $('#dlg-titulo').textContent = p ? 'Editar producto' : 'Agregar producto';
        form.reset();
        $('#f-error').textContent = '';
        $('#f-id').value = p ? p.id : '';
        if (p) {
          $('#f-nombre').value = p.nombre; $('#f-categoria').value = p.categoria; $('#f-precio').value = p.precio;
          $('#f-stock').value = p.stock; $('#f-minimo').value = p.minimo;
        }
        dlg.showModal();
      }
      $('#nuevo').addEventListener('click', () => abrir(null));
      $('#cancelar').addEventListener('click', () => dlg.close());
      $('#buscar').addEventListener('input', pintar);
      $('#categoria').addEventListener('change', pintar);
      cuerpo.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-acc]');
        if (!b) return;
        const id = Number(b.dataset.id), p = productos().find((x) => x.id === id);
        if (!p) return;
        if (b.dataset.acc === 'editar') { abrir(p); return; }
        if (confirm('¿Eliminar "' + p.nombre + '" y todos sus movimientos?')) {
          guardar(kProd(), productos().filter((x) => x.id !== id));
          guardar(kMov(), movs().filter((m) => m.productoId !== id));
          cargarCategorias(); pintar();
        }
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const nombre = $('#f-nombre').value.trim(), categoria = $('#f-categoria').value.trim();
        const pr = parseFloat($('#f-precio').value), st = parseInt($('#f-stock').value, 10), mn = parseInt($('#f-minimo').value, 10);
        if (!nombre || !categoria) { $('#f-error').textContent = 'Nombre y categoría son obligatorios.'; return; }
        if ([pr, st, mn].some((n) => isNaN(n) || n < 0)) { $('#f-error').textContent = 'Precio, stock y mínimo deben ser números de 0 en adelante.'; return; }
        const ps = productos(), id = Number($('#f-id').value);
        if (id) {
          Object.assign(ps.find((x) => x.id === id), { nombre, categoria, precio: pr, stock: st, minimo: mn });
        } else {
          ps.push({ id: ps.reduce((m, x) => Math.max(m, x.id), 0) + 1, nombre, categoria, precio: pr, stock: st, minimo: mn });
        }
        guardar(kProd(), ps);
        dlg.close(); cargarCategorias(); pintar();
      });
      cargarCategorias(); pintar();
    },

    entradas() {
      const select = $('#producto'), form = $('#fentrada');
      function pintar() {
        const sel = select.value;
        select.innerHTML = opciones(false);
        if (sel) select.value = sel;
        const hay = productos().length > 0;
        form.querySelector('button[type="submit"]').disabled = !hay;
        if (!hay) { $('#msg').className = 'mensaje aviso'; $('#msg').innerHTML = 'Primero agrega un producto en <a href="productos.html"><u>Productos</u></a>.'; }
        const ult = movs().filter((m) => m.tipo === 'Entrada').sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 5);
        const ps = productos();
        $('#ultimas').innerHTML = ult.length ? ult.map((m) => {
          const p = ps.find((x) => x.id === m.productoId);
          return '<li><span>' + esc(p ? p.nombre : '—') + '<small>' + fecha(m.fecha) + '</small></span><span class="mas">+' + m.cantidad + '</span></li>';
        }).join('') : '<li class="vacio">Aún no hay entradas.</li>';
      }
      $('#fecha').value = hoyISO();
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = $('#fecha').value, cuando = !f || f === hoyISO() ? new Date() : new Date(f + 'T12:00:00');
        const msg = $('#msg');
        if (!productos().length) return;
        try {
          mover(Number(select.value), 'Entrada', parseInt($('#cantidad').value, 10), cuando);
          msg.className = 'mensaje bien'; msg.textContent = 'Entrada registrada';
          $('#cantidad').value = 1;
          pintar();
        } catch (err) {
          msg.className = 'mensaje mal'; msg.textContent = err.message;
        }
      });
      form.addEventListener('reset', () => setTimeout(() => { $('#fecha').value = hoyISO(); $('#msg').className = ''; $('#msg').textContent = ''; pintar(); }));
      pintar();
    },

    salidas() {
      const select = $('#producto'), cant = $('#cantidad');
      const estado = (clase, texto, badge) => {
        $('#estado').className = 'estado-cab ' + clase;
        $('#estado-texto').textContent = texto;
        $('#estado-badge').className = 'badge ' + (clase === 'mal' ? 'rojo' : clase === 'bien' ? 'verde' : 'gris');
        $('#estado-badge').textContent = badge;
      };
      function pintar() {
        const sel = select.value; select.innerHTML = opciones(true); if (sel) select.value = sel;
        const hay = productos().length > 0;
        $('#fsalida').querySelector('button[type="submit"]').disabled = !hay;
        if (!hay) $('#resultado').innerHTML = '<div class="mensaje aviso">Primero agrega un producto en <a href="productos.html"><u>Productos</u></a>.</div>';
      }
      $('#fsalida').addEventListener('submit', (e) => {
        e.preventDefault();
        if (!productos().length) return;
        const res = $('#resultado');
        cant.classList.remove('error');
        try {
          const aviso = mover(Number(select.value), 'Salida', parseInt(cant.value, 10));
          estado('bien', aviso ? 'Estado: salida guardada con alerta' : 'Estado: salida guardada', 'Guardada');
          res.innerHTML = '<div class="mensaje bien" role="status">Salida registrada</div>' +
            (aviso ? '<div class="mensaje aviso">' + esc(aviso) + '</div>' : '');
          pintar();
        } catch (err) {
          estado('mal', 'Estado: stock insuficiente', 'Insuficiente');
          cant.classList.add('error');
          res.innerHTML = '<div class="mensaje mal" role="alert">' + esc(err.message) + '</div>';
        }
      });
      pintar();
    },

    historial() {
      let tipo = '', ult7 = false;
      const chips = [...document.querySelectorAll('.chip')];
      function pintar() {
        const ps = productos(), limite = Date.now() - 7 * 864e5;
        const filas = movs().filter((m) => (!tipo || m.tipo === tipo) && (!ult7 || new Date(m.fecha).getTime() >= limite))
          .sort((a, b) => b.fecha.localeCompare(a.fecha));
        $('#lista').innerHTML = filas.length ? filas.map((m) => {
          const p = ps.find((x) => x.id === m.productoId);
          return '<tr><td>' + fecha(m.fecha, true) + '</td><td>' + esc(p ? p.nombre : '—') + '</td><td><span class="badge ' +
            (m.tipo === 'Entrada' ? 'azul' : 'negro') + '">' + m.tipo + '</span></td><td>' + m.cantidad + '</td></tr>';
        }).join('') : '<tr><td colspan="4" class="vacio">' + (movs().length ? 'No hay movimientos para este filtro.' : 'Aún no hay movimientos. Aparecerán aquí cuando registres entradas o salidas.') + '</td></tr>';
      }
      chips.forEach((c) => c.addEventListener('click', () => {
        const f = c.dataset.filtro;
        if (f === '7') { ult7 = !ult7; c.classList.toggle('activo', ult7); }
        else {
          tipo = f === 'todos' ? '' : f;
          chips.filter((x) => x.dataset.filtro !== '7').forEach((x) => x.classList.toggle('activo', x === c));
        }
        pintar();
      }));
      pintar();
    }
  };

  // ---------- arranque ----------
  iniciarDatos();
  const pagina = document.body.dataset.page, usuario = leer(K.ses, null);
  const sesionValida = !!usuario && cuentas().some((x) => x.nombre === usuario);
  if (pagina === 'login') {
    if (sesionValida) { location.href = 'panel.html'; return; }
  } else {
    if (!sesionValida) { guardar(K.ses, null); location.href = 'index.html'; return; }
    const nombre = $('.usuario strong'); if (nombre) nombre.textContent = usuario;
    const salir = $('.usuario a');
    if (salir) salir.addEventListener('click', () => guardar(K.ses, null));
  }
  if (paginas[pagina]) paginas[pagina]();
})();
