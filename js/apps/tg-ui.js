import { LJSimulation } from './tg-physics.js';

export function initThermodynamicGranulator() {
    const win = document.getElementById('tg-window');
    const canvas = document.getElementById('tg-canvas');
    if (!win || !canvas) return;

    const ctx = canvas.getContext('2d');

    const ui = {
        tempSlider: document.getElementById('tg-temp'),
        particlesSlider: document.getElementById('tg-particles'),
        boxSlider: document.getElementById('tg-box-size'),
        boundarySelect: document.getElementById('tg-boundary'),
        thermostatCheck: document.getElementById('tg-thermostat'),
        btnAgitate: document.getElementById('tg-btn-agitate'),
        btnPause: document.getElementById('tg-btn-pause'),
        btnReset: document.getElementById('tg-btn-reset'),
        valTempInst: document.getElementById('tg-val-temp-inst'),
        valKE: document.getElementById('tg-val-ke'),
        valPE: document.getElementById('tg-val-pe'),
        valETot: document.getElementById('tg-val-etot'),
    };

    // Etapa 1: desabilita controles das próximas etapas para evitar confusão
    ui.boundarySelect.disabled = true;

    // Constantes visuais: contraste acima da baseline térmica + crosshair
    const FORCE_BASE_MARGIN = 1.45;   // Margem multiplicativa que corta o ruído térmico normal
    const FORCE_MIN_FLOOR = 1.5;      // Piso mínimo absoluto (mantém partículas livres pretas)
    const FORCE_FULL_DELTA = 7.0;    // Excesso de força necessário para atingir branco 100%
    const CROSSHAIR_DECAY_MS = 220;

    const triggerTimestamps = new Float64Array(144);
    const baseForce = new Float64Array(144).fill(-1); // -1 indica não inicializado

    const sim = new LJSimulation({
        N: parseInt(ui.particlesSlider.value, 10),
        L: parseFloat(ui.boxSlider.value),
        targetTemp: parseFloat(ui.tempSlider.value),
        thermostatEnabled: ui.thermostatCheck.checked,
        onTrigger: (particleIndex) => {
            triggerTimestamps[particleIndex] = performance.now();
        },
    });

    const SIM_SPEED = 0.6;
    let paused = false;
    let frameCount = 0;
    let lastTimestamp = null;
    let accumulator = 0;

    // Listeners ativos na Etapa 1
    ui.tempSlider.addEventListener('input', (e) => {
        sim.targetTemp = parseFloat(e.target.value);
    });

    ui.particlesSlider.addEventListener('input', (e) => {
        sim.setParticleCount(parseInt(e.target.value, 10));
    });

    ui.boxSlider.addEventListener('input', (e) => {
        sim.setBoxSize(parseFloat(e.target.value));
    });

    ui.thermostatCheck.addEventListener('change', (e) => {
        sim.thermostatEnabled = e.target.checked;
    });

    ui.btnPause.addEventListener('click', () => {
        paused = !paused;
        ui.btnPause.textContent = paused ? 'Resume' : 'Pause';
    });

    ui.btnReset.addEventListener('click', () => {
        triggerTimestamps.fill(0);
        baseForce.fill(-1);
        sim.reset(parseInt(ui.particlesSlider.value, 10), parseFloat(ui.tempSlider.value));
    });

    const DRAG_MIN_PX = 12; // Abaixo disso = clique radial; acima = onda plana
    const ripples = [];
    const waveFlashes = [];

    const drag = {
        active: false,
        pointerId: null,
        startClientX: 0,
        startClientY: 0,
        startSimX: 0,
        startSimY: 0,
        currSimX: 0,
        currSimY: 0,
        distPx: 0,
    };

    function clientToSim(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        return {
            x: ((clientX - rect.left) / rect.width) * sim.L,
            y: ((clientY - rect.top) / rect.height) * sim.L,
        };
    }

    canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || paused) return;

        const pos = clientToSim(e.clientX, e.clientY);
        drag.active = true;
        drag.pointerId = e.pointerId;
        drag.startClientX = e.clientX;
        drag.startClientY = e.clientY;
        drag.startSimX = pos.x;
        drag.startSimY = pos.y;
        drag.currSimX = pos.x;
        drag.currSimY = pos.y;
        drag.distPx = 0;

        canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
        if (!drag.active || e.pointerId !== drag.pointerId) return;

        const pos = clientToSim(e.clientX, e.clientY);
        drag.currSimX = pos.x;
        drag.currSimY = pos.y;
        drag.distPx = Math.hypot(
            e.clientX - drag.startClientX,
            e.clientY - drag.startClientY
        );
    });

    function finishDrag(e, cancelled = false) {
        if (!drag.active || e.pointerId !== drag.pointerId) return;
        drag.active = false;
        drag.pointerId = null;

        if (cancelled || paused) return;

        if (drag.distPx < DRAG_MIN_PX) {
            // Clique curto: mantém a agitação radial pontual
            sim.applyLocalizedImpulse(drag.startSimX, drag.startSimY);
            ripples.push({ x: drag.startSimX, y: drag.startSimY, startTime: performance.now() });
            return;
        }

        // Arraste: calcula direção unitária e intensidade limitada (evita derreter o cristal)
        const dx = drag.currSimX - drag.startSimX;
        const dy = drag.currSimY - drag.startSimY;
        const simDist = Math.hypot(dx, dy);
        if (simDist < 1e-4) return;

        const ux = dx / simDist;
        const uy = dy / simDist;

        // Mapeia o comprimento do arraste (até ~45% da caixa) para strength entre 0.45 e 1.85
        const normLen = Math.min(1.0, simDist / (sim.L * 0.45));
        const strength = 0.45 + normLen * 1.40;

        sim.applyPlaneWaveImpulse(drag.startSimX, drag.startSimY, ux, uy, { strength });
        waveFlashes.push({
            x: drag.startSimX,
            y: drag.startSimY,
            ux,
            uy,
            startTime: performance.now(),
        });
    }

    canvas.addEventListener('pointerup', (e) => finishDrag(e, false));
    canvas.addEventListener('pointercancel', (e) => finishDrag(e, true));

    function render() {
        const { width, height } = canvas;
        const scale = width / sim.L;
        const radiusPx = 0.5 * scale;
        const { N, x, y } = sim;

        // Semi transparent background for phosphor trail effect
        ctx.fillStyle = 'rgba(0, 0, 0, 0.1)';
        ctx.fillRect(0, 0, width, height);

        // Binding lines
        const bondCutoff2 = 1.35 * 1.35;
        const rEq = 1.12246;
        for (let i = 0; i < N - 1; i++) {
            for (let j = i + 1; j < N; j++) {
                const dx = x[i] - x[j];
                const dy = y[i] - y[j];
                const r2 = dx * dx + dy * dy;

                if (r2 < bondCutoff2) {
                    const r = Math.sqrt(r2);
                    // 0 em equilíbrio ou esticado; 1 sob compressão forte na frente do fônon
                    const compression = Math.max(0, Math.min(1, (rEq - r) / 0.14));
                    const alpha = 0.04 + compression * 0.28;
                    ctx.strokeStyle = `rgba(0, 255, 0, ${alpha.toFixed(2)})`; // ou o tom que você estiver usando
                    ctx.lineWidth = 0.4 + compression * 0.7;
                    ctx.beginPath();
                    ctx.moveTo(x[i] * scale, y[i] * scale);
                    ctx.lineTo(x[j] * scale, y[j] * scale);
                    ctx.stroke();
                }
            }
        }

        // Partículas: anel branco sempre visível + preenchimento proporcional à força
        const { framePeakForce } = sim;
        const now = performance.now();

        for (let i = 0; i < N; i++) {
            const px = x[i] * scale;
            const py = y[i] * scale;

            // 1. Preenchimento proporcional apenas ao EXCESSO de força sobre a baseline térmica
            const floor = (baseForce[i] > 0 ? baseForce[i] : 0) * FORCE_BASE_MARGIN + FORCE_MIN_FLOOR;
            const excess = Math.max(0, framePeakForce[i] - floor);
            const norm = Math.min(1.0, excess / FORCE_FULL_DELTA);
            const fillAlpha = norm * norm; // Curva quadrática: ruído some, onda brilha forte

            if (fillAlpha > 0.01) {
                ctx.fillStyle = `rgba(255, 255, 255, ${fillAlpha.toFixed(2)})`;
                ctx.beginPath();
                ctx.arc(px, py, radiusPx, 0, Math.PI * 2);
                ctx.fill();
            }

            // 2. Contorno de anel vazado (sempre branco)
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.arc(px, py, radiusPx, 0, Math.PI * 2);
            ctx.stroke();

            // 3. Crosshair de fósforo verde quando a partícula dispara o trigger
            const elapsed = now - triggerTimestamps[i];
            if (triggerTimestamps[i] > 0 && elapsed < CROSSHAIR_DECAY_MS) {
                const t = 1.0 - elapsed / CROSSHAIR_DECAY_MS;
                const alpha = t * t; // Decaimento quadrático (mais parecido com fósforo CRT)
                const inner = radiusPx + 2.5;
                const outer = radiusPx + 8.5;

                ctx.strokeStyle = `rgba(115, 255, 115, ${alpha.toFixed(2)})`;
                ctx.lineWidth = 1.25;
                ctx.beginPath();
                ctx.shadowColor = '#73ff73'; ctx.shadowBlur = 6;
                // Haste superior e inferior
                ctx.moveTo(px, py - outer);
                ctx.lineTo(px, py - inner);
                ctx.moveTo(px, py + inner);
                ctx.lineTo(px, py + outer);
                // Haste esquerda e direita
                ctx.moveTo(px - outer, py);
                ctx.lineTo(px - inner, py);
                ctx.moveTo(px + inner, py);
                ctx.lineTo(px + outer, py);
                ctx.shadowBlur = 0;
                ctx.stroke();
            }
        }

        // Anel expansivo rápido indicando o ponto clicado
        const rippleDuration = 320; // ms
        for (let k = ripples.length - 1; k >= 0; k--) {
            const p = (now - ripples[k].startTime) / rippleDuration;
            if (p >= 1) {
                ripples.splice(k, 1);
                continue;
            }
            ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - p) * 0.6})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(ripples[k].x * scale, ripples[k].y * scale, (0.3 + p * 2.2) * scale, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Flash curto da linha de lançamento da onda plana
        const flashDuration = 260;
        for (let k = waveFlashes.length - 1; k >= 0; k--) {
            const wf = waveFlashes[k];
            const p = (now - wf.startTime) / flashDuration;
            if (p >= 1) {
                waveFlashes.splice(k, 1);
                continue;
            }
            // Vetor perpendicular à direção de propagação
            const perpX = -wf.uy;
            const perpY = wf.ux;
            const span = width * 1.5;
            const ox = wf.x * scale;
            const oy = wf.y * scale;

            ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - p) * 0.7})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(ox - perpX * span, oy - perpY * span);
            ctx.lineTo(ox + perpX * span, oy + perpY * span);
            ctx.stroke();
        }

        // Guia visual enquanto o usuário arrasta o mouse
        if (drag.active && drag.distPx >= DRAG_MIN_PX) {
            const x0 = drag.startSimX * scale;
            const y0 = drag.startSimY * scale;
            const x1 = drag.currSimX * scale;
            const y1 = drag.currSimY * scale;
            const dx = x1 - x0;
            const dy = y1 - y0;
            const len = Math.hypot(dx, dy);

            if (len > 1) {
                const ux = dx / len;
                const uy = dy / len;
                const perpX = -uy;
                const perpY = ux;
                const span = width * 1.5;

                // Linha tracejada da frente de onda
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
                ctx.lineWidth = 1;
                ctx.setLineDash([5, 5]);
                ctx.beginPath();
                ctx.moveTo(x0 - perpX * span, y0 - perpY * span);
                ctx.lineTo(x0 + perpX * span, y0 + perpY * span);
                ctx.stroke();
                ctx.restore();

                // Vetor de direção/intensidade
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(x0, y0);
                ctx.lineTo(x1, y1);
                // Ponta da seta
                const head = 8;
                ctx.lineTo(x1 - head * (ux - 0.5 * uy), y1 - head * (uy + 0.5 * ux));
                ctx.moveTo(x1, y1);
                ctx.lineTo(x1 - head * (ux + 0.5 * uy), y1 - head * (uy - 0.5 * ux));
                ctx.stroke();
            }
        }

        // Borda rígida
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, width - 2, height - 2);
    }

    function updateReadouts() {
        ui.valTempInst.textContent = sim.instantTemp.toFixed(2);
        ui.valKE.textContent = sim.kineticEnergy.toFixed(1);
        ui.valPE.textContent = sim.potentialEnergy.toFixed(1);
        ui.valETot.textContent = sim.totalEnergy.toFixed(2);
    }

    function loop(timestamp) {
        requestAnimationFrame(loop);
        if (win.offsetParent === null) {
            lastTimestamp = null;
            return;
        }

        if (lastTimestamp === null) lastTimestamp = timestamp;

        const dtReal = Math.min((timestamp - lastTimestamp) / 1000, 0.05);
        lastTimestamp = timestamp;

        if (!paused) {
            accumulator += dtReal * SIM_SPEED;

            if (accumulator >= sim.dt) {
                sim.resetFramePeaks();
                while (accumulator >= sim.dt) {
                    sim.stepSingle();
                    accumulator -= sim.dt;
                }

                // Atualiza a baseline térmica lenta de cada partícula
                const { N, framePeakForce } = sim;
                for (let i = 0; i < N; i++) {
                    const f = framePeakForce[i];
                    if (baseForce[i] < 0) {
                        baseForce[i] = f;
                    } else {
                        // Limita a amostra para que o pico do fônon não eleve a baseline
                        const sample = Math.min(f, baseForce[i] * 1.4 + 2.0);
                        baseForce[i] += (sample - baseForce[i]) * 0.04;
                    }
                }
            }
        }

        render();

        if (frameCount % 6 === 0) {
            updateReadouts();
        }
        frameCount++;
    }

    requestAnimationFrame(loop);
}