// js/usuarios.js — Lógica de Gestión de Usuarios
document.addEventListener('DOMContentLoaded', () => {
    let allUsuarios = [];
    let currentFilter = 'TODOS';
    let currentUserId = null;

    // Elementos UI
    const tbody = document.getElementById('usuariosTableBody');
    const searchInput = document.getElementById('searchInput');
    const filterButtons = document.querySelectorAll('.filter-btn');
    const btnNuevoUsuario = document.getElementById('btnNuevoUsuario');
    const modal = document.getElementById('userModal');
    const btnModalClose = document.getElementById('btnModalClose');
    const btnModalCancel = document.getElementById('btnModalCancel');
    const userForm = document.getElementById('userForm');
    const modalTitle = document.getElementById('modalTitle');
    const userIdInput = document.getElementById('userId');
    const formUsername = document.getElementById('formUsername');
    const formPassword = document.getElementById('formPassword');
    const passwordHint = document.getElementById('passwordHint');
    const roleSelect   = document.getElementById('formRolSelect');
    const rolDesc      = document.getElementById('rolDesc');

    // Inicializar
    cargarUsuarios();
    inicializarEnlacesDirectos();

    const btnGenPers = document.getElementById('btnGenerarPersoneros');
    if (btnGenPers) {
        btnGenPers.addEventListener('click', generarUsuariosPersoneros);
    }
    document.getElementById('btnCrearDigitadorGeneral')?.addEventListener('click', crearDigitadorGeneral);
    const btnRepCred = document.getElementById('btnReporteCredenciales');
    if (btnRepCred) {
        btnRepCred.addEventListener('click', abrirReporteCredenciales);
    }
    document.getElementById('btnExportCredCsv')?.addEventListener('click', exportarCredencialesCsv);
    document.getElementById('btnPrintCred')?.addEventListener('click', imprimirCredenciales);
    document.getElementById('credFilterDistrito')?.addEventListener('change', onCredDistritoChange);
    document.getElementById('credFilterLocal')?.addEventListener('change', renderCredencialesFiltradas);
    const btnCloseCred = document.getElementById('btnCloseCredModal');
    if (btnCloseCred) {
        btnCloseCred.addEventListener('click', () => {
            document.getElementById('credencialesModal')?.classList.remove('show');
        });
    }

    // Eventos Filtros y Búsqueda
    searchInput.addEventListener('input', renderTable);

    filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            filterButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.dataset.filter;
            renderTable();
        });
    });

    // Eventos Modal
    btnNuevoUsuario.addEventListener('click', () => abrirModalCrear());
    btnModalClose.addEventListener('click', cerrarModal);
    btnModalCancel.addEventListener('click', cerrarModal);

    modal.addEventListener('click', (e) => {
        if (e.target === modal) cerrarModal();
    });

    // Descripción dinámica al cambiar el select
    const rolDescTexts = {
        'DIGITADOR': 'Solo puede ingresar votos en el módulo de digitación. Sin acceso a reportes ni configuración.',
        'INVITADO':  'Solo visualiza resultados electorales en gráficos. No puede ingresar ni modificar datos.',
        'ADMIN':     'Acceso total a todos los módulos: Dashboard, Reportes, Mesas, Organizaciones, Digitación y Usuarios.',
    };
    if (roleSelect) {
        roleSelect.addEventListener('change', () => {
            if (rolDesc) rolDesc.textContent = rolDescTexts[roleSelect.value] || '';
        });
    }

    // Enviar Formulario
    userForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = userIdInput.value;
        const isEditing = Boolean(id);

        const username = formUsername.value.trim();
        const password = formPassword.value.trim();
        // Read role from select
        const rol = roleSelect ? roleSelect.value : 'DIGITADOR';
        console.log('[Usuarios] Submit — rol seleccionado:', rol, '| isEditing:', isEditing);

        if (!username) {
            showToast('El nombre de usuario es requerido.', 'error');
            return;
        }

        if (!isEditing && (!password || password.length < 4)) {
            showToast('La contraseña debe tener al menos 4 caracteres.', 'error');
            return;
        }

        if (isEditing && password && password.length < 4) {
            showToast('La nueva contraseña debe tener al menos 4 caracteres.', 'error');
            return;
        }

        const id_mesa = document.getElementById('formIdMesa')?.value.trim() || '';
        const payload = {
            action: isEditing ? 'editar' : 'crear',
            id: isEditing ? id : undefined,
            username,
            password,
            rol,
            id_mesa
        };

        try {
            const res = await fetch('api/usuarios.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();

            if (data.success) {
                showToast(data.message || 'Operación exitosa.', 'success');
                cerrarModal();
                cargarUsuarios();
            } else {
                showToast(data.message || 'Error al guardar.', 'error');
            }
        } catch (err) {
            showToast('Error de conexión con el servidor.', 'error');
        }
    });

    // Funciones principales
    async function cargarUsuarios() {
        try {
            const res = await fetch('api/usuarios.php?_=' + new Date().getTime());
            const data = await res.json();

            if (!data.success) {
                showToast(data.message || 'No se pudieron cargar los usuarios.', 'error');
                return;
            }

            allUsuarios = data.usuarios || [];
            currentUserId = data.current_user_id;

            // Actualizar KPIs
            if (data.stats) {
                document.getElementById('kpiTotal').textContent = data.stats.total || 0;
                document.getElementById('kpiDigitadores').textContent = data.stats.digitadores || 0;
                document.getElementById('kpiInvitados').textContent = data.stats.invitados || 0;
                document.getElementById('kpiAdmins').textContent = data.stats.admins || 0;
            }

            renderTable();
        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: #ff453a; padding: 2rem;">Error de conexión al cargar usuarios.</td></tr>`;
        }
    }

    function renderTable() {
        const query = searchInput.value.toLowerCase().trim();

        const filtrados = allUsuarios.filter(u => {
            const matchRol = (currentFilter === 'TODOS') || (u.rol === currentFilter);
            const matchQuery = !query || u.username.toLowerCase().includes(query) || u.rol.toLowerCase().includes(query);
            return matchRol && matchQuery;
        });

        if (filtrados.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align: center; color: #86868b; padding: 2.5rem;">
                        No se encontraron usuarios coincidentes con el criterio de búsqueda.
                    </td>
                </tr>
            `;
            return;
        }

        let html = '';
        filtrados.forEach(u => {
            const isSelf = (parseInt(u.id) === parseInt(currentUserId));
            const avatarLetter = (u.username.charAt(0) || '?').toUpperCase();

            // Detalles por ROL
            let roleClass = 'digitador';
            let roleLabel = '✍️ DIGITADOR';
            let permDesc = 'Solo ingreso de votos en Digitación';

            if (u.rol === 'ADMIN') {
                roleClass = 'admin';
                roleLabel = '🛡️ ADMIN';
                permDesc = 'Acceso total a todos los módulos y usuarios';
            } else if (u.rol === 'INVITADO') {
                roleClass = 'invitado';
                roleLabel = '📊 INVITADO';
                permDesc = 'Solo visualización de estadísticas en barras';
            } else if (u.id_mesa) {
                permDesc = `Solo mesa asignada: N° ${escapeHtml(u.id_mesa)}`;
            } else {
                permDesc = 'Acceso a cualquier mesa de sufragio';
            }

            const fecha = u.created_at ? formatFecha(u.created_at) : '—';

            html += `
                <tr>
                    <td>
                        <div class="user-cell">
                            <div class="user-avatar">${avatarLetter}</div>
                            <div>
                                <div class="user-name">${escapeHtml(u.username)} ${isSelf ? '<span style="font-size:0.72rem;color:#1d4ed8;font-weight:600;">(Tú)</span>' : ''}</div>
                                <div class="user-id-tag">ID: #${u.id}</div>
                            </div>
                        </div>
                    </td>
                    <td>
                        <span class="role-pill ${roleClass}">${roleLabel}</span>
                    </td>
                    <td>
                        <div class="perm-tag">
                            <span>🔒</span> ${permDesc}
                        </div>
                    </td>
                    <td style="color: #86868b; font-size: 0.8rem;">${fecha}</td>
                    <td style="text-align: right;">
                        <div class="actions-cell" style="justify-content: flex-end;">
                            <button class="btn-action" onclick="window.editarUsuario(${u.id})" title="Editar usuario">
                                ✏️ Editar
                            </button>
                            <button class="btn-action delete" onclick="window.eliminarUsuario(${u.id}, '${escapeHtml(u.username)}')" ${isSelf ? 'disabled title="No puedes eliminarte a ti mismo"' : ''} title="Eliminar usuario">
                                🗑️ Eliminar
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        });

        tbody.innerHTML = html;
    }

    // Modal helpers
    function abrirModalCrear() {
        modalTitle.textContent = 'Nuevo Usuario';
        userIdInput.value = '';
        formUsername.value = '';
        formPassword.value = '';
        formPassword.required = true;
        passwordHint.textContent = 'Requerida al crear (mínimo 4 caracteres).';

        // Por defecto: DIGITADOR
        seleccionarRol('DIGITADOR');
        const mesaInp = document.getElementById('formIdMesa');
        if (mesaInp) mesaInp.value = '';

        modal.classList.add('show');
        formUsername.focus();
    }

    window.editarUsuario = function(id) {
        const u = allUsuarios.find(x => parseInt(x.id) === parseInt(id));
        if (!u) return;

        modalTitle.textContent = 'Editar Usuario: ' + u.username;
        userIdInput.value = u.id;
        formUsername.value = u.username;
        formPassword.value = '';
        formPassword.required = false;
        passwordHint.textContent = 'Dejar en blanco para conservar la contraseña actual.';

        seleccionarRol(u.rol);

        modal.classList.add('show');
    };

    window.eliminarUsuario = async function(id, username) {
        if (!confirm(`¿Está seguro de eliminar al usuario "${username}"?\nEsta acción no se puede deshacer.`)) {
            return;
        }

        try {
            const res = await fetch('api/usuarios.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'eliminar', id })
            });
            const data = await res.json();

            if (data.success) {
                showToast(data.message || 'Usuario eliminado correctamente.', 'success');
                cargarUsuarios();
            } else {
                showToast(data.message || 'No se pudo eliminar el usuario.', 'error');
            }
        } catch (err) {
            showToast('Error de comunicación con el servidor.', 'error');
        }
    };

    function seleccionarRol(rol) {
        if (roleSelect) {
            roleSelect.value = rol || 'DIGITADOR';
            if (rolDesc) rolDesc.textContent = {
                'DIGITADOR': 'Solo puede ingresar votos en el módulo de digitación. Sin acceso a reportes ni configuración.',
                'INVITADO':  'Solo visualiza resultados electorales en gráficos. No puede ingresar ni modificar datos.',
                'ADMIN':     'Acceso total a todos los módulos: Dashboard, Reportes, Mesas, Organizaciones, Digitación y Usuarios.',
            }[roleSelect.value] || '';
        }
    }

    function cerrarModal() {
        modal.classList.remove('show');
    }

    function formatFecha(str) {
        if (!str) return '—';
        try {
            const d = new Date(str.replace(' ', 'T'));
            return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        } catch (e) {
            return str;
        }
    }

    function showToast(msg, type = 'success') {
        const toast = document.getElementById('toast');
        const toastMsg = document.getElementById('toastMsg');
        const toastIcon = document.getElementById('toastIcon');

        toastMsg.textContent = msg;
        toastIcon.textContent = (type === 'success') ? '✅' : '⚠️';
        toast.className = `toast ${type} show`;

        setTimeout(() => {
            toast.classList.remove('show');
        }, 3500);
    }

    function inicializarEnlacesDirectos() {
        const base = window.location.href.substring(0, window.location.href.lastIndexOf('/') + 1);
        const lPers = document.getElementById('linkPersoneros');
        const lSV   = document.getElementById('linkSegundaVuelta');
        const lDash = document.getElementById('linkDashboardVivo');
        if (lPers) lPers.value = base + 'personeros.html';
        if (lSV)   lSV.value   = base + 'segunda_vuelta.html';
        if (lDash) lDash.value = base + 'dashboard.html?vivo=1';
    }

    window.copiarEnlace = function(inputId) {
        const inp = document.getElementById(inputId);
        if (!inp) return;
        inp.select();
        navigator.clipboard?.writeText(inp.value);
        showToast('Enlace copiado al portapapeles', 'success');
    };

    async function generarUsuariosPersoneros() {
        const btn = document.getElementById('btnGenerarPersoneros');
        if (btn) { btn.disabled = true; btn.textContent = 'Generando...'; }
        try {
            const res = await fetch('api/usuarios.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'generar_personeros' })
            });
            const data = await res.json();
            if (data.success) {
                showToast(data.message, 'success');
                cargarUsuarios();
                lastCredenciales = (data.credenciales || []).map(c => ({
                    id_mesa: c.id_mesa,
                    distrito: '',
                    local_votacion: '',
                    personero_nombre: c.nombres_apellidos,
                    username: c.username,
                    password_texto: c.password
                }));
                renderCredencialesModal('✅ Usuarios de Personeros Generados', data.message + ' Cada personero tiene acceso únicamente a su mesa asignada.', lastCredenciales);
            } else {
                showToast(data.message || 'No se pudieron generar usuarios', 'error');
            }
        } catch (e) {
            showToast('Error de red al generar usuarios', 'error');
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = '<span>⚡</span> Generar Usuarios de Personeros'; }
        }
    }

    let lastCredenciales = [];

    async function abrirReporteCredenciales() {
        try {
            const res = await fetch('api/usuarios.php?action=reporte_credenciales&_=' + Date.now());
            const json = await res.json();
            if (!json.success) {
                showToast(json.message || 'No se pudo cargar el reporte', 'error');
                return;
            }
            lastCredenciales = json.data || [];
            renderCredencialesModal(
                '📋 Reporte de Usuarios y Contraseñas',
                `Total de cuentas: ${lastCredenciales.length}. Los personeros tienen acceso exclusivo a su mesa asignada.`,
                lastCredenciales
            );
        } catch (e) {
            showToast('Error de red al cargar el reporte', 'error');
        }
    }

    function renderCredencialesModal(title, resumen, rows) {
        const titleEl = document.getElementById('credModalTitle');
        if (titleEl) titleEl.textContent = title;
        poblarFiltrosCredenciales(rows);
        renderCredencialesFiltradas(resumen);
        document.getElementById('credencialesModal')?.classList.add('show');
    }

    function poblarFiltrosCredenciales(rows) {
        const selDist = document.getElementById('credFilterDistrito');
        const selLoc  = document.getElementById('credFilterLocal');
        if (!selDist || !selLoc) return;

        const distritos = [...new Set(rows.map(r => r.distrito).filter(Boolean))].sort();
        selDist.innerHTML = '<option value="TODOS">Todos los distritos</option>' +
            distritos.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');

        actualizarOpcionesLocalesCred();
    }

    function onCredDistritoChange() {
        actualizarOpcionesLocalesCred();
        renderCredencialesFiltradas();
    }

    function actualizarOpcionesLocalesCred() {
        const selDist = document.getElementById('credFilterDistrito');
        const selLoc  = document.getElementById('credFilterLocal');
        if (!selDist || !selLoc) return;
        const dist = selDist.value;
        const locales = [...new Set(
            lastCredenciales
                .filter(r => dist === 'TODOS' || r.distrito === dist)
                .map(r => r.local_votacion)
                .filter(Boolean)
        )].sort();
        selLoc.innerHTML = '<option value="TODOS">Todos los locales de votación</option>' +
            locales.map(l => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`).join('');
    }

    function obtenerCredencialesFiltradas() {
        const dist = document.getElementById('credFilterDistrito')?.value || 'TODOS';
        const loc  = document.getElementById('credFilterLocal')?.value || 'TODOS';
        return lastCredenciales.filter(r => {
            if (dist !== 'TODOS' && r.distrito !== dist) return false;
            if (loc !== 'TODOS' && r.local_votacion !== loc) return false;
            return true;
        });
    }

    function renderCredencialesFiltradas(customResumen) {
        const rows = obtenerCredencialesFiltradas();
        const dist = document.getElementById('credFilterDistrito')?.value || 'TODOS';
        const loc  = document.getElementById('credFilterLocal')?.value || 'TODOS';

        const resCred = document.getElementById('credResumen');
        if (resCred) {
            if (typeof customResumen === 'string' && dist === 'TODOS' && loc === 'TODOS') {
                resCred.textContent = customResumen;
            } else {
                const filtroTxt = [
                    dist !== 'TODOS' ? `Distrito: ${dist}` : null,
                    loc !== 'TODOS' ? `Local: ${loc}` : null
                ].filter(Boolean).join(' · ') || 'Todos los distritos y locales';
                resCred.textContent = `Mostrando ${rows.length} cuenta(s) · ${filtroTxt}`;
            }
        }

        const tbodyCred = document.getElementById('credTableBody');
        if (tbodyCred) {
            if (rows.length === 0) {
                tbodyCred.innerHTML = '<tr><td colspan="5" style="padding:1.5rem;text-align:center;color:#64748b;">No hay usuarios para el filtro seleccionado.</td></tr>';
                return;
            }
            tbodyCred.innerHTML = rows.map(c => {
                const ubicacion = [c.distrito, c.local_votacion].filter(Boolean).join(' · ') || '—';
                const nombre = c.personero_nombre || c.nombres_apellidos || (c.rol || 'Sistema');
                const pass = c.password_texto || c.password || '—';
                return `
                    <tr style="color:#0f172a;background:#ffffff;">
                        <td style="padding:0.6rem;border-bottom:1px solid #e2e8f0;color:#0f172a;"><strong>${escapeHtml(c.id_mesa || 'Todas')}</strong></td>
                        <td style="padding:0.6rem;border-bottom:1px solid #e2e8f0;color:#475569;font-size:0.78rem;">${escapeHtml(ubicacion)}</td>
                        <td style="padding:0.6rem;border-bottom:1px solid #e2e8f0;color:#1e293b;font-weight:600;">${escapeHtml(nombre)}</td>
                        <td style="padding:0.6rem;border-bottom:1px solid #e2e8f0;font-family:monospace;color:#1d4ed8;font-weight:700;">${escapeHtml(c.username)}</td>
                        <td style="padding:0.6rem;border-bottom:1px solid #e2e8f0;font-family:monospace;color:#15803d;font-weight:700;">${escapeHtml(pass)}</td>
                    </tr>
                `;
            }).join('');
        }
    }

    function exportarCredencialesCsv() {
        const rows = obtenerCredencialesFiltradas();
        if (!rows || rows.length === 0) return;
        const headers = ['Mesa', 'Distrito', 'Local de Votacion', 'Personero', 'Usuario', 'Contrasena'];
        const lines = [headers.join(';')];
        rows.forEach(c => {
            const cols = [
                c.id_mesa || 'Todas',
                c.distrito || '',
                c.local_votacion || '',
                c.personero_nombre || c.nombres_apellidos || '',
                c.username || '',
                c.password_texto || c.password || ''
            ].map(v => `"${String(v).replace(/"/g, '""')}"`);
            lines.push(cols.join(';'));
        });
        const dist = document.getElementById('credFilterDistrito')?.value || 'TODOS';
        const loc  = document.getElementById('credFilterLocal')?.value || 'TODOS';
        const sufijo = [dist !== 'TODOS' ? dist : null, loc !== 'TODOS' ? loc : null]
            .filter(Boolean).join('_').replace(/[^a-zA-Z0-9_-]/g, '_');
        const filename = sufijo
            ? `reporte_usuarios_${sufijo}.csv`
            : `reporte_usuarios_personeros_${new Date().toISOString().slice(0, 10)}.csv`;

        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    function imprimirCredenciales() {
        const area = document.getElementById('credPrintArea');
        if (!area) return;
        const win = window.open('', '_blank', 'width=960,height=700');
        win.document.write(`
            <html><head><title>Reporte de Usuarios y Contraseñas</title>
            <style>body{font-family:Arial,sans-serif;padding:24px;color:#0f172a;} table{width:100%;border-collapse:collapse;font-size:12px;} th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;} th{background:#f1f5f9;}</style>
            </head><body>
            <h2>Reporte de Usuarios y Contraseñas — Sistema Electoral</h2>
            ${area.innerHTML}
            </body></html>
        `);
        win.document.close();
        win.focus();
        win.print();
    }

    async function crearDigitadorGeneral() {
        try {
            const res = await fetch('api/usuarios.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'crear_digitador_general' })
            });
            const data = await res.json();
            if (data.success) {
                showToast(data.message, 'success');
                cargarUsuarios();
                alert(`✅ Digitador General creado/actualizado\n\nUsuario: ${data.username}\nContraseña: ${data.password}\nPermiso: Puede digitar en cualquier mesa de sufragio.`);
            } else {
                showToast(data.message || 'No se pudo crear', 'error');
            }
        } catch (e) {
            showToast('Error de red', 'error');
        }
    }

    function escapeHtml(str) {
        if (!str) return '';
        return str.toString()
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }
});
