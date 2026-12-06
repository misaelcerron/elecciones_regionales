/* ═══════════════════════════════════════════════════════════════
   js/segunda_vuelta.js — Módulo de Segunda Vuelta Regional
   Solo Presidencia Regional:
   - Partido Frente de la Esperanza 2021
   - Podemos Perú
   ODPE PASCO · Sistema Electoral 2026
═══════════════════════════════════════════════════════════════ */

'use strict';

const inputMesa         = document.getElementById('id_mesa');
const inputElect        = document.getElementById('electores_habiles');
const btnSubmit         = document.getElementById('btnSubmit');
const mesaChip          = document.getElementById('mesaChip');
const escrutinioSection = document.getElementById('escrutinioSection');
const validacionSection = document.getElementById('validacionSection');

let orgsSegundaVuelta = [];
let mesaValida = false;
let actaBloqueada = false;
let totalVotaronManual = false;
let toastTimer = null;
let mesaTimeout = null;

document.addEventListener('DOMContentLoaded', async () => {
    await cargarOrganizacionesSegundaVuelta();
    if (window.EvidenciaActas) {
        window.EvidenciaActas.renderPanel('svEvidenciaContainer');
    }
    bindMesaLookup();
    bindInputListeners();
    bindStepButtons();
    bindAdminResetButtons();
    document.getElementById('segundaVueltaForm').addEventListener('submit', handleSubmit);

    if (window.CURRENT_USER && window.CURRENT_USER.id_mesa) {
        aplicarMesaAsignada(window.CURRENT_USER.id_mesa);
    } else {
        try {
            const authRes = await fetch('api/check_auth.php?_=' + Date.now());
            const authJson = await authRes.json();
            if (authJson && authJson.id_mesa) {
                window.CURRENT_USER = authJson;
                aplicarMesaAsignada(authJson.id_mesa);
            }
        } catch (e) {}
    }
});

document.addEventListener('authReady', (e) => {
    const u = e.detail;
    if (u && u.id_mesa) {
        aplicarMesaAsignada(u.id_mesa);
    }
});

let mesaAsignadaAplicada = false;
function aplicarMesaAsignada(idMesa) {
    if (!inputMesa || !idMesa || mesaAsignadaAplicada) return;
    mesaAsignadaAplicada = true;
    inputMesa.value = idMesa;
    inputMesa.readOnly = true;
    inputMesa.style.background = '#f0fdf4';
    inputMesa.style.fontWeight = '800';
    inputMesa.title = 'Mesa asignada a tu usuario de personero';
    setMesaFeedback('loading', `⏳ Cargando tu mesa asignada (N° ${idMesa})...`);
    validarMesa(idMesa);
}

async function cargarOrganizacionesSegundaVuelta() {
    try {
        const res = await fetch('api/segunda_vuelta.php?action=organizaciones');
        const json = await res.json();
        if (json.success && Array.isArray(json.data) && json.data.length > 0) {
            orgsSegundaVuelta = json.data;
        } else {
            usarOrganizacionesPorDefecto();
        }
    } catch (e) {
        console.warn('Error cargando organizaciones de segunda vuelta:', e);
        usarOrganizacionesPorDefecto();
    }
    renderPartidosSegundaVuelta();
}

function usarOrganizacionesPorDefecto() {
    orgsSegundaVuelta = [
        { id_partido: 2, nombre: 'Podemos Perú', siglas: 'PP', simbolo_url: 'img/podemos_peru_logo.jpg' },
        { id_partido: 1, nombre: 'Partido Frente de la Esperanza 2021', siglas: 'FE', simbolo_url: null }
    ];
}

function renderPartidosSegundaVuelta() {
    const cont = document.getElementById('svPartidosContainer');
    if (!cont) return;

    cont.innerHTML = orgsSegundaVuelta.map((org, idx) => {
        const logoHtml = org.simbolo_url
            ? `<img src="${esc(org.simbolo_url)}" alt="${esc(org.nombre)}" onerror="this.parentElement.innerHTML='<span style=\\'font-size:1.65rem;\\'>🏛</span>'">`
            : `<span style="font-size:1.65rem;">🏛</span>`;

        const siglasHtml = org.siglas
            ? `<span class="sv-party-siglas">${esc(org.siglas)}</span>`
            : '';

        const inputId = `sv_voto_${org.id_partido}`;

        return `
        <div class="sv-party-card">
            <div class="sv-party-head">
                <div class="sv-party-logo">${logoHtml}</div>
                <div style="min-width:0;flex:1;">
                    <div style="font-size:0.68rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;margin-bottom:0.15rem;">Opción ${idx + 1} · Presidencia Regional</div>
                    <div class="sv-party-name">${esc(org.nombre)}</div>
                    ${siglasHtml}
                </div>
            </div>
            <div class="vote-counter">
                <button type="button" class="btn-step minus" data-step-target="${inputId}">−</button>
                <input type="number" class="vote-value party-input" id="${inputId}" data-partido="${org.id_partido}" value="0" min="0" inputmode="numeric">
                <button type="button" class="btn-step plus" data-step-target="${inputId}">+</button>
            </div>
        </div>`;
    }).join('');

    bindPartyInputs();
}

function bindPartyInputs() {
    document.querySelectorAll('.party-input').forEach(inp => {
        inp.addEventListener('input', () => {
            sanitizeInput(inp);
            validateMath();
        });
        inp.addEventListener('focus', function () { this.select(); });
    });
}

function bindStepButtons() {
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-step');
        if (!btn || btn.disabled) return;
        const targetId = btn.dataset.stepTarget;
        const inp = document.getElementById(targetId);
        if (!inp || inp.disabled) return;
        let val = parseInt(inp.value, 10) || 0;
        if (btn.classList.contains('plus')) val += 1;
        if (btn.classList.contains('minus')) val = Math.max(0, val - 1);
        inp.value = val;
        inp.dispatchEvent(new Event('input'));
    });
}

function bindInputListeners() {
    document.querySelectorAll('.other-input').forEach(inp => {
        inp.addEventListener('input', () => {
            sanitizeInput(inp);
            validateMath();
        });
        inp.addEventListener('focus', function () { this.select(); });
    });

    const totVotInp = document.getElementById('sv_total_votaron');
    if (totVotInp) {
        totVotInp.addEventListener('input', () => {
            totalVotaronManual = true;
            sanitizeInput(totVotInp);
            validateMath();
        });
        totVotInp.addEventListener('focus', function () { this.select(); });
    }

    if (inputElect) {
        inputElect.addEventListener('input', () => {
            sanitizeInput(inputElect);
            validateMath();
        });
        inputElect.addEventListener('focus', function () { this.select(); });
    }

    const btnAuto = document.getElementById('btnSvAutoVotaron');
    if (btnAuto) {
        btnAuto.addEventListener('click', () => {
            const sum = calcularSumaTotal();
            fijarVotantes(sum);
        });
    }
}

function sanitizeInput(inp) {
    const v = parseInt(inp.value, 10);
    if (isNaN(v) || v < 0) inp.value = 0;
}

function bindMesaLookup() {
    inputMesa.addEventListener('input', () => {
        clearTimeout(mesaTimeout);
        const val = inputMesa.value.trim();
        mesaValida = false;
        actaBloqueada = false;
        resetMesaState();
        inputElect.value = '';
        inputMesa.classList.remove('mesa-ok', 'mesa-err');
        mesaChip.classList.remove('visible');
        escrutinioSection.style.display = 'none';
        validacionSection.style.display = 'none';
        updateSteps(1);

        if (val.length >= 4) {
            setMesaFeedback('loading', '⏳ Verificando mesa...');
            mesaTimeout = setTimeout(() => validarMesa(val), 600);
        }
    });
}

async function validarMesa(nro) {
    try {
        const res = await fetch(`api/segunda_vuelta.php?action=validar_mesa&id_mesa=${encodeURIComponent(nro)}`);
        const json = await res.json();

        if (json.success && json.data) {
            const m = json.data;
            mesaValida = true;
            inputElect.value = m.electores_habiles > 0 ? m.electores_habiles : '';
            inputMesa.classList.remove('mesa-err');
            inputMesa.classList.add('mesa-ok');

            const distParts = [m.distrito, m.provincia, m.departamento].filter(Boolean);
            const distLabel = distParts.length > 0 ? distParts[0] : '';
            const localLabel = m.local_votacion ? ` · ${m.local_votacion}` : '';
            const distritoTag = distLabel ? ` · 📍 ${distLabel}${localLabel}` : '';

            setMesaFeedback('ok', `✓ Mesa ${m.id_mesa} — ${Number(m.electores_habiles).toLocaleString()} electores${distritoTag}`);
            escrutinioSection.style.display = 'block';
            validacionSection.style.display = 'block';
            updateSteps(2);

            // Personero UI
            const pBox = document.getElementById('personeroBox');
            if (m.personero_nombre) {
                document.getElementById('personeroTipoLabel').textContent = m.personero_tipo || 'Titular';
                document.getElementById('personeroNombreLabel').textContent = m.personero_nombre;
                document.getElementById('personeroDniLabel').textContent = m.personero_dni;
                document.getElementById('personeroCelLabel').textContent = m.personero_celular || 'No registrado';
                pBox.style.display = 'block';
            } else {
                pBox.style.display = 'none';
            }

            // Verificar si ya existe acta de Segunda Vuelta
            actaBloqueada = !!m.segunda_vuelta_registrada;
            const alertLock = document.getElementById('alertLockContainer');
            const esAdmin = ((window.CURRENT_USER?.rol || '').toUpperCase() === 'ADMIN');

            if (actaBloqueada && m.acta_data) {
                const d = m.acta_data;
                document.getElementById('sv_total_votaron').value = d.total_votaron;
                document.getElementById('sv_votos_blancos').value = d.votos_blancos;
                document.getElementById('sv_votos_nulos').value = d.votos_nulos;
                document.getElementById('sv_votos_impugnados').value = d.votos_impugnados;

                if (d.resultados) {
                    for (const [id_partido, votos] of Object.entries(d.resultados)) {
                        const inp = document.getElementById(`sv_voto_${id_partido}`);
                        if (inp) inp.value = votos;
                    }
                }
                if (window.EvidenciaActas) {
                    window.EvidenciaActas.setExistentes(d.foto_hoja_conteo || null, d.foto_acta || null);
                    window.EvidenciaActas.setActaRegistrada(true, m.id_mesa, 5, esAdmin);
                }
                alertLock.style.display = 'flex';
            } else {
                if (window.EvidenciaActas) {
                    window.EvidenciaActas.reset();
                    window.EvidenciaActas.setActaRegistrada(false, m.id_mesa, 5, esAdmin);
                }
                alertLock.style.display = 'none';
            }

            setInputsDisabled(actaBloqueada);
            validateMath();
        } else {
            mesaValida = false;
            inputMesa.classList.remove('mesa-ok');
            inputMesa.classList.add('mesa-err');
            document.getElementById('personeroBox').style.display = 'none';
            setMesaFeedback('err', `⚠️ ${json.message || 'Mesa no existe'}`);
        }
    } catch (e) {
        mesaValida = false;
        inputMesa.classList.remove('mesa-ok');
        inputMesa.classList.add('mesa-err');
        document.getElementById('personeroBox').style.display = 'none';
        setMesaFeedback('err', '⚠️ Error de conexión');
    }
}

function setInputsDisabled(disabled) {
    document.querySelectorAll('#escrutinioSection input, #escrutinioSection .btn-step').forEach(el => {
        el.disabled = disabled;
    });
    const btnAuto = document.getElementById('btnSvAutoVotaron');
    if (btnAuto) btnAuto.disabled = disabled;
}

window.desbloquearSegundaVuelta = function () {
    if ((window.CURRENT_USER?.rol || '').toUpperCase() !== 'ADMIN') {
        mostrarToast('⛔ Solo el Administrador puede editar actas registradas', 'error');
        return;
    }
    actaBloqueada = false;
    setInputsDisabled(false);
    document.getElementById('alertLockContainer').style.display = 'none';
    validateMath();
    mostrarToast('✏️ Modo edición habilitado para Administrador', 'warning');
};

window.verificarSegundaVuelta = async function () {
    if ((window.CURRENT_USER?.rol || '').toUpperCase() !== 'ADMIN') {
        mostrarToast('⛔ Solo el Administrador puede verificar actas', 'error');
        return;
    }
    const idMesa = inputMesa.value.trim();
    if (!idMesa) return;
    try {
        const res = await fetch('api/segunda_vuelta.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'verificar', id_mesa: idMesa })
        });
        const data = await res.json();
        if (data.success) {
            mostrarToast('✅ Acta verificada y contabilizada', 'success');
            setValBox('ok', '✅', `Contabilizada y Verificada por Administrador <button type="button" onclick="window.desbloquearSegundaVuelta()" style="cursor:pointer;font-size:0.78rem;padding:3px 10px;margin-left:8px;border:1px solid rgba(217,119,6,0.5);border-radius:99px;background:rgba(217,119,6,0.12);color:#b45309;font-weight:700;">✏️ Editar datos</button>`);
        } else {
            mostrarToast('❌ ' + (data.message || 'No se pudo verificar'), 'error');
        }
    } catch (e) {
        mostrarToast('❌ Error de red al verificar', 'error');
    }
};

window.fijarVotantes = function (n) {
    const inp = document.getElementById('sv_total_votaron');
    if (inp) {
        totalVotaronManual = false;
        inp.value = n;
        validateMath();
        mostrarToast(`✓ "Votaron" fijado en ${n}`, 'success');
    }
};

function calcularSumaTotal() {
    let sumPartidos = 0;
    document.querySelectorAll('.party-input').forEach(inp => {
        sumPartidos += parseInt(inp.value, 10) || 0;
    });
    const blancos = parseInt(document.getElementById('sv_votos_blancos').value, 10) || 0;
    const nulos = parseInt(document.getElementById('sv_votos_nulos').value, 10) || 0;
    const impugnados = parseInt(document.getElementById('sv_votos_impugnados').value, 10) || 0;
    return sumPartidos + blancos + nulos + impugnados;
}

function validateMath() {
    if (!mesaValida) return;

    const electoresHab = parseInt(inputElect.value, 10) || 0;
    const totInp = document.getElementById('sv_total_votaron');
    const sumaTotalVotos = calcularSumaTotal();

    if (!actaBloqueada && !totalVotaronManual && totInp) {
        totInp.value = sumaTotalVotos > 0 ? sumaTotalVotos : '';
    }

    const totalVotaron = parseInt(totInp?.value, 10) || 0;

    document.getElementById('svSumVotos').textContent = sumaTotalVotos;
    document.getElementById('svValSumVotos').textContent = sumaTotalVotos;
    document.getElementById('svValTxtVotantes').textContent = totalVotaron;

    if (actaBloqueada) {
        const esAdmin = ((window.CURRENT_USER?.rol || '').toUpperCase() === 'ADMIN');
        if (esAdmin) {
            setValBox('ok', '🔒', `Registrada
                <button type="button" onclick="window.verificarSegundaVuelta()" style="cursor:pointer;font-size:0.78rem;padding:3px 10px;margin-left:10px;border:1px solid rgba(22,163,74,0.5);border-radius:99px;background:rgba(22,163,74,0.12);color:#15803d;font-weight:700;">✅ Verificar y Contabilizar</button>
                <button type="button" onclick="window.desbloquearSegundaVuelta()" style="cursor:pointer;font-size:0.78rem;padding:3px 10px;margin-left:6px;border:1px solid rgba(217,119,6,0.5);border-radius:99px;background:rgba(217,119,6,0.12);color:#b45309;font-weight:700;">✏️ Editar datos</button>`);
        } else {
            setValBox('ok', '🔒', `Registrada — Solo el Administrador puede verificar o editar.`);
        }
        btnSubmit.innerHTML = 'Acta Ya Registrada 🔒';
        btnSubmit.disabled = true;
        updateSteps(3);
        return;
    }

    const btnAuto = document.getElementById('btnSvAutoVotaron');
    if (btnAuto) {
        if (sumaTotalVotos > 0 && totalVotaron !== sumaTotalVotos) {
            btnAuto.style.display = 'inline-block';
            document.getElementById('btnSvAutoVotaronNum').textContent = sumaTotalVotos;
        } else {
            btnAuto.style.display = 'none';
        }
    }

    let isValid = false;
    if (totalVotaron === 0 && sumaTotalVotos === 0) {
        setValBox('neutral', '⏳', 'Sin datos');
    } else if (totalVotaron === 0 && sumaTotalVotos > 0) {
        setValBox('err', '⚠️', `Votos=${sumaTotalVotos}, Votaron=0 <button type="button" onclick="window.fijarVotantes(${sumaTotalVotos})" style="cursor:pointer;font-size:0.75rem;padding:2px 8px;border:1px solid #cbd5e1;border-radius:6px;margin-left:6px;background:#fff;">Usar ${sumaTotalVotos}</button>`);
    } else if (electoresHab > 0 && totalVotaron > electoresHab) {
        setValBox('err', '⚠️', `Votaron (${totalVotaron}) > Padrón (${electoresHab})`);
    } else if (sumaTotalVotos !== totalVotaron) {
        setValBox('err', '✗', `Descuadre: Suma=${sumaTotalVotos}, Votaron=${totalVotaron}`);
    } else {
        setValBox('ok', '✓', 'Cuadre OK — Lista para guardar');
        isValid = true;
        updateSteps(3);
    }

    btnSubmit.innerHTML = 'Guardar Acta Segunda Vuelta';
    btnSubmit.disabled = !isValid;
}

function setValBox(state, icon, htmlText) {
    const box = document.getElementById('svValBox');
    box.className = 'validation-box ' + (state === 'neutral' ? '' : state);
    document.getElementById('svValIcon').textContent = icon;
    document.getElementById('svValText').innerHTML = htmlText;
}

function updateSteps(activeStep) {
    for (let i = 1; i <= 3; i++) {
        const el = document.getElementById(`step${i}`);
        if (!el) continue;
        el.classList.toggle('active', i <= activeStep);
    }
}

function setMesaFeedback(tipo, texto) {
    const fb = document.getElementById('mesaFeedback');
    fb.className = `mesa-feedback ${tipo}`;
    fb.textContent = texto;
}

function resetMesaState() {
    const fb = document.getElementById('mesaFeedback');
    fb.className = 'mesa-feedback';
    fb.textContent = '';
    const pBox = document.getElementById('personeroBox');
    if (pBox) pBox.style.display = 'none';
    const alertLock = document.getElementById('alertLockContainer');
    if (alertLock) alertLock.style.display = 'none';

    document.querySelectorAll('.party-input, .other-input').forEach(inp => {
        inp.value = 0;
    });
    const totInp = document.getElementById('sv_total_votaron');
    if (totInp) totInp.value = '';
    totalVotaronManual = false;
    if (window.EvidenciaActas) window.EvidenciaActas.reset();
    setInputsDisabled(false);
}

async function handleSubmit(e) {
    e.preventDefault();
    if (!mesaValida || actaBloqueada) return;

    btnSubmit.disabled = true;
    const origHtml = btnSubmit.innerHTML;
    btnSubmit.innerHTML = 'Guardando Acta...';

    const resultados = [];
    document.querySelectorAll('.party-input').forEach(inp => {
        resultados.push({
            id_partido: parseInt(inp.dataset.partido, 10),
            votos: parseInt(inp.value, 10) || 0
        });
    });

    const payload = {
        action: 'guardar',
        id_mesa: inputMesa.value.trim(),
        electores_habiles: parseInt(inputElect.value, 10) || 0,
        total_votaron: parseInt(document.getElementById('sv_total_votaron').value, 10) || 0,
        votos_blancos: parseInt(document.getElementById('sv_votos_blancos').value, 10) || 0,
        votos_nulos: parseInt(document.getElementById('sv_votos_nulos').value, 10) || 0,
        votos_impugnados: parseInt(document.getElementById('sv_votos_impugnados').value, 10) || 0,
        resultados
    };

    try {
        const res = await fetch('api/segunda_vuelta.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (data.success) {
            if (window.EvidenciaActas) {
                const evRes = await window.EvidenciaActas.subir(payload.id_mesa, 5);
                if (!evRes.success) {
                    mostrarToast('⚠️ Acta guardada, pero hubo error con la foto: ' + (evRes.message || ''), 'warning');
                }
            }
            mostrarToast('✓ Acta de Segunda Vuelta guardada correctamente', 'success');
            document.getElementById('segundaVueltaForm').reset();
            inputMesa.value = '';
            inputMesa.classList.remove('mesa-ok', 'mesa-err');
            mesaValida = false;
            actaBloqueada = false;
            resetMesaState();
            escrutinioSection.style.display = 'none';
            validacionSection.style.display = 'none';
            updateSteps(1);
        } else {
            mostrarToast('❌ ' + (data.message || 'Error al guardar'), 'error');
        }
    } catch (err) {
        mostrarToast('❌ Error de red al guardar', 'error');
    } finally {
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = origHtml;
    }
}

function mostrarToast(msg, tipo = 'success') {
    const toast = document.getElementById('toast');
    document.getElementById('toastMsg').textContent = msg;
    toast.className = `toast ${tipo} show`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3500);
}

function esc(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function bindAdminResetButtons() {
    const btnSV = document.getElementById('btnReiniciarSegundaVuelta');
    const btnTodo = document.getElementById('btnLimpiarTodo');
    if (btnSV) {
        btnSV.addEventListener('click', () => ejecutarLimpieza('segunda_vuelta', btnSV, '🔄 Reiniciar Segunda Vuelta'));
    }
    if (btnTodo) {
        btnTodo.addEventListener('click', () => ejecutarLimpieza('todo', btnTodo, '🗑️ Limpiar Todo el Proceso'));
    }
}

async function ejecutarLimpieza(modo, btn, origLabel) {
    if ((window.CURRENT_USER?.rol || '').toUpperCase() !== 'ADMIN') {
        alert('⛔ Acceso denegado. Solo el Administrador puede realizar esta acción.');
        return;
    }

    const titulo = modo === 'segunda_vuelta'
        ? 'Esta acción eliminará todas las actas, votos y fotos de SEGUNDA VUELTA.'
        : 'Esta acción eliminará de forma irreversible TODAS las actas, votos y fotos de TODO el proceso electoral.';

    const confirmacion = prompt(`⚠️ ZONA DE PELIGRO\n\n${titulo}\n\nPara confirmar, escribe la palabra CONFIRMAR en mayúsculas:`);
    if (confirmacion !== 'CONFIRMAR') {
        if (confirmacion !== null) alert('Operación cancelada. Palabra incorrecta.');
        return;
    }

    if (!confirm('¿Estás absolutamente seguro de continuar?')) return;

    btn.disabled = true;
    btn.textContent = 'Limpiando...';

    try {
        const res = await fetch('api/limpiar_proceso.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ modo })
        });
        const json = await res.json();
        if (json.success) {
            alert('✅ ' + json.message);
            window.location.reload();
        } else {
            alert('❌ Error: ' + (json.message || 'No se pudo limpiar.'));
        }
    } catch (e) {
        alert('❌ Error de red: ' + e.message);
    } finally {
        btn.disabled = false;
        btn.textContent = origLabel;
    }
}
