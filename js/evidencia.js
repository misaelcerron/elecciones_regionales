/* ═══════════════════════════════════════════════════════════════
   js/evidencia.js — Captura y subida de evidencia fotográfica
   (Hoja de Conteo y Acta Electoral) para Personeros y Digitadores
═══════════════════════════════════════════════════════════════ */

(function () {
    'use strict';

    const state = {
        hoja_conteo: { file: null, existingUrl: null },
        acta:        { file: null, existingUrl: null }
    };

    let activeCameraTarget = null;
    let mediaStream = null;
    let actaContext = { registrada: false, idMesa: null, tipoEleccion: 1, esAdmin: false };

    function injectStyles() {
        if (document.getElementById('evidenciaStyles')) return;
        const style = document.createElement('style');
        style.id = 'evidenciaStyles';
        style.textContent = `
            .escrutinio-layout {
                display: grid;
                grid-template-columns: minmax(0, 1fr) 400px;
                gap: 1.35rem;
                align-items: start;
            }
            @media (max-width: 960px) {
                .escrutinio-layout { grid-template-columns: 1fr; }
            }
            .evidencia-panel {
                background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
                border: 1.5px solid rgba(37, 99, 235, 0.20);
                border-radius: 18px;
                padding: 1.15rem;
                box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
                position: sticky;
                top: 84px;
            }
            .evidencia-header {
                display: flex;
                align-items: center;
                gap: 0.6rem;
                margin-bottom: 0.4rem;
            }
            .evidencia-header-icon {
                width: 34px;
                height: 34px;
                border-radius: 10px;
                background: rgba(37, 99, 235, 0.12);
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 1.05rem;
                flex-shrink: 0;
            }
            .evidencia-title {
                font-size: 0.95rem;
                font-weight: 800;
                color: #0f172a;
                line-height: 1.2;
            }
            .evidencia-sub {
                font-size: 0.76rem;
                color: #64748b;
                margin-bottom: 1rem;
                line-height: 1.4;
            }
            .evidencia-slot {
                background: #ffffff;
                border: 1px solid #e2e8f0;
                border-radius: 14px;
                padding: 0.85rem;
                margin-bottom: 0.9rem;
            }
            .evidencia-slot:last-child { margin-bottom: 0; }
            .evidencia-slot-label {
                font-size: 0.75rem;
                font-weight: 800;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                color: #334155;
                margin-bottom: 0.55rem;
                display: flex;
                align-items: center;
                justify-content: space-between;
            }
            .evidencia-status-badge {
                font-size: 0.68rem;
                font-weight: 700;
                padding: 0.15rem 0.5rem;
                border-radius: 99px;
                background: #f1f5f9;
                color: #64748b;
            }
            .evidencia-status-badge.ok {
                background: rgba(22, 163, 74, 0.12);
                color: #15803d;
            }
            .evidencia-preview {
                width: 100%;
                height: 230px;
                border-radius: 12px;
                border: 1.5px dashed #cbd5e1;
                background: #ffffff;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                overflow: hidden;
                margin-bottom: 0.7rem;
                cursor: pointer;
                position: relative;
                transition: border-color 0.2s, box-shadow 0.2s;
            }
            .evidencia-preview:hover {
                border-color: #2563eb;
                box-shadow: 0 4px 14px rgba(37, 99, 235, 0.12);
            }
            .evidencia-preview img {
                width: 100%;
                height: 100%;
                object-fit: contain;
                background: #ffffff;
            }
            .evidencia-zoom-pill {
                position: absolute;
                bottom: 8px;
                right: 8px;
                background: rgba(15, 23, 42, 0.78);
                color: #ffffff;
                font-size: 0.7rem;
                font-weight: 700;
                padding: 0.25rem 0.6rem;
                border-radius: 99px;
                pointer-events: none;
            }
            .evidencia-empty-text {
                font-size: 0.76rem;
                color: #94a3b8;
                font-weight: 600;
                text-align: center;
                padding: 0 0.5rem;
            }
            .evidencia-actions {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 0.45rem;
            }
            .ev-btn {
                padding: 0.48rem 0.6rem;
                border-radius: 9px;
                font-size: 0.76rem;
                font-weight: 700;
                cursor: pointer;
                border: 1px solid #cbd5e1;
                background: #f8fafc;
                color: #1e293b;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 0.3rem;
                transition: all 0.15s ease;
            }
            .ev-btn:hover { background: #e2e8f0; }
            .ev-btn.primary {
                background: rgba(37, 99, 235, 0.10);
                border-color: rgba(37, 99, 235, 0.3);
                color: #1d4ed8;
            }
            .ev-btn.primary:hover { background: rgba(37, 99, 235, 0.18); }
            .ev-btn.danger {
                color: #dc2626;
                border-color: rgba(220, 38, 38, 0.25);
                background: rgba(220, 38, 38, 0.06);
                grid-column: 1 / -1;
            }
            .ev-modal-backdrop {
                position: fixed;
                inset: 0;
                background: rgba(15, 23, 42, 0.75);
                backdrop-filter: blur(4px);
                z-index: 10000;
                display: none;
                align-items: center;
                justify-content: center;
                padding: 1rem;
            }
            .ev-modal-backdrop.open { display: flex; }
            .ev-modal {
                background: #ffffff;
                border-radius: 18px;
                max-width: 860px;
                width: 96%;
                padding: 1.25rem;
                box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
            }
            .ev-camera-wrap {
                position: relative;
                background: #000;
                border-radius: 12px;
                overflow: hidden;
            }
            .ev-modal video {
                width: 100%;
                display: block;
                max-height: 66vh;
                object-fit: contain;
                background: #000;
            }
            .ev-lightbox-img {
                width: 100%;
                max-height: 82vh;
                object-fit: contain;
                border-radius: 12px;
                background: #f8fafc;
            }
        `;
        document.head.appendChild(style);
    }

    function ensureModals() {
        if (!document.getElementById('evCameraModal')) {
            const camModal = document.createElement('div');
            camModal.id = 'evCameraModal';
            camModal.className = 'ev-modal-backdrop';
            camModal.innerHTML = `
                <div class="ev-modal">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.85rem;">
                        <strong id="evCameraTitle" style="font-size:1rem;color:#0f172a;">📷 Capturar Foto</strong>
                        <button type="button" id="evCameraClose" class="ev-btn" style="padding:0.3rem 0.65rem;">✕</button>
                    </div>
                    <div class="ev-camera-wrap">
                        <video id="evCameraVideo" autoplay playsinline></video>
                    </div>
                    <canvas id="evCameraCanvas" style="display:none;"></canvas>
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.65rem;margin-top:0.85rem;">
                        <label style="display:inline-flex;align-items:center;gap:0.45rem;font-size:0.82rem;font-weight:700;color:#334155;cursor:pointer;">
                            <input type="checkbox" id="evDocEnhance" checked style="width:16px;height:16px;accent-color:#2563eb;">
                            ✨ Modo Documento (Más nitidez y contraste)
                        </label>
                        <div style="display:flex;gap:0.6rem;flex:1;justify-content:flex-end;">
                            <button type="button" id="evCameraSnap" class="ev-btn primary" style="padding:0.75rem 1.35rem;font-size:0.92rem;">📸 Tomar Foto HD</button>
                            <button type="button" id="evCameraCancel" class="ev-btn" style="padding:0.75rem 1rem;">Cancelar</button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(camModal);

            document.getElementById('evCameraClose').addEventListener('click', cerrarCamara);
            document.getElementById('evCameraCancel').addEventListener('click', cerrarCamara);
            document.getElementById('evCameraSnap').addEventListener('click', capturarDesdeCamara);
        }

        if (!document.getElementById('evLightboxModal')) {
            const lbModal = document.createElement('div');
            lbModal.id = 'evLightboxModal';
            lbModal.className = 'ev-modal-backdrop';
            lbModal.innerHTML = `
                <div class="ev-modal" style="max-width:960px;width:96%;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem;">
                        <strong id="evLightboxTitle" style="font-size:1rem;color:#0f172a;">Vista Previa</strong>
                        <div style="display:flex;gap:0.5rem;">
                            <a id="evLightboxFullLink" href="#" target="_blank" class="ev-btn primary" style="text-decoration:none;padding:0.35rem 0.75rem;">🔍 Abrir tamaño completo</a>
                            <button type="button" id="evLightboxClose" class="ev-btn" style="padding:0.35rem 0.75rem;">✕ Cerrar</button>
                        </div>
                    </div>
                    <img id="evLightboxImg" class="ev-lightbox-img" src="" alt="Evidencia">
                </div>
            `;
            document.body.appendChild(lbModal);
            document.getElementById('evLightboxClose').addEventListener('click', () => {
                lbModal.classList.remove('open');
            });
            lbModal.addEventListener('click', (e) => {
                if (e.target === lbModal) lbModal.classList.remove('open');
            });
        }
    }

    function renderPanel(containerId) {
        injectStyles();
        ensureModals();
        const container = document.getElementById(containerId);
        if (!container) return;

        container.innerHTML = `
            <div class="evidencia-panel">
                <div class="evidencia-header">
                    <div class="evidencia-header-icon">📸</div>
                    <div class="evidencia-title">Evidencia del Personero</div>
                </div>
                <p class="evidencia-sub">Toma o adjunta la foto de la <strong>Hoja de Conteo</strong> y del <strong>Acta Electoral</strong> para respaldar los votos ingresados.</p>

                ${buildSlotHtml('hoja_conteo', '1. Hoja de Conteo')}
                ${buildSlotHtml('acta', '2. Acta Electoral')}

                <button type="button" id="evBtnSubirPendiente" style="display:none;width:100%;margin-top:0.75rem;padding:0.8rem 1rem;border:none;border-radius:12px;background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;font-size:0.88rem;font-weight:800;cursor:pointer;box-shadow:0 6px 16px rgba(22,163,74,0.25);">
                    📤 Guardar Documento Faltante
                </button>
            </div>
        `;

        document.getElementById('evBtnSubirPendiente')?.addEventListener('click', subirPendienteDirecto);

        ['hoja_conteo', 'acta'].forEach(key => {
            const fileInput = document.getElementById(`evFile_${key}`);
            const btnUpload = document.getElementById(`evBtnFile_${key}`);
            const btnCam    = document.getElementById(`evBtnCam_${key}`);
            const btnRemove = document.getElementById(`evBtnDel_${key}`);
            const preview   = document.getElementById(`evPreview_${key}`);

            btnUpload.addEventListener('click', () => fileInput.click());
            btnCam.addEventListener('click', () => abrirCamara(key));
            btnRemove.addEventListener('click', () => limpiarSlot(key));

            fileInput.addEventListener('change', async (e) => {
                const rawFile = e.target.files && e.target.files[0];
                if (!rawFile) return;
                const file = await comprimirImagen(rawFile, 1600, 0.88);
                state[key].file = file;
                state[key].existingUrl = null;
                actualizarPreview(key);
            });

            preview.addEventListener('click', () => {
                const src = getPreviewSrc(key);
                if (!src) {
                    fileInput.click();
                    return;
                }
                document.getElementById('evLightboxTitle').textContent = key === 'hoja_conteo' ? 'Foto: Hoja de Conteo' : 'Foto: Acta Electoral';
                document.getElementById('evLightboxImg').src = src;
                const fullLink = document.getElementById('evLightboxFullLink');
                if (fullLink) fullLink.href = src;
                document.getElementById('evLightboxModal').classList.add('open');
            });
        });
    }

    function buildSlotHtml(key, label) {
        return `
            <div class="evidencia-slot">
                <div class="evidencia-slot-label">
                    <span>${label}</span>
                    <span class="evidencia-status-badge" id="evBadge_${key}">Pendiente</span>
                </div>
                <div class="evidencia-preview" id="evPreview_${key}">
                    <span style="font-size:1.75rem;margin-bottom:0.25rem;">🖼️</span>
                    <span class="evidencia-empty-text">Toca para tomar o subir foto</span>
                </div>
                <input type="file" id="evFile_${key}" accept="image/*" capture="environment" style="display:none;">
                <div class="evidencia-actions">
                    <button type="button" class="ev-btn primary" id="evBtnFile_${key}">📷 Subir / Foto</button>
                    <button type="button" class="ev-btn" id="evBtnCam_${key}">🎥 Cámara</button>
                    <button type="button" class="ev-btn danger" id="evBtnDel_${key}" style="display:none;">🗑️ Quitar foto</button>
                </div>
            </div>
        `;
    }

    async function comprimirImagen(file, maxDim = 1600, quality = 0.88) {
        if (!file || !file.type.startsWith('image/')) return file;
        return new Promise((resolve) => {
            const img = new Image();
            const url = URL.createObjectURL(file);
            img.onload = () => {
                URL.revokeObjectURL(url);
                let w = img.width;
                let h = img.height;
                if (w > maxDim || h > maxDim) {
                    if (w >= h) {
                        h = Math.round((h * maxDim) / w);
                        w = maxDim;
                    } else {
                        w = Math.round((w * maxDim) / h);
                        h = maxDim;
                    }
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                canvas.toBlob((blob) => {
                    if (blob) {
                        resolve(new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }));
                    } else {
                        resolve(file);
                    }
                }, 'image/jpeg', quality);
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                resolve(file);
            };
            img.src = url;
        });
    }

    function getPreviewSrc(key) {
        if (state[key].file) return URL.createObjectURL(state[key].file);
        if (state[key].existingUrl) return state[key].existingUrl;
        return null;
    }

    function actualizarPreview(key) {
        const preview = document.getElementById(`evPreview_${key}`);
        const badge   = document.getElementById(`evBadge_${key}`);
        const btnDel  = document.getElementById(`evBtnDel_${key}`);
        const btnFile = document.getElementById(`evBtnFile_${key}`);
        const btnCam  = document.getElementById(`evBtnCam_${key}`);
        if (!preview || !badge || !btnDel) return;

        const src = getPreviewSrc(key);
        const lockedByServer = actaContext.registrada && !actaContext.esAdmin && !!state[key].existingUrl;

        if (src) {
            preview.innerHTML = `<img src="${src}" alt="${key}"><span class="evidencia-zoom-pill">🔍 Ampliar</span>`;
            badge.textContent = '✓ Adjunta';
            badge.classList.add('ok');
            btnDel.style.display = lockedByServer ? 'none' : 'inline-flex';
        } else {
            preview.innerHTML = `<span style="font-size:1.75rem;margin-bottom:0.25rem;">🖼️</span><span class="evidencia-empty-text">Toca para tomar o subir foto</span>`;
            badge.textContent = 'Pendiente';
            badge.classList.remove('ok');
            btnDel.style.display = 'none';
        }

        if (btnFile) btnFile.style.display = lockedByServer ? 'none' : 'inline-flex';
        if (btnCam)  btnCam.style.display  = lockedByServer ? 'none' : 'inline-flex';
        actualizarBotonSubirPendiente();
    }

    function actualizarBotonSubirPendiente() {
        const btn = document.getElementById('evBtnSubirPendiente');
        if (!btn) return;
        const tieneArchivoNuevo = !!(state.hoja_conteo.file || state.acta.file);
        btn.style.display = (actaContext.registrada && tieneArchivoNuevo) ? 'block' : 'none';
    }

    async function subirPendienteDirecto() {
        if (!actaContext.idMesa) return;
        const btn = document.getElementById('evBtnSubirPendiente');
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Subiendo documento...';
        }
        try {
            const res = await subir(actaContext.idMesa, actaContext.tipoEleccion);
            if (res.success) {
                if (res.data?.foto_hoja_conteo) {
                    state.hoja_conteo = { file: null, existingUrl: res.data.foto_hoja_conteo };
                    actualizarPreview('hoja_conteo');
                }
                if (res.data?.foto_acta) {
                    state.acta = { file: null, existingUrl: res.data.foto_acta };
                    actualizarPreview('acta');
                }
                alert('✅ Documento faltante guardado correctamente.');
            } else {
                alert('❌ ' + (res.message || 'No se pudo subir el documento.'));
            }
        } catch (e) {
            alert('❌ Error de red al subir el documento.');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = '📤 Guardar Documento Faltante';
            }
            actualizarBotonSubirPendiente();
        }
    }

    function limpiarSlot(key) {
        state[key].file = null;
        state[key].existingUrl = null;
        const fileInput = document.getElementById(`evFile_${key}`);
        if (fileInput) fileInput.value = '';
        actualizarPreview(key);
    }

    async function abrirCamara(key) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            // Fallback directo al input con capture="environment"
            document.getElementById(`evFile_${key}`)?.click();
            return;
        }
        activeCameraTarget = key;
        const modal = document.getElementById('evCameraModal');
        const video = document.getElementById('evCameraVideo');
        document.getElementById('evCameraTitle').textContent = key === 'hoja_conteo'
            ? '📷 Foto de Hoja de Conteo'
            : '📷 Foto de Acta Electoral';

        try {
            mediaStream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                },
                audio: false
            });
            video.srcObject = mediaStream;
            modal.classList.add('open');
        } catch (err) {
            // Si el usuario niega o no hay webcam, usar el selector nativo
            document.getElementById(`evFile_${key}`)?.click();
        }
    }

    function cerrarCamara() {
        const modal = document.getElementById('evCameraModal');
        if (modal) modal.classList.remove('open');
        if (mediaStream) {
            mediaStream.getTracks().forEach(t => t.stop());
            mediaStream = null;
        }
        activeCameraTarget = null;
    }

    function capturarDesdeCamara() {
        if (!activeCameraTarget) return;
        const video = document.getElementById('evCameraVideo');
        const canvas = document.getElementById('evCameraCanvas');
        canvas.width = video.videoWidth || 1920;
        canvas.height = video.videoHeight || 1080;
        const ctx = canvas.getContext('2d');
        const enhance = document.getElementById('evDocEnhance')?.checked;
        if (enhance) {
            ctx.filter = 'contrast(1.16) brightness(1.05) saturate(1.05)';
        } else {
            ctx.filter = 'none';
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const targetKey = activeCameraTarget;
        canvas.toBlob((blob) => {
            if (blob) {
                const file = new File([blob], `${targetKey}_${Date.now()}.jpg`, { type: 'image/jpeg' });
                state[targetKey].file = file;
                state[targetKey].existingUrl = null;
                actualizarPreview(targetKey);
            }
            cerrarCamara();
        }, 'image/jpeg', 0.95);
    }

    function setExistentes(fotoHoja, fotoActa) {
        state.hoja_conteo = { file: null, existingUrl: fotoHoja || null };
        state.acta        = { file: null, existingUrl: fotoActa || null };
        actualizarPreview('hoja_conteo');
        actualizarPreview('acta');
    }

    function setActaRegistrada(registrada, idMesa, tipoEleccion, esAdmin) {
        actaContext = {
            registrada: !!registrada,
            idMesa: idMesa || null,
            tipoEleccion: tipoEleccion || 1,
            esAdmin: !!esAdmin
        };
        actualizarPreview('hoja_conteo');
        actualizarPreview('acta');
    }

    function reset() {
        actaContext = { registrada: false, idMesa: null, tipoEleccion: 1, esAdmin: false };
        limpiarSlot('hoja_conteo');
        limpiarSlot('acta');
    }

    async function subir(idMesa, tipoEleccion) {
        if (!state.hoja_conteo.file && !state.acta.file) {
            return { success: true, skipped: true };
        }
        const fd = new FormData();
        fd.append('id_mesa', idMesa);
        fd.append('tipo_eleccion', String(tipoEleccion));
        if (state.hoja_conteo.file) fd.append('foto_hoja_conteo', state.hoja_conteo.file);
        if (state.acta.file)        fd.append('foto_acta', state.acta.file);

        const res = await fetch('api/evidencia_acta.php', {
            method: 'POST',
            body: fd
        });
        return await res.json();
    }

    window.EvidenciaActas = {
        renderPanel,
        setExistentes,
        setActaRegistrada,
        reset,
        subir
    };
})();
