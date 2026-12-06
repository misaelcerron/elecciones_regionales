/* js/verificacion.js — Consola de Verificación de Actas y Fotos (Solo ADMIN) */
'use strict';

let actasList = [];
let currentActaId = null;

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('filterTipo').addEventListener('change', cargarActas);
    document.getElementById('filterEstado').addEventListener('change', cargarActas);
    document.getElementById('filterMesa').addEventListener('input', renderTabla);
    document.getElementById('btnRefresh').addEventListener('click', cargarActas);
    document.getElementById('btnCloseModal').addEventListener('click', cerrarModal);
    document.getElementById('btnAprobarActa').addEventListener('click', aprobarActa);
    document.getElementById('btnGuardarCorreccion').addEventListener('click', guardarCorreccion);

    ['edBlancos', 'edNulos', 'edImpugnados'].forEach(id => {
        document.getElementById(id).addEventListener('input', recalcularSuma);
    });

    cargarActas();
});

async function cargarActas() {
    const tipo = document.getElementById('filterTipo').value;
    const estado = document.getElementById('filterEstado').value;
    const tbody = document.getElementById('verifTableBody');
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:2rem;color:#64748b;">Cargando...</td></tr>';

    try {
        const res = await fetch(`api/verificacion.php?action=list&id_tipo_eleccion=${encodeURIComponent(tipo)}&estado=${encodeURIComponent(estado)}`);
        const json = await res.json();
        if (json.success) {
            actasList = json.data || [];
            renderTabla();
        } else {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:2rem;color:#dc2626;">${esc(json.message)}</td></tr>`;
        }
    } catch (e) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:2rem;color:#dc2626;">Error de conexión</td></tr>';
    }
}

function renderTabla() {
    const q = document.getElementById('filterMesa').value.trim().toLowerCase();
    const tbody = document.getElementById('verifTableBody');
    const filtered = actasList.filter(a => !q || String(a.id_mesa).toLowerCase().includes(q));

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:2rem;color:#64748b;">No hay actas para mostrar.</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(a => {
        const st = (a.estado || '').toUpperCase();
        let badge = `<span class="badge badge-info">${esc(st)}</span>`;
        if (st === 'CONTABILIZADA') badge = `<span class="badge badge-ok">✅ CONTABILIZADA</span>`;
        else if (st === 'OBSERVADA') badge = `<span class="badge badge-err">⚠️ OBSERVADA</span>`;
        else if (st === 'DIGITADA') badge = `<span class="badge badge-warn">⏳ POR VERIFICAR</span>`;

        const hasHoja = !!a.foto_hoja_conteo;
        const hasActa = !!a.foto_acta;
        const evText = (hasHoja || hasActa)
            ? `${hasHoja ? '📄 Hoja ' : ''}${hasActa ? '🗳️ Acta' : ''}`
            : '<span style="color:#94a3b8;">Sin fotos</span>';

        return `
            <tr>
                <td><strong>${esc(a.id_mesa)}</strong></td>
                <td>${esc(a.tipo_nombre)}</td>
                <td>${esc(a.distrito || '—')}</td>
                <td><strong>${a.total_ciudadanos_votaron ?? 0}</strong></td>
                <td>${evText}</td>
                <td>${badge}</td>
                <td><button type="button" class="btn-action" onclick="abrirComparacion('${esc(a.id_acta)}')">🔍 Verificar / Editar</button></td>
            </tr>
        `;
    }).join('');
}

window.abrirComparacion = async function (idActa) {
    currentActaId = idActa;
    try {
        const res = await fetch(`api/verificacion.php?action=detail&id_acta=${encodeURIComponent(idActa)}`);
        const json = await res.json();
        if (!json.success) {
            alert(json.message || 'No se pudo cargar el acta');
            return;
        }
        const d = json.data;
        document.getElementById('modalTitle').textContent = `Mesa N° ${d.id_mesa} (${d.id_acta})`;
        document.getElementById('modalSub').textContent = `${d.distrito || ''} ${d.local_votacion ? '· ' + d.local_votacion : ''} · Padrón: ${d.electores_habiles || 0}`;

        const pCont = document.getElementById('modalPartidosList');
        pCont.innerHTML = (d.resultados || []).map(r => {
            let logoUrl = r.simbolo_url;
            if (!logoUrl && (r.nombre || '').toUpperCase().includes('PODEMOS')) {
                logoUrl = 'img/podemos_peru_logo.jpg';
            }
            const logoHtml = logoUrl
                ? `<img src="${esc(logoUrl)}" alt="${esc(r.nombre)}" style="width:38px;height:38px;object-fit:contain;border-radius:8px;background:#fff;border:1px solid #e2e8f0;padding:2px;flex-shrink:0;" onerror="this.outerHTML='<span style=\\'font-size:1.4rem;\\'>🏛</span>'">`
                : `<span style="width:38px;height:38px;display:inline-flex;align-items:center;justify-content:center;font-size:1.35rem;background:#fff;border:1px solid #e2e8f0;border-radius:8px;flex-shrink:0;">🏛</span>`;
            const siglasHtml = r.siglas
                ? `<span style="font-size:0.68rem;font-weight:800;color:#2563eb;background:rgba(37,99,235,0.1);padding:0.1rem 0.4rem;border-radius:5px;margin-left:0.35rem;">${esc(r.siglas)}</span>`
                : '';

            return `
            <div class="vote-row">
                <div style="display:flex;align-items:center;gap:0.65rem;min-width:0;flex:1;">
                    ${logoHtml}
                    <div style="min-width:0;">
                        <span style="font-weight:800;font-size:0.88rem;color:#0f172a;">${esc(r.nombre)}</span>${siglasHtml}
                    </div>
                </div>
                <input type="number" class="vote-inp ed-partido" data-partido="${r.id_partido}" value="${r.cantidad_votos}" min="0">
            </div>`;
        }).join('');

        pCont.querySelectorAll('.ed-partido').forEach(inp => inp.addEventListener('input', recalcularSuma));

        document.getElementById('edBlancos').value = d.votos_blancos ?? 0;
        document.getElementById('edNulos').value = d.votos_nulos ?? 0;
        document.getElementById('edImpugnados').value = d.votos_impugnados ?? 0;
        document.getElementById('edTotalVotaron').value = d.total_ciudadanos_votaron ?? 0;
        document.getElementById('edObs').value = '';
        recalcularSuma();

        renderFoto('modalFotoHoja', d.foto_hoja_conteo);
        renderFoto('modalFotoActa', d.foto_acta);

        document.getElementById('compareModal').classList.add('open');
    } catch (e) {
        alert('Error de red al cargar detalle');
    }
};

function renderFoto(containerId, url) {
    const el = document.getElementById(containerId);
    if (url) {
        el.innerHTML = `<a href="${esc(url)}" target="_blank" title="Abrir en nueva pestaña"><img src="${esc(url)}" alt="Evidencia"></a>`;
    } else {
        el.innerHTML = `<div style="padding:1.5rem;text-align:center;color:#94a3b8;font-size:0.82rem;">No se adjuntó fotografía</div>`;
    }
}

function recalcularSuma() {
    let sum = 0;
    document.querySelectorAll('.ed-partido').forEach(inp => sum += parseInt(inp.value, 10) || 0);
    sum += parseInt(document.getElementById('edBlancos').value, 10) || 0;
    sum += parseInt(document.getElementById('edNulos').value, 10) || 0;
    sum += parseInt(document.getElementById('edImpugnados').value, 10) || 0;
    document.getElementById('edSumaCalc').textContent = sum;
}

function cerrarModal() {
    document.getElementById('compareModal').classList.remove('open');
    currentActaId = null;
}

async function aprobarActa() {
    if (!currentActaId) return;
    const obs = document.getElementById('edObs').value.trim();
    const res = await fetch('api/verificacion.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'aprobar', id_acta: currentActaId, observacion: obs })
    });
    const json = await res.json();
    if (json.success) {
        cerrarModal();
        cargarActas();
    } else {
        alert(json.message || 'Error al aprobar');
    }
}

async function guardarCorreccion() {
    if (!currentActaId) return;
    const resultados = [];
    document.querySelectorAll('.ed-partido').forEach(inp => {
        resultados.push({
            id_partido: parseInt(inp.dataset.partido, 10),
            votos: parseInt(inp.value, 10) || 0
        });
    });

    const payload = {
        action: 'corregir',
        id_acta: currentActaId,
        total_votaron: parseInt(document.getElementById('edTotalVotaron').value, 10) || 0,
        votos_blancos: parseInt(document.getElementById('edBlancos').value, 10) || 0,
        votos_nulos: parseInt(document.getElementById('edNulos').value, 10) || 0,
        votos_impugnados: parseInt(document.getElementById('edImpugnados').value, 10) || 0,
        observacion: document.getElementById('edObs').value.trim(),
        resultados
    };

    const res = await fetch('api/verificacion.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (json.success) {
        cerrarModal();
        cargarActas();
    } else {
        alert(json.message || 'Error al guardar corrección');
    }
}

function esc(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
