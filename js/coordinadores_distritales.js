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
                ? `<div style="margin-bottom:4px;"><span style="display:inline-block;padding:0.15rem 0.5rem;border-radius:99px;background:rgba(22,163,74,0.12);color:#15803d;font-weight:800;font-size:0.72rem;">✅ ${cumplidasCount}/5 cumplidas</span></div>`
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

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
})();
