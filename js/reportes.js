// js/reportes.js — Reportes de Escrutinio y Actas (Estilo Pantallazo 1 Apple Dark)
document.addEventListener('DOMContentLoaded', () => {
    let currentTipo = 'mesas';
    let rawData = [];
    let currentKpis = null;
    let currentResumenSv = null;
    let lastFilteredRows = [];

    // Elementos UI
    const tabStepMesas = document.getElementById('tabStepMesas');
    const tabStepDistritos = document.getElementById('tabStepDistritos');
    const sectionLabelTag = document.getElementById('sectionLabelTag');
    const sectionIcon = document.getElementById('sectionIcon');
    const sectionTitleText = document.getElementById('sectionTitleText');
    const reportSearchInput = document.getElementById('reportSearchInput');
    const tipoEleccionSelect = document.getElementById('tipoEleccionSelect');
    const distritoFilterSelect = document.getElementById('distritoFilterSelect');
    const localFilterSelect = document.getElementById('localFilterSelect');
    const statusFilterSelect = document.getElementById('statusFilterSelect');
    const btnReloadReport = document.getElementById('btnReloadReport');
    const thead = document.getElementById('reportTableHead');
    const tbody = document.getElementById('reportTableBody');
    const reportCountFooter = document.getElementById('reportCountFooter');

    // KPIs
    const kpiTotalMesas = document.getElementById('kpiTotalMesas');
    const kpiTotalElectoresSub = document.getElementById('kpiTotalElectoresSub');
    const kpiContabilizadas = document.getElementById('kpiContabilizadas');
    const kpiObservadas = document.getElementById('kpiObservadas');
    const kpiAvancePct = document.getElementById('kpiAvancePct');
    const kpiVotantesSub = document.getElementById('kpiVotantesSub');

    // Eventos
    tabStepMesas.addEventListener('click', () => switchTab('mesas'));
    tabStepDistritos.addEventListener('click', () => switchTab('distritos'));
    reportSearchInput.addEventListener('input', renderCurrentTable);
    tipoEleccionSelect.addEventListener('change', () => loadReport(currentTipo));
    distritoFilterSelect.addEventListener('change', () => {
        actualizarLocalesDropdown();
        renderCurrentTable();
    });
    localFilterSelect?.addEventListener('change', renderCurrentTable);
    statusFilterSelect.addEventListener('change', renderCurrentTable);
    btnReloadReport.addEventListener('click', () => loadReport(currentTipo));
    document.getElementById('btnExportReportExcel')?.addEventListener('click', exportarReporteExcel);
    document.getElementById('btnPrintReportPdf')?.addEventListener('click', imprimirReportePdf);

    // Mostrar filtro de distrito y local al inicio (por defecto en mesas)
    if (distritoFilterSelect) distritoFilterSelect.style.display = 'inline-block';
    if (localFilterSelect) localFilterSelect.style.display = 'inline-block';

    // Iniciar
    loadReport('mesas');

    function switchTab(tipo) {
        currentTipo = tipo;
        tabStepMesas.classList.toggle('active', tipo === 'mesas');
        tabStepDistritos.classList.toggle('active', tipo === 'distritos');

        if (tipo === 'mesas') {
            sectionLabelTag.textContent = 'PASO 1 · MONITOREO DE MESAS';
            sectionIcon.textContent = '📋';
            sectionTitleText.textContent = 'Padrón de Mesas y Estado de Actas';
            statusFilterSelect.style.display = 'inline-block';
            distritoFilterSelect.style.display = 'inline-block';
            if (localFilterSelect) localFilterSelect.style.display = 'inline-block';
        } else {
            sectionLabelTag.textContent = 'PASO 2 · CONSOLIDADO DISTRITAL';
            sectionIcon.textContent = '🏛️';
            sectionTitleText.textContent = 'Avance del Escrutinio por Distritos';
            statusFilterSelect.style.display = 'none'; // Distritos no tienen estado individual
            distritoFilterSelect.style.display = 'none'; // Distritos no necesitan filtro de distrito adicional
            if (localFilterSelect) localFilterSelect.style.display = 'none';
        }

        reportSearchInput.value = '';
        loadReport(tipo);
    }

    async function loadReport(tipo) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #86868b; padding: 2.5rem;">Cargando datos electorales...</td></tr>`;
        reportCountFooter.textContent = 'Consultando base de datos...';

        try {
            const idTipo = tipoEleccionSelect ? tipoEleccionSelect.value : 1;
            const res = await fetch(`api/reportes.php?tipo=${tipo}&id_tipo_eleccion=${idTipo}&_=${new Date().getTime()}`);
            const json = await res.json();

            if (json.error) throw new Error(json.error);

            rawData = json.data || [];
            currentKpis = json.kpis || null;
            currentResumenSv = json.resumen_sv || null;

            actualizarDistritosDropdown();
            actualizarKpis();
            renderResumenSegundaVuelta(idTipo);
            renderCurrentTable();

        } catch (error) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #ff453a; padding: 2rem;">Error al cargar datos: ${error.message}</td></tr>`;
            reportCountFooter.textContent = 'Error en la consulta.';
        }
    }

    function actualizarDistritosDropdown() {
        if (!distritoFilterSelect) return;
        
        const distritos = new Set();
        rawData.forEach(r => {
            if (r.distrito) distritos.add(r.distrito);
        });

        // Guardar selección actual
        const currentSelection = distritoFilterSelect.value;
        
        let html = '<option value="TODOS">Todos los distritos</option>';
        Array.from(distritos).sort().forEach(d => {
            html += `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`;
        });
        
        distritoFilterSelect.innerHTML = html;
        
        // Restaurar selección si existe en los nuevos datos
        if (distritos.has(currentSelection)) {
            distritoFilterSelect.value = currentSelection;
        } else {
            distritoFilterSelect.value = 'TODOS';
        }
        actualizarLocalesDropdown();
    }

    function actualizarLocalesDropdown() {
        if (!localFilterSelect) return;
        const dist = distritoFilterSelect ? distritoFilterSelect.value : 'TODOS';
        const locales = new Set();
        rawData.forEach(r => {
            if ((dist === 'TODOS' || r.distrito === dist) && r.local_votacion) {
                locales.add(r.local_votacion);
            }
        });
        const cur = localFilterSelect.value;
        let html = '<option value="TODOS">Todos los locales</option>';
        Array.from(locales).sort().forEach(l => {
            html += `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`;
        });
        localFilterSelect.innerHTML = html;
        localFilterSelect.value = locales.has(cur) ? cur : 'TODOS';
    }

    function actualizarKpis() {
        if (!currentKpis) {
            // Calcular dinámicamente si no vinieron en kpis
            let totalM = rawData.length;
            let contab = 0;
            let obs = 0;
            let elect = 0;
            let vot = 0;

            if (currentTipo === 'mesas') {
                rawData.forEach(r => {
                    const st = (r.estado || '').toUpperCase().trim();
                    if (st === 'CONTABILIZADA' || st === 'DIGITADA') contab++;
                    else if (st === 'OBSERVADA') obs++;
                    elect += parseInt(r.electores_habiles || 0);
                    vot += parseInt(r.votantes || 0);
                });
            } else {
                totalM = rawData.reduce((acc, r) => acc + parseInt(r.total_mesas || 0), 0);
                contab = rawData.reduce((acc, r) => acc + parseInt(r.mesas_escrutadas || 0), 0);
                elect = rawData.reduce((acc, r) => acc + parseInt(r.electores_habiles || 0), 0);
                vot = rawData.reduce((acc, r) => acc + parseInt(r.total_votantes || 0), 0);
            }

            const pct = totalM > 0 ? Math.round((contab / totalM) * 100) : 0;
            kpiTotalMesas.textContent = totalM.toLocaleString();
            kpiTotalElectoresSub.textContent = `Padrón: ${elect.toLocaleString()} electores`;
            kpiContabilizadas.textContent = contab.toLocaleString();
            kpiObservadas.textContent = obs.toLocaleString();
            kpiAvancePct.textContent = `${pct}%`;
            kpiVotantesSub.textContent = `Votantes computados: ${vot.toLocaleString()}`;
            return;
        }

        kpiTotalMesas.textContent = Number(currentKpis.total_mesas || 0).toLocaleString();
        kpiTotalElectoresSub.textContent = `Padrón: ${Number(currentKpis.total_electores || 0).toLocaleString()} electores`;
        kpiContabilizadas.textContent = Number(currentKpis.contabilizadas || 0).toLocaleString();
        kpiObservadas.textContent = Number(currentKpis.observadas || 0).toLocaleString();
        kpiAvancePct.textContent = `${currentKpis.pct_avance || 0}%`;
        kpiVotantesSub.textContent = `Votantes computados: ${Number(currentKpis.total_votantes || 0).toLocaleString()}`;
    }

    function renderCurrentTable() {
        const query = (reportSearchInput.value || '').toLowerCase().trim();
        const selectedStatus = statusFilterSelect.value;

        if (currentTipo === 'mesas') {
            renderMesasTable(query, selectedStatus);
        } else {
            renderDistritosTable(query);
        }
    }

    function renderResumenSegundaVuelta(idTipo) {
        const card = document.getElementById('svResumenCard');
        const grid = document.getElementById('svResumenGrid');
        if (!card || !grid) return;
        if (String(idTipo) !== '5' || !currentResumenSv) {
            card.style.display = 'none';
            return;
        }
        const pod = parseInt(currentResumenSv.votos_podemos || 0, 10);
        const fre = parseInt(currentResumenSv.votos_frente || 0, 10);
        const bla = parseInt(currentResumenSv.blancos || 0, 10);
        const nul = parseInt(currentResumenSv.nulos || 0, 10);
        const imp = parseInt(currentResumenSv.impugnados || 0, 10);
        const validos = pod + fre;
        const pctPod = validos > 0 ? ((pod / validos) * 100).toFixed(1) : '0.0';
        const pctFre = validos > 0 ? ((fre / validos) * 100).toFixed(1) : '0.0';

        grid.innerHTML = `
            <div style="background:#fff;border:1px solid #bfdbfe;border-radius:12px;padding:0.75rem 0.9rem;">
                <div style="font-size:0.7rem;font-weight:800;color:#1d4ed8;text-transform:uppercase;">Podemos Perú</div>
                <div style="font-size:1.5rem;font-weight:900;color:#0f172a;">${pod.toLocaleString()} <span style="font-size:0.85rem;color:#2563eb;">(${pctPod}%)</span></div>
            </div>
            <div style="background:#fff;border:1px solid #bbf7d0;border-radius:12px;padding:0.75rem 0.9rem;">
                <div style="font-size:0.7rem;font-weight:800;color:#15803d;text-transform:uppercase;">Frente Esperanza 2021</div>
                <div style="font-size:1.5rem;font-weight:900;color:#0f172a;">${fre.toLocaleString()} <span style="font-size:0.85rem;color:#16a34a;">(${pctFre}%)</span></div>
            </div>
            <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:0.75rem 0.9rem;">
                <div style="font-size:0.7rem;font-weight:800;color:#64748b;text-transform:uppercase;">Blancos / Nulos / Impug.</div>
                <div style="font-size:1.05rem;font-weight:800;color:#334155;margin-top:0.25rem;">${bla.toLocaleString()} / ${nul.toLocaleString()} / ${imp.toLocaleString()}</div>
            </div>
            <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:0.75rem 0.9rem;">
                <div style="font-size:0.7rem;font-weight:800;color:#64748b;text-transform:uppercase;">Votos Válidos</div>
                <div style="font-size:1.5rem;font-weight:900;color:#0f172a;">${validos.toLocaleString()}</div>
            </div>
        `;
        card.style.display = 'block';
    }

    function renderMesasTable(query, statusFilter) {
        const distritoFilter = (distritoFilterSelect && distritoFilterSelect.style.display !== 'none') ? distritoFilterSelect.value : 'TODOS';
        const localFilter = (localFilterSelect && localFilterSelect.style.display !== 'none') ? localFilterSelect.value : 'TODOS';
        const isSV = String(tipoEleccionSelect?.value) === '5';

        thead.innerHTML = isSV ? `
            <tr>
                <th>N° Mesa</th>
                <th>Distrito / Local</th>
                <th>Padrón</th>
                <th>Podemos Perú</th>
                <th>Frente Esp.</th>
                <th>Blanco</th>
                <th>Nulo</th>
                <th>Impug.</th>
                <th>Votaron</th>
                <th>Estado</th>
            </tr>
        ` : `
            <tr>
                <th>N° Mesa</th>
                <th>Distrito</th>
                <th>Electores Hábiles</th>
                <th>Ciudadanos Votaron</th>
                <th>Estado del Acta</th>
                <th style="min-width: 140px;">Participación</th>
            </tr>
        `;

        const filtrados = rawData.filter(row => {
            const matchQuery = !query || 
                (row.id_mesa && row.id_mesa.toString().toLowerCase().includes(query)) ||
                (row.distrito && row.distrito.toLowerCase().includes(query)) ||
                (row.local_votacion && row.local_votacion.toLowerCase().includes(query));

            let matchStatus = true;
            if (statusFilter !== 'TODOS') {
                const st = (row.estado || '').toUpperCase();
                if (statusFilter === 'FALTA') {
                    matchStatus = st.includes('FALTA') || st.includes('PENDIENTE');
                } else {
                    matchStatus = st.includes(statusFilter);
                }
            }

            let matchDistrito = true;
            if (distritoFilter !== 'TODOS') {
                matchDistrito = row.distrito === distritoFilter;
            }

            let matchLocal = true;
            if (localFilter !== 'TODOS') {
                matchLocal = row.local_votacion === localFilter;
            }

            return matchQuery && matchStatus && matchDistrito && matchLocal;
        });

        lastFilteredRows = filtrados;

        if (filtrados.length === 0) {
            tbody.innerHTML = `<tr><td colspan="${isSV ? 10 : 6}" style="text-align: center; color: #86868b; padding: 2.5rem;">No se encontraron mesas con los filtros seleccionados.</td></tr>`;
            reportCountFooter.textContent = `0 mesas encontradas`;
            return;
        }

        let html = '';
        filtrados.forEach(row => {
            const electores = parseInt(row.electores_habiles || 0);
            const votaron = parseInt(row.votantes || 0);
            const pct = electores > 0 ? Math.min(100, Math.round((votaron / electores) * 100)) : 0;

            const rawEstado = (row.estado || 'FALTA ENTREGAR').toUpperCase();
            let badgeClass = 'falta';
            let badgeIcon = '⏳';

            if (rawEstado.includes('CONTABILIZADA')) {
                badgeClass = 'contabilizada';
                badgeIcon = '✅';
            } else if (rawEstado.includes('OBSERVADA')) {
                badgeClass = 'observada';
                badgeIcon = '⚠️';
            } else if (rawEstado.includes('DIGITADA')) {
                badgeClass = 'digitada';
                badgeIcon = '✍️';
            }

            if (isSV) {
                const ubic = row.local_votacion ? `${escapeHtml(row.distrito)}<div style="font-size:0.72rem;color:#64748b;font-weight:500;">${escapeHtml(row.local_votacion)}</div>` : escapeHtml(row.distrito);
                html += `
                    <tr>
                        <td><span class="mesa-tag">${escapeHtml(row.id_mesa)}</span></td>
                        <td style="font-weight: 600; color: #0f172a;">${ubic}</td>
                        <td style="color: #64748b;">${electores.toLocaleString()}</td>
                        <td style="font-weight: 800; color: #1d4ed8;">${parseInt(row.votos_podemos || 0).toLocaleString()}</td>
                        <td style="font-weight: 800; color: #15803d;">${parseInt(row.votos_frente || 0).toLocaleString()}</td>
                        <td style="color: #475569;">${parseInt(row.votos_blancos || 0).toLocaleString()}</td>
                        <td style="color: #475569;">${parseInt(row.votos_nulos || 0).toLocaleString()}</td>
                        <td style="color: #475569;">${parseInt(row.votos_impugnados || 0).toLocaleString()}</td>
                        <td style="font-weight: 800; color: #0f172a;">${votaron.toLocaleString()}</td>
                        <td><span class="badge ${badgeClass}"><span>${badgeIcon}</span> ${escapeHtml(rawEstado)}</span></td>
                    </tr>
                `;
            } else {
                html += `
                    <tr>
                        <td><span class="mesa-tag">${escapeHtml(row.id_mesa)}</span></td>
                        <td style="font-weight: 600; color: #0f172a;">${escapeHtml(row.distrito)}</td>
                        <td style="color: #64748b;">${electores.toLocaleString()}</td>
                        <td style="font-weight: 700; color: #0f172a;">${votaron.toLocaleString()}</td>
                        <td><span class="badge ${badgeClass}"><span>${badgeIcon}</span> ${escapeHtml(rawEstado)}</span></td>
                        <td>
                            <div class="progress-bar-wrap">
                                <div style="display: flex; justify-content: space-between; font-size: 0.72rem; color: #86868b; font-weight: 600;">
                                    <span>${pct}%</span>
                                    <span>${votaron}/${electores}</span>
                                </div>
                                <div class="progress-bar-bg">
                                    <div class="progress-bar-fill" style="width: ${pct}%;"></div>
                                </div>
                            </div>
                        </td>
                    </tr>
                `;
            }
        });

        tbody.innerHTML = html;
        reportCountFooter.textContent = `Mostrando ${filtrados.length} de ${rawData.length} mesas registradas`;
    }

    function renderDistritosTable(query) {
        const isSV = String(tipoEleccionSelect?.value) === '5';
        thead.innerHTML = isSV ? `
            <tr>
                <th>Distrito</th>
                <th>Actas Escrutadas</th>
                <th>Podemos Perú</th>
                <th>Frente Esp. 2021</th>
                <th>Blancos</th>
                <th>Nulos</th>
                <th>Total Votantes</th>
                <th>Participación</th>
            </tr>
        ` : `
            <tr>
                <th>Distrito</th>
                <th style="min-width: 180px;">Avance del Escrutinio</th>
                <th>Total Mesas</th>
                <th>Padrón Electoral</th>
                <th>Total Votantes</th>
                <th style="min-width: 130px;">Participación</th>
            </tr>
        `;

        const filtrados = rawData.filter(row => {
            return !query || (row.distrito && row.distrito.toLowerCase().includes(query));
        });

        lastFilteredRows = filtrados;

        if (filtrados.length === 0) {
            tbody.innerHTML = `<tr><td colspan="${isSV ? 8 : 6}" style="text-align: center; color: #86868b; padding: 2.5rem;">No se encontraron distritos coincidentes con "${escapeHtml(query)}".</td></tr>`;
            reportCountFooter.textContent = `0 distritos encontrados`;
            return;
        }

        let html = '';
        filtrados.forEach(row => {
            const totalM = parseInt(row.total_mesas || 0);
            const escrutadas = parseInt(row.mesas_escrutadas || 0);
            const pctAvance = totalM > 0 ? Math.round((escrutadas / totalM) * 100) : 0;

            const electores = parseInt(row.electores_habiles || 0);
            const votantes = parseInt(row.total_votantes || 0);
            const pctPart = electores > 0 ? Math.min(100, Math.round((votantes / electores) * 100)) : 0;

            if (isSV) {
                html += `
                    <tr>
                        <td style="font-weight: 700; color: #0f172a;">📍 ${escapeHtml(row.distrito)}</td>
                        <td style="font-weight: 700; color: #1d4ed8;">${escrutadas} / ${totalM} (${pctAvance}%)</td>
                        <td style="font-weight: 800; color: #1d4ed8;">${parseInt(row.votos_podemos || 0).toLocaleString()}</td>
                        <td style="font-weight: 800; color: #15803d;">${parseInt(row.votos_frente || 0).toLocaleString()}</td>
                        <td style="color: #475569;">${parseInt(row.votos_blancos || 0).toLocaleString()}</td>
                        <td style="color: #475569;">${parseInt(row.votos_nulos || 0).toLocaleString()}</td>
                        <td style="font-weight: 800; color: #0f172a;">${votantes.toLocaleString()}</td>
                        <td style="font-weight: 700; color: #16a34a;">${pctPart}%</td>
                    </tr>
                `;
            } else {
                html += `
                    <tr>
                        <td style="font-weight: 700; color: #0f172a; font-size: 0.95rem;">
                            <span>📍</span> ${escapeHtml(row.distrito)}
                        </td>
                        <td>
                            <div class="progress-bar-wrap">
                                <div style="display: flex; justify-content: space-between; font-size: 0.76rem; color: #1d1d1f; font-weight: 700;">
                                    <span style="color: #1d4ed8;">${escrutadas} de ${totalM} actas</span>
                                    <span style="color: #32d74b;">${pctAvance}%</span>
                                </div>
                                <div class="progress-bar-bg" style="height: 8px;">
                                    <div class="progress-bar-fill" style="width: ${pctAvance}%; background: linear-gradient(90deg, #0071e3, #60a5fa);"></div>
                                </div>
                            </div>
                        </td>
                        <td style="font-weight: 700; color: #0f172a;">${totalM.toLocaleString()}</td>
                        <td style="color: #64748b;">${electores.toLocaleString()}</td>
                        <td style="font-weight: 700; color: #16a34a;">${votantes.toLocaleString()}</td>
                        <td>
                            <div class="progress-bar-wrap">
                                <div style="font-size: 0.74rem; color: #86868b; font-weight: 600; text-align: right; margin-bottom: 0.2rem;">${pctPart}%</div>
                                <div class="progress-bar-bg">
                                    <div class="progress-bar-fill" style="width: ${pctPart}%; background: #32d74b;"></div>
                                </div>
                            </div>
                        </td>
                    </tr>
                `;
            }
        });

        tbody.innerHTML = html;
        reportCountFooter.textContent = `Mostrando ${filtrados.length} distritos de la ODPE Pasco`;
    }

    function exportarReporteExcel() {
        if (!lastFilteredRows || lastFilteredRows.length === 0) {
            alert('No hay datos para exportar.');
            return;
        }
        const isSV = String(tipoEleccionSelect?.value) === '5';
        let headers, lines;
        if (currentTipo === 'mesas') {
            headers = isSV
                ? ['Mesa', 'Distrito', 'Local', 'Padron', 'Podemos Peru', 'Frente Esperanza 2021', 'Blancos', 'Nulos', 'Impugnados', 'Total Votaron', 'Estado']
                : ['Mesa', 'Distrito', 'Electores Habiles', 'Ciudadanos Votaron', 'Estado'];
            lines = [headers.join(';')];
            lastFilteredRows.forEach(r => {
                const cols = isSV
                    ? [r.id_mesa, r.distrito, r.local_votacion || '', r.electores_habiles || 0, r.votos_podemos || 0, r.votos_frente || 0, r.votos_blancos || 0, r.votos_nulos || 0, r.votos_impugnados || 0, r.votantes || 0, r.estado]
                    : [r.id_mesa, r.distrito, r.electores_habiles || 0, r.votantes || 0, r.estado];
                lines.push(cols.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';'));
            });
        } else {
            headers = isSV
                ? ['Distrito', 'Mesas Escrutadas', 'Total Mesas', 'Podemos Peru', 'Frente Esperanza 2021', 'Blancos', 'Nulos', 'Total Votantes', 'Padron']
                : ['Distrito', 'Mesas Escrutadas', 'Total Mesas', 'Padron', 'Total Votantes'];
            lines = [headers.join(';')];
            lastFilteredRows.forEach(r => {
                const cols = isSV
                    ? [r.distrito, r.mesas_escrutadas || 0, r.total_mesas || 0, r.votos_podemos || 0, r.votos_frente || 0, r.votos_blancos || 0, r.votos_nulos || 0, r.total_votantes || 0, r.electores_habiles || 0]
                    : [r.distrito, r.mesas_escrutadas || 0, r.total_mesas || 0, r.electores_habiles || 0, r.total_votantes || 0];
                lines.push(cols.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';'));
            });
        }
        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `reporte_${isSV ? 'segunda_vuelta_' : ''}${currentTipo}_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    function imprimirReportePdf() {
        const tableEl = document.getElementById('reportTable');
        if (!tableEl) return;
        const tipoTxt = tipoEleccionSelect?.options[tipoEleccionSelect.selectedIndex]?.text || 'Elección';
        const distTxt = distritoFilterSelect?.value && distritoFilterSelect.value !== 'TODOS' ? distritoFilterSelect.value : 'Todos los distritos';
        const fechaStr = new Date().toLocaleString('es-PE');
        const logoUrl = new URL('img/podemos_peru_logo.jpg', window.location.href).href;
        const svHtml = (String(tipoEleccionSelect?.value) === '5' && document.getElementById('svResumenCard')?.style.display !== 'none')
            ? `<div style="margin-bottom:14px;padding:10px;border:1px solid #bfdbfe;border-radius:8px;background:#eff6ff;">${document.getElementById('svResumenCard').innerHTML}</div>`
            : '';

        const win = window.open('', '_blank', 'width=1080,height=760');
        win.document.write(`
            <!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Reporte - ${escapeHtml(tipoTxt)}</title>
            <style>
                @page { size: A4 landscape; margin: 12mm; }
                body{font-family:Arial,sans-serif;color:#0f172a;padding:16px;margin:0;}
                .hdr{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1d4ed8;padding-bottom:10px;margin-bottom:12px;}
                .hdr-l{display:flex;align-items:center;gap:12px;}
                .hdr-l img{width:52px;height:52px;object-fit:contain;border-radius:8px;}
                table{width:100%;border-collapse:collapse;font-size:11px;}
                th{background:#1e3a8a;color:#fff;padding:6px 8px;text-align:left;font-size:10px;text-transform:uppercase;}
                td{border:1px solid #cbd5e1;padding:6px 8px;}
                tr:nth-child(even) td{background:#f8fafc;}
            </style></head><body>
            <div class="hdr">
                <div class="hdr-l">
                    <img src="${logoUrl}" alt="Logo">
                    <div>
                        <h2 style="margin:0;font-size:16px;text-transform:uppercase;">Reporte de Escrutinio — ${escapeHtml(tipoTxt)}</h2>
                        <div style="font-size:12px;color:#475569;">ODPE Pasco · Vista: ${currentTipo === 'mesas' ? 'Por Mesas' : 'Consolidado por Distritos'} · Alcance: ${escapeHtml(distTxt)}</div>
                    </div>
                </div>
                <div style="text-align:right;font-size:11px;color:#475569;">
                    <div><strong>Emitido:</strong> ${escapeHtml(fechaStr)}</div>
                    <div><strong>Mesas procesadas:</strong> ${kpiContabilizadas.textContent} / ${kpiTotalMesas.textContent} (${kpiAvancePct.textContent})</div>
                </div>
            </div>
            ${svHtml}
            <table>${tableEl.innerHTML}</table>
            </body></html>
        `);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 350);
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
