/* js/coordinadores_distritales.js — Gestión de Coordinadores Distritales y sus Funciones */
'use strict';

(function () {
    const FUNCIONES_POR_DEFECTO = [
        'Supervisar la instalación y cobertura de personeros en todas las mesas del distrito.',
        'Coordinar directamente con los Coordinadores de Local de Votación de su distrito.',
        'Verificar el envío oportuno de actas, hojas de conteo y fotografías de respaldo.',
        'Reportar incidencias electorales y coordinar impugnaciones o actas observadas.'
    ].join('\n');

    let listaCoordDist = [];
    let distritosList = [];

    document.addEventListener('DOMContentLoaded', () => {
        const btnOpen   = document.getElementById('btnOpenCoordDistritales');
        const modal     = document.getElementById('modalCoordDistritales');
        const btnClose  = document.getElementById('btnCloseCoordDistritales');
        const btnNew    = document.getElementById('btnNewCoordDistrital');
        const formModal = document.getElementById('modalCoordDistritalForm');
        const btnCancel = document.getElementById('btnCancelCoordDistrital');
        const form      = document.getElementById('formCoordDistrital');
        const searchInp = document.getElementById('searchCoordDistrital');
        const btnExpCsv = document.getElementById('btnExportCoordDistExcel');

        if (!btnOpen || !modal) return;

        btnOpen.addEventListener('click', () => {
            modal.classList.add('open');
            modal.style.display = 'flex';
            cargarDistritos();
            cargarCoordinadoresDistritales();
        });

        btnClose?.addEventListener('click', () => {
            modal.classList.remove('open');
            modal.style.display = 'none';
        });
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.classList.remove('open');
                modal.style.display = 'none';
            }
        });

        btnNew?.addEventListener('click', () => abrirFormCoordDist());
        btnCancel?.addEventListener('click', () => {
            formModal.classList.remove('open');
            formModal.style.display = 'none';
        });
        formModal?.addEventListener('click', (e) => {
            if (e.target === formModal) {
                formModal.classList.remove('open');
                formModal.style.display = 'none';
            }
        });

        searchInp?.addEventListener('input', renderTabla);
        btnExpCsv?.addEventListener('click', exportarExcel);
        document.getElementById('btnPrintCoordDist')?.addEventListener('click', imprimirReporte);
        form?.addEventListener('submit', guardarCoordDistrital);
    });

    async function cargarDistritos() {
        try {
            const res = await fetch('api/coordinadores_distritales.php?action=distritos');
            const json = await res.json();
            if (json.success) {
                distritosList = json.data || [];
                const sel = document.getElementById('cdDistrito');
                if (sel) {
                    sel.innerHTML = '<option value="" style="color:#0f172a;background:#ffffff;">Seleccione un distrito...</option>' +
                        distritosList.map(d => `<option value="${esc(d)}" style="color:#0f172a;background:#ffffff;">${esc(d)}</option>`).join('');
                }
            }
        } catch (e) {}
    }

    async function cargarCoordinadoresDistritales() {
        const tbody = document.getElementById('tableCoordDistritales');
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:2rem;color:#64748b;">Cargando...</td></tr>';
        try {
            const res = await fetch('api/coordinadores_distritales.php?_=' + Date.now());
            const json = await res.json();
            if (json.success) {
                listaCoordDist = json.data || [];
                renderTabla();
            } else {
                if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:2rem;color:#dc2626;">${esc(json.error)}</td></tr>`;
            }
        } catch (e) {
            if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:2rem;color:#dc2626;">Error de conexión</td></tr>';
        }
    }

    function renderTabla() {
        const tbody = document.getElementById('tableCoordDistritales');
        if (!tbody) return;
        const q = (document.getElementById('searchCoordDistrital')?.value || '').trim().toLowerCase();
        const filtrados = listaCoordDist.filter(c =>
            !q ||
            (c.nombres_apellidos || '').toLowerCase().includes(q) ||
            (c.dni || '').toLowerCase().includes(q) ||
            (c.distrito || '').toLowerCase().includes(q)
        );

        if (filtrados.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:2rem;color:#64748b;">No hay coordinadores distritales registrados.</td></tr>';
            return;
        }

        tbody.innerHTML = filtrados.map((c, idx) => {
            const funcs = (c.funciones || '').split('\n').filter(Boolean);
            const cumplidasCount = funcs.filter(f => f.startsWith('✓ ')).length;
            const badgeCumpl = funcs.length > 0
                ? `<div style="margin-bottom:4px;"><span style="display:inline-block;padding:0.15rem 0.5rem;border-radius:99px;background:rgba(22,163,74,0.12);color:#15803d;font-weight:800;font-size:0.72rem;">✅ ${cumplidasCount}/6 cumplidas</span></div>`
                : `<span style="color:#94a3b8;font-size:0.76rem;">Sin registrar</span>`;
            const funcsHtml = funcs.map(f => `<div style="margin-bottom:2px;">${esc(f)}</div>`).join('');
            return `
                <tr style="color:#0f172a;background:#ffffff;">
                    <td style="color:#475569;">${idx + 1}</td>
                    <td><span style="display:inline-block;padding:0.2rem 0.6rem;border-radius:8px;background:rgba(14,165,233,0.12);color:#0369a1;font-weight:800;font-size:0.78rem;">📍 ${esc(c.distrito)}</span></td>
                    <td style="color:#0f172a;"><strong>${esc(c.nombres_apellidos)}</strong></td>
                    <td style="color:#334155;">${esc(c.dni)}</td>
                    <td style="color:#334155;">${esc(c.celular || '—')}</td>
                    <td style="font-size:0.76rem;color:#334155;max-width:340px;">${badgeCumpl}${funcsHtml}</td>
                    <td style="font-size:0.78rem;color:#475569;">${c.total_locales || 0} locales · ${c.total_mesas || 0} mesas</td>
                    <td>
                        <div style="display:flex;gap:0.35rem;">
                            <button type="button" class="btn-icon" onclick="window.editarCoordDist(${c.id_coord_distrital})" title="Editar">✏️</button>
                            <button type="button" class="btn-icon" onclick="window.eliminarCoordDist(${c.id_coord_distrital})" title="Eliminar">🗑️</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    function abrirFormCoordDist(coord = null) {
        const formModal = document.getElementById('modalCoordDistritalForm');
        document.getElementById('titleCoordDistForm').textContent = coord ? 'Editar Coordinador Distrital' : 'Nuevo Coordinador Distrital';
        document.getElementById('cdId').value = coord ? coord.id_coord_distrital : '';
        document.getElementById('cdNombres').value = coord ? coord.nombres_apellidos : '';
        document.getElementById('cdDni').value = coord ? coord.dni : '';
        document.getElementById('cdCelular').value = coord ? (coord.celular || '') : '';
        document.getElementById('cdDistrito').value = coord ? coord.distrito : '';

        const savedLines = coord && coord.funciones ? coord.funciones.split('\n').map(s => s.trim()).filter(Boolean) : [];
        const chks = document.querySelectorAll('.cd-func-chk');
        const chkValues = Array.from(chks).map(ch => ch.value);
        chks.forEach(ch => {
            ch.checked = savedLines.some(line => line.replace(/^✓\s*/, '') === ch.value);
        });
        const extras = savedLines.filter(line => !chkValues.includes(line.replace(/^✓\s*/, '')));
        document.getElementById('cdFunciones').value = extras.join('\n');

        formModal.classList.add('open');
        formModal.style.display = 'flex';
    }

    window.editarCoordDist = function (id) {
        const c = listaCoordDist.find(x => parseInt(x.id_coord_distrital, 10) === parseInt(id, 10));
        if (c) abrirFormCoordDist(c);
    };

    window.eliminarCoordDist = async function (id) {
        if (!confirm('¿Eliminar este Coordinador Distrital?')) return;
        try {
            const res = await fetch(`api/coordinadores_distritales.php?id=${id}`, { method: 'DELETE' });
            const json = await res.json();
            if (json.success) {
                cargarCoordinadoresDistritales();
            } else {
                alert(json.error || 'No se pudo eliminar');
            }
        } catch (e) {
            alert('Error de red al eliminar');
        }
    };

    async function guardarCoordDistrital(e) {
        e.preventDefault();
        const id = document.getElementById('cdId').value;
        const checkedFuncs = Array.from(document.querySelectorAll('.cd-func-chk:checked'))
            .map(ch => '✓ ' + ch.value);
        const extraObs = document.getElementById('cdFunciones').value.trim();
        if (extraObs) checkedFuncs.push(extraObs);

        const payload = {
            id_coord_distrital: id ? parseInt(id, 10) : 0,
            nombres_apellidos: document.getElementById('cdNombres').value.trim(),
            dni: document.getElementById('cdDni').value.trim(),
            celular: document.getElementById('cdCelular').value.trim(),
            distrito: document.getElementById('cdDistrito').value,
            funciones: checkedFuncs.join('\n')
        };

        try {
            const res = await fetch('api/coordinadores_distritales.php', {
                method: id ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const json = await res.json();
            if (json.success) {
                const fm = document.getElementById('modalCoordDistritalForm');
                fm.classList.remove('open');
                fm.style.display = 'none';
                cargarCoordinadoresDistritales();
            } else {
                alert(json.error || 'Error al guardar');
            }
        } catch (err) {
            alert('Error de conexión al guardar');
        }
    }

    function exportarExcel() {
        if (!listaCoordDist.length) return;
        const headers = ['Distrito', 'Apellidos y Nombres', 'DNI', 'Celular', 'Locales', 'Mesas', 'Funciones'];
        const lines = [headers.join(';')];
        listaCoordDist.forEach(c => {
            const cols = [
                c.distrito || '',
                c.nombres_apellidos || '',
                c.dni || '',
                c.celular || '',
                c.total_locales || 0,
                c.total_mesas || 0,
                (c.funciones || FUNCIONES_POR_DEFECTO).replace(/\r?\n/g, ' | ')
            ].map(v => `"${String(v).replace(/"/g, '""')}"`);
            lines.push(cols.join(';'));
        });
        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `coordinadores_distritales_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    function imprimirReporte() {
        const q = (document.getElementById('searchCoordDistrital')?.value || '').trim().toLowerCase();
        const rows = listaCoordDist.filter(c =>
            !q ||
            (c.nombres_apellidos || '').toLowerCase().includes(q) ||
            (c.dni || '').toLowerCase().includes(q) ||
            (c.distrito || '').toLowerCase().includes(q)
        );

        const fechaStr = new Date().toLocaleString('es-PE');
        const usuario = window.CURRENT_USER?.username || 'Administrador';
        const filtroTxt = q ? `Filtro aplicado: "${q}"` : 'Todos los distritos';
        const logoUrl = new URL('img/podemos_peru_logo.jpg', window.location.href).href;

        const filasHtml = rows.length === 0
            ? '<tr><td colspan="7" style="text-align:center;padding:16px;color:#64748b;">No hay coordinadores distritales para mostrar.</td></tr>'
            : rows.map((c, i) => {
                const funcs = (c.funciones || '').split('\n').filter(Boolean);
                const cumplidas = funcs.filter(f => f.startsWith('✓ ')).length;
                const funcsHtml = funcs.length > 0
                    ? funcs.map(f => `<div>${esc(f)}</div>`).join('')
                    : '<span style="color:#64748b;">Sin funciones registradas</span>';
                return `
                    <tr>
                        <td style="text-align:center;">${i + 1}</td>
                        <td><strong>${esc(c.distrito)}</strong></td>
                        <td><strong>${esc(c.nombres_apellidos)}</strong></td>
                        <td>${esc(c.dni)}</td>
                        <td>${esc(c.celular || '—')}</td>
                        <td>
                            <div style="font-weight:700;color:#15803d;margin-bottom:3px;">${cumplidas}/6 cumplidas</div>
                            ${funcsHtml}
                        </td>
                        <td>${c.total_locales || 0} locales<br>${c.total_mesas || 0} mesas</td>
                    </tr>
                `;
            }).join('');

        const win = window.open('', '_blank', 'width=1024,height=760');
        win.document.write(`
            <!DOCTYPE html>
            <html lang="es">
            <head>
                <meta charset="UTF-8">
                <title>Reporte de Coordinadores Distritales</title>
                <style>
                    @page { size: A4 landscape; margin: 14mm; }
                    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 16px; }
                    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #1d4ed8; padding-bottom: 12px; margin-bottom: 14px; }
                    .header-left { display: flex; align-items: center; gap: 14px; }
                    .header-left img { width: 58px; height: 58px; object-fit: contain; border-radius: 10px; border: 1px solid #cbd5e1; }
                    .title { font-size: 17px; font-weight: 800; color: #0f172a; margin: 0 0 3px 0; text-transform: uppercase; }
                    .subtitle { font-size: 12px; color: #334155; margin: 0; font-weight: 600; }
                    .meta { text-align: right; font-size: 11px; color: #475569; line-height: 1.5; }
                    .summary { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; font-size: 11px; margin-bottom: 12px; display: flex; justify-content: space-between; }
                    table { width: 100%; border-collapse: collapse; font-size: 11px; }
                    th { background: #1e3a8a; color: #ffffff; padding: 7px 8px; text-align: left; font-size: 10px; text-transform: uppercase; }
                    td { border: 1px solid #cbd5e1; padding: 7px 8px; vertical-align: top; }
                    tr:nth-child(even) td { background: #f8fafc; }
                    .footer-sign { margin-top: 28px; display: flex; justify-content: space-around; text-align: center; font-size: 11px; color: #334155; }
                    .sign-line { width: 220px; border-top: 1px solid #475569; padding-top: 5px; margin-top: 32px; }
                </style>
            </head>
            <body>
                <div class="header">
                    <div class="header-left">
                        <img src="${logoUrl}" alt="Logo">
                        <div>
                            <h1 class="title">Reporte Oficial de Coordinadores Distritales</h1>
                            <p class="subtitle">Elecciones Regionales 2026 · Segunda Vuelta Presidencia Regional · ODPE Pasco</p>
                        </div>
                    </div>
                    <div class="meta">
                        <div><strong>Fecha de emisión:</strong> ${esc(fechaStr)}</div>
                        <div><strong>Generado por:</strong> ${esc(usuario)}</div>
                        <div><strong>Alcance:</strong> ${esc(filtroTxt)}</div>
                    </div>
                </div>

                <div class="summary">
                    <span><strong>Total de Coordinadores Distritales:</strong> ${rows.length}</span>
                    <span><strong>Organización Política:</strong> Podemos Perú</span>
                </div>

                <table>
                    <thead>
                        <tr>
                            <th style="width:32px;text-align:center;">#</th>
                            <th style="width:110px;">Distrito</th>
                            <th style="width:180px;">Coordinador Distrital</th>
                            <th style="width:75px;">DNI</th>
                            <th style="width:85px;">Celular</th>
                            <th>Funciones Cumplidas</th>
                            <th style="width:95px;">Cobertura</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filasHtml}
                    </tbody>
                </table>

                <div class="footer-sign">
                    <div class="sign-line">Responsable de Organización / Informática</div>
                    <div class="sign-line">Coordinador General · ODPE Pasco</div>
                </div>
            </body>
            </html>
        `);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 300);
    }

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
})();
