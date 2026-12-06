/* js/verificacion.js — Consola de Verificación de Actas y Fotos (Solo ADMIN) */
'use strict';

let actasList = [];
let currentActaId = null;

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('filterTipo').addEventListener('change', cargarActas);
    document.getElementById('filterEstado').addEventListener('change', cargarActas);
    document.getElementById('filterDistrito')?.addEventListener('change', onDistritoChange);
    document.getElementById('filterLocal')?.addEventListener('change', renderTabla);
    document.getElementById('filterMesa').addEventListener('input', renderTabla);
    document.getElementById('btnDescargarZip')?.addEventListener('click', descargarBloqueZip);
    document.getElementById('btnImprimirBloque')?.addEventListener('click', imprimirBloquePdf);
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
            poblarFiltrosUbicacion();
            renderTabla();
        } else {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:2rem;color:#dc2626;">${esc(json.message)}</td></tr>`;
        }
    } catch (e) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:2rem;color:#dc2626;">Error de conexión</td></tr>';
    }
}

function poblarFiltrosUbicacion() {
    const selDist = document.getElementById('filterDistrito');
    const selLoc  = document.getElementById('filterLocal');
    if (!selDist || !selLoc) return;

    const prevDist = selDist.value;
    const distritos = [...new Set(actasList.map(a => a.distrito).filter(Boolean))].sort();
    selDist.innerHTML = '<option value="TODOS">Todos los distritos</option>' +
        distritos.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    if (distritos.includes(prevDist)) selDist.value = prevDist;

    actualizarLocalesPorDistrito();
}

function onDistritoChange() {
    actualizarLocalesPorDistrito();
    renderTabla();
}

function actualizarLocalesPorDistrito() {
    const selDist = document.getElementById('filterDistrito');
    const selLoc  = document.getElementById('filterLocal');
    if (!selDist || !selLoc) return;
    const dist = selDist.value;
    const prevLoc = selLoc.value;
    const locales = [...new Set(
        actasList
            .filter(a => dist === 'TODOS' || a.distrito === dist)
            .map(a => a.local_votacion)
            .filter(Boolean)
    )].sort();
    selLoc.innerHTML = '<option value="TODOS">Todos los locales</option>' +
        locales.map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
    if (locales.includes(prevLoc)) selLoc.value = prevLoc;
}

function obtenerActasFiltradas() {
    const q = document.getElementById('filterMesa').value.trim().toLowerCase();
    const dist = document.getElementById('filterDistrito')?.value || 'TODOS';
    const loc  = document.getElementById('filterLocal')?.value || 'TODOS';
    return actasList.filter(a => {
        if (q && !String(a.id_mesa).toLowerCase().includes(q)) return false;
        if (dist !== 'TODOS' && a.distrito !== dist) return false;
        if (loc !== 'TODOS' && a.local_votacion !== loc) return false;
        return true;
    });
}

function renderTabla() {
    const tbody = document.getElementById('verifTableBody');
    const filtered = obtenerActasFiltradas();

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

function descargarBloqueZip() {
    const tipo = document.getElementById('filterTipo').value;
    const dist = document.getElementById('filterDistrito')?.value || 'TODOS';
    const loc  = document.getElementById('filterLocal')?.value || 'TODOS';
    const doc  = document.getElementById('downloadDocType')?.value || 'ambos';

    const url = `api/descargar_evidencias.php?id_tipo_eleccion=${encodeURIComponent(tipo)}&distrito=${encodeURIComponent(dist)}&local_votacion=${encodeURIComponent(loc)}&doc=${encodeURIComponent(doc)}`;
    window.location.href = url;
}

function imprimirBloquePdf() {
    const rows = obtenerActasFiltradas().filter(a => a.foto_hoja_conteo || a.foto_acta);
    if (rows.length === 0) {
        alert('No hay hojas de conteo ni actas con fotografía para los filtros seleccionados.');
        return;
    }

    const dist = document.getElementById('filterDistrito')?.value || 'TODOS';
    const loc  = document.getElementById('filterLocal')?.value || 'TODOS';
    const doc  = document.getElementById('downloadDocType')?.value || 'ambos';
    const fechaStr = new Date().toLocaleString('es-PE');

    const cardsHtml = rows.map(a => {
        const showHoja = (doc === 'ambos' || doc === 'hoja_conteo') && a.foto_hoja_conteo;
        const showActa = (doc === 'ambos' || doc === 'acta') && a.foto_acta;
        if (!showHoja && !showActa) return '';

        return `
            <div class="mesa-block">
                <div class="mesa-head">
                    <strong>Mesa N° ${esc(a.id_mesa)}</strong> · ${esc(a.distrito || 'Sin Distrito')} ${a.local_votacion ? '· ' + esc(a.local_votacion) : ''} · Votaron: ${a.total_ciudadanos_votaron ?? 0}
                </div>
                <div class="imgs-grid">
                    ${showHoja ? `<div class="img-col"><div class="img-lbl">HOJA DE CONTEO</div><img src="${esc(a.foto_hoja_conteo)}"></div>` : ''}
                    ${showActa ? `<div class="img-col"><div class="img-lbl">ACTA ELECTORAL</div><img src="${esc(a.foto_acta)}"></div>` : ''}
                </div>
            </div>
        `;
    }).join('');

    const win = window.open('', '_blank', 'width=1024,height=760');
    win.document.write(`
        <!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Bloque de Hojas de Conteo y Actas</title>
        <style>
            body{font-family:Arial,sans-serif;color:#0f172a;padding:18px;margin:0;}
            .top{border-bottom:2px solid #1d4ed8;padding-bottom:10px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-end;}
            .mesa-block{border:1px solid #cbd5e1;border-radius:10px;padding:10px;margin-bottom:16px;page-break-inside:avoid;}
            .mesa-head{background:#f1f5f9;padding:6px 10px;border-radius:6px;font-size:12px;margin-bottom:8px;}
            .imgs-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px;}
            .img-col{text-align:center;}
            .img-lbl{font-size:11px;font-weight:700;color:#334155;margin-bottom:4px;}
            .img-col img{max-width:100%;max-height:360px;object-fit:contain;border:1px solid #e2e8f0;border-radius:6px;}
        </style></head><body>
        <div class="top">
            <div>
                <h2 style="margin:0;font-size:16px;">Archivo en Bloque: Hojas de Conteo y Actas Electorales</h2>
                <div style="font-size:12px;color:#475569;">Distrito: <strong>${esc(dist)}</strong> · Local: <strong>${esc(loc)}</strong></div>
            </div>
            <div style="font-size:11px;color:#475569;">Emitido: ${esc(fechaStr)}</div>
        </div>
        ${cardsHtml}
        </body></html>
    `);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
}

function esc(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
