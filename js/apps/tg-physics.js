// Constantes em unidades reduzidas de Lennard-Jones (sigma = 1, epsilon = 1, m = 1, kB = 1)
const MAX_N = 144;
const RC = 2.5;
const RC2 = RC * RC;
const R_MIN = 0.80;          // Trava de segurança contra divergência de r^-12

// Constantes do potencial Shifted-Force em r = RC
const INV_RC2 = 1.0 / RC2;
const INV_RC6 = INV_RC2 * INV_RC2 * INV_RC2;
const V_RC = 4.0 * INV_RC6 * (INV_RC6 - 1.0);
const F_RC = (24.0 / RC) * INV_RC6 * (2.0 * INV_RC6 - 1.0); // Negativo (atrativo)

// Parâmetros da parede rígida conservativa (potencial harmônico)
const WALL_RADIUS = 0.5;     // Raio efetivo da partícula (sigma / 2)
const WALL_K = 200.0;        // Rigidez da parede
// Limites do tamanho dinâmico da caixa
const MIN_L_ABSOLUTE = 5.5;  // Sempre > 2 * RC (5.0), preparando para PBC na Etapa 3
const MAX_L_RATE = 4.0;      // Variação máxima de L* por unidade de t* (cada parede move a 0.5 * MAX_L_RATE)

// Gerador gaussiano padrão N(0, 1) via transformada de Box-Muller
function randomGaussian() {
    let u1 = 0;
    while (u1 === 0) u1 = Math.random();
    const u2 = Math.random();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

export class LJSimulation {
    constructor({
        N = 64,
        L = 10.0,
        targetTemp = 0.80,
        dt = 0.005,
        tauT = 1.5,
        thermostatEnabled = true,
        triggerThreshold = 18.0,      // Limiar de |F_i| para disparar o grão sonoro
        triggerCooldown = 0.12,       // Período refratário por partícula em unidades de t*
        onTrigger = null,             // Callback (index, forceMag) usado pela UI e futuro áudio
    } = {}) {
        this.L = L;
        this.targetTemp = targetTemp;
        this.dt = dt;
        this.tauT = tauT;
        this.thermostatEnabled = thermostatEnabled;
        this.thermostatHold = 0;
        this.targetL = Math.max(MIN_L_ABSOLUTE, L);
        this.L = this.targetL;
        this.triggerThreshold = triggerThreshold;
        this.triggerCooldown = triggerCooldown;
        this.onTrigger = onTrigger;

        // Structure of Arrays (SoA) em float64 — zero alocação no loop de física
        this.x = new Float64Array(MAX_N);
        this.y = new Float64Array(MAX_N);
        this.vx = new Float64Array(MAX_N);
        this.vy = new Float64Array(MAX_N);
        this.ax = new Float64Array(MAX_N);
        this.ay = new Float64Array(MAX_N);

        // Observáveis termodinâmicos
        this.N = 0;
        this.time = 0;
        this.kineticEnergy = 0;
        this.potentialEnergy = 0;
        this.totalEnergy = 0;
        this.instantTemp = 0;

        // Estado do detector de força e gatilhos
        this.cooldown = new Float64Array(MAX_N);
        this.framePeakForce = new Float64Array(MAX_N);

        this.reset(N, targetTemp);
    }

    /**
     * Inicializa N partículas em uma grade espaçada com velocidades de Maxwell-Boltzmann.
     */
    reset(N = this.N, targetTemp = this.targetTemp) {
        this.N = Math.max(1, Math.min(MAX_N, N));
        this.targetTemp = targetTemp;
        this.time = 0;
        this.thermostatHold = 0;
        this.L = Math.max(this.targetL, this.getMinL());
        this.cooldown.fill(0);

        // 1. Posições em grade regular dentro da área útil da caixa
        const cols = Math.ceil(Math.sqrt(this.N));
        const rows = Math.ceil(this.N / cols);
        const margin = WALL_RADIUS + 0.15;
        const usable = this.L - 2.0 * margin;
        const dx = usable / cols;
        const dy = usable / rows;
        const jitter = Math.min(dx, dy) * 0.12;

        let idx = 0;
        for (let r = 0; r < rows && idx < this.N; r++) {
            for (let c = 0; c < cols && idx < this.N; c++) {
                this.x[idx] = margin + (c + 0.5) * dx + (Math.random() - 0.5) * jitter;
                this.y[idx] = margin + (r + 0.5) * dy + (Math.random() - 0.5) * jitter;
                idx++;
            }
        }

        // 2. Velocidades gaussianas + remoção de deriva do centro de massa
        let sumVx = 0;
        let sumVy = 0;
        for (let i = 0; i < this.N; i++) {
            this.vx[i] = randomGaussian();
            this.vy[i] = randomGaussian();
            sumVx += this.vx[i];
            sumVy += this.vy[i];
        }

        const meanVx = this.N > 1 ? sumVx / this.N : 0;
        const meanVy = this.N > 1 ? sumVy / this.N : 0;
        let ke = 0;
        for (let i = 0; i < this.N; i++) {
            this.vx[i] -= meanVx;
            this.vy[i] -= meanVy;
            ke += 0.5 * (this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i]);
        }

        // 3. Reescalamento exato para a temperatura inicial T0 (Nf = 2N => T* = K / N)
        const currentT = ke / this.N;
        if (currentT > 1e-12) {
            const scale = Math.sqrt(this.targetTemp / currentT);
            for (let i = 0; i < this.N; i++) {
                this.vx[i] *= scale;
                this.vy[i] *= scale;
            }
        }

        // 4. Calcula acelerações iniciais a(0) antes do primeiro passo de Velocity Verlet
        this.computeForces();
        for (let i = 0; i < this.N; i++) {
            this.framePeakForce[i] = Math.hypot(this.ax[i], this.ay[i]);
        }
        this.updateObservables();
    }

    /**
     * Altera N ao vivo sem reiniciar a simulação inteira.
     */
    setParticleCount(newN) {
        const clamped = Math.max(1, Math.min(MAX_N, newN));
        if (clamped === this.N) return;

        if (clamped < this.N) {
            // Remoção: basta reduzir o limite ativo
            this.N = clamped;
        } else {
            // Inserção segura: busca o ponto mais afastado das partículas já existentes
            const margin = WALL_RADIUS + 0.2;
            const span = this.L - 2.0 * margin;
            const sigmaV = Math.sqrt(this.targetTemp);

            while (this.N < clamped) {
                let bestX = margin + Math.random() * span;
                let bestY = margin + Math.random() * span;
                let bestMinDist2 = -1;

                for (let attempt = 0; attempt < 25; attempt++) {
                    const cx = margin + Math.random() * span;
                    const cy = margin + Math.random() * span;
                    let minDist2 = Infinity;

                    for (let j = 0; j < this.N; j++) {
                        const dx = cx - this.x[j];
                        const dy = cy - this.y[j];
                        const d2 = dx * dx + dy * dy;
                        if (d2 < minDist2) minDist2 = d2;
                    }

                    if (minDist2 > bestMinDist2) {
                        bestMinDist2 = minDist2;
                        bestX = cx;
                        bestY = cy;
                        if (minDist2 > 1.35) break; // Já encontrou espaço folgado
                    }
                }

                const i = this.N;
                this.x[i] = bestX;
                this.y[i] = bestY;
                this.vx[i] = randomGaussian() * sigmaV;
                this.vy[i] = randomGaussian() * sigmaV;
                this.cooldown[i] = 0;
                this.framePeakForce[i] = 0;
                this.N++;
            }
        }

        // Recalcula forças para que as novas partículas tenham a(t) válida
        this.computeForces();
        this.updateObservables();
    }

    /**
     * Calcula o menor L* fisicamente seguro para o número atual de partículas N.
     */
    getMinL() {
        // ~0.90 de área por partícula permite comprimir um cristal sob pressão sem colapsar R_MIN
        const packingMinL = Math.sqrt(this.N * 0.90) + 2.0 * WALL_RADIUS;
        return Math.max(MIN_L_ABSOLUTE, packingMinL);
    }

    /**
     * Define o tamanho-alvo da caixa (a transição ocorre suavemente em updateBoxSize).
     */
    setBoxSize(newL) {
        this.targetL = Math.max(MIN_L_ABSOLUTE, newL);
    }

    /**
     * Move as 4 paredes simetricamente em direção a targetL com velocidade limitada.
     */
    updateBoxSize() {
        const effectiveTarget = Math.max(this.targetL, this.getMinL());
        const diff = effectiveTarget - this.L;
        if (Math.abs(diff) < 1e-6) return;

        const maxStep = MAX_L_RATE * this.dt;
        const dL = Math.max(-maxStep, Math.min(maxStep, diff));
        this.L += dL;

        // Desloca o sistema em +0.5*dL para manter o centro fixo sem alterar r_ij internos
        const halfDL = 0.5 * dL;
        const { N, x, y } = this;
        for (let i = 0; i < N; i++) {
            x[i] += halfDL;
            y[i] += halfDL;
        }
    }

    /**
     * Aplica um pulso radial localizado em (cx, cy) para excitar fônons na rede.
     */
    applyLocalizedImpulse(cx, cy, {
        strength = 3.0,
        sigma = 4.0,
        holdTime = 1.5,
    } = {}) {
        const N = this.N;
        const { x, y, vx, vy } = this;
        const cutoff = 3.0 * sigma;
        const cutoff2 = cutoff * cutoff;
        const invTwoSigma2 = 1.0 / (2.0 * sigma * sigma);

        let hitAny = false;

        for (let i = 0; i < N; i++) {
            const dx = x[i] - cx;
            const dy = y[i] - cy;
            const r2 = dx * dx + dy * dy;

            if (r2 >= cutoff2) continue;

            const weight = Math.exp(-r2 * invTwoSigma2);
            const r = Math.sqrt(r2);

            // Se clicar exatamente sobre uma partícula (ou com N=1), usa direção aleatória
            let ux, uy;
            if (r > 1e-4) {
                ux = dx / r;
                uy = dy / r;
            } else {
                const angle = Math.random() * Math.PI * 2;
                ux = Math.cos(angle);
                uy = Math.sin(angle);
            }

            vx[i] += ux * strength * weight;
            vy[i] += uy * strength * weight;
            hitAny = true;
        }

        if (hitAny) {
            this.thermostatHold = Math.max(this.thermostatHold, holdTime);
            this.updateObservables();
        }
    }

    /**
     * Aplica uma onda plana longitudinal centrada em (originX, originY)
     * propagando-se na direção unitária (ux, uy).
     */
    applyPlaneWaveImpulse(originX, originY, ux, uy, {
        strength = 4.0,
        sigma = 1.5,
        holdTime = 2.0,
    } = {}) {
        const N = this.N;
        const { x, y, vx, vy } = this;
        const cutoff = 3.0 * sigma;
        const invTwoSigma2 = 1.0 / (2.0 * sigma * sigma);

        let hitAny = false;

        for (let i = 0; i < N; i++) {
            // Distância perpendicular com sinal até a frente de onda inicial
            const s = (x[i] - originX) * ux + (y[i] - originY) * uy;
            if (Math.abs(s) >= cutoff) continue;

            const weight = Math.exp(-(s * s) * invTwoSigma2);
            vx[i] += ux * strength * weight;
            vy[i] += uy * strength * weight;
            hitAny = true;
        }

        if (hitAny) {
            this.thermostatHold = Math.max(this.thermostatHold, holdTime);
            this.updateObservables();
        }
    }

    /**
     * Calcula forças de pares (Lennard-Jones Shifted-Force) + paredes rígidas harmônicas.
     */
    computeForces() {
        const N = this.N;
        const L = this.L;
        const { x, y, ax, ay } = this;

        let pe = 0.0;

        // 1. Zera acelerações e aplica forças conservativas das paredes rígidas
        for (let i = 0; i < N; i++) {
            let fx = 0.0;
            let fy = 0.0;

            if (x[i] < WALL_RADIUS) {
                const d = WALL_RADIUS - x[i];
                fx += WALL_K * d;
                pe += 0.5 * WALL_K * d * d;
            } else if (x[i] > L - WALL_RADIUS) {
                const d = x[i] - (L - WALL_RADIUS);
                fx -= WALL_K * d;
                pe += 0.5 * WALL_K * d * d;
            }

            if (y[i] < WALL_RADIUS) {
                const d = WALL_RADIUS - y[i];
                fy += WALL_K * d;
                pe += 0.5 * WALL_K * d * d;
            } else if (y[i] > L - WALL_RADIUS) {
                const d = y[i] - (L - WALL_RADIUS);
                fy -= WALL_K * d;
                pe += 0.5 * WALL_K * d * d;
            }

            ax[i] = fx;
            ay[i] = fy;
        }

        // 2. Interações de pares Lennard-Jones 12-6 (aproveitando a 3ª Lei de Newton: j > i)
        for (let i = 0; i < N - 1; i++) {
            const xi = x[i];
            const yi = y[i];

            for (let j = i + 1; j < N; j++) {
                const dx = xi - x[j];
                const dy = yi - y[j];
                const r2 = dx * dx + dy * dy;

                if (r2 >= RC2) continue;

                const r = Math.sqrt(Math.max(r2, 1e-12));
                const rEff = r < R_MIN ? R_MIN : r;

                const invR2 = 1.0 / (rEff * rEff);
                const invR6 = invR2 * invR2 * invR2;

                // Força escalar Shifted-Force: F_sf(r) = F_LJ(r) - F_LJ(rc)
                const fScalar = (24.0 / rEff) * invR6 * (2.0 * invR6 - 1.0) - F_RC;
                const fOverR = fScalar / r;

                const fx = fOverR * dx;
                const fy = fOverR * dy;

                ax[i] += fx;
                ay[i] += fy;
                ax[j] -= fx;
                ay[j] -= fy;

                // Energia potencial Shifted-Force: V_sf(r) = V(r) - V(rc) + (r - rc) * F(rc)
                const vLJ = 4.0 * invR6 * (invR6 - 1.0);
                pe += vLJ - V_RC + (rEff - RC) * F_RC;
            }
        }

        this.potentialEnergy = pe;
    }

    /**
     * Termostato de Berendsen: relaxação exponencial suave em direção a targetTemp.
     */
    applyBerendsen() {
        const N = this.N;
        if (N === 0) return;

        // Evita divisão por zero se o sistema congelar totalmente
        if (this.instantTemp < 1e-6) {
            if (this.targetTemp > 0) {
                const kick = Math.sqrt(this.targetTemp) * 0.05;
                for (let i = 0; i < N; i++) {
                    this.vx[i] += randomGaussian() * kick;
                    this.vy[i] += randomGaussian() * kick;
                }
            }
            return;
        }

        const factor = 1.0 + (this.dt / this.tauT) * (this.targetTemp / this.instantTemp - 1.0);
        let lambda = Math.sqrt(Math.max(0.01, factor));

        // Limite por sub-passo para aquecimento/resfriamento suave
        if (lambda > 1.15) lambda = 1.15;
        else if (lambda < 0.85) lambda = 0.85;

        const { vx, vy } = this;
        for (let i = 0; i < N; i++) {
            vx[i] *= lambda;
            vy[i] *= lambda;
        }

        const lambda2 = lambda * lambda;
        this.kineticEnergy *= lambda2;
        this.instantTemp *= lambda2;
    }

    /**
     * Limpa os picos de força do frame anterior antes de rodar um novo lote de sub-passos.
     */
    resetFramePeaks() {
        this.framePeakForce.fill(0, 0, this.N);
    }

    updateObservables() {
        const N = this.N;
        let ke = 0.0;
        for (let i = 0; i < N; i++) {
            ke += 0.5 * (this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i]);
        }
        this.kineticEnergy = ke;
        this.instantTemp = N > 0 ? ke / N : 0.0;
        this.totalEnergy = this.kineticEnergy + this.potentialEnergy;
    }

    /**
     * Um único passo do integrador simplético Velocity Verlet (kick - drift - force - kick).
     */
    stepSingle() {
        this.updateBoxSize();

        const N = this.N;
        const dt = this.dt;
        const halfDt = 0.5 * dt;
        const L = this.L;
        const { x, y, vx, vy, ax, ay } = this;

        // 1. Primeiro meio-passo de velocidade (kick) + passo completo de posição (drift)
        for (let i = 0; i < N; i++) {
            vx[i] += ax[i] * halfDt;
            vy[i] += ay[i] * halfDt;
            x[i] += vx[i] * dt;
            y[i] += vy[i] * dt;

            // Trava absoluta de segurança caso alguma partícula sofra choque extremo
            if (x[i] < 0.05) { x[i] = 0.05; if (vx[i] < 0) vx[i] = -vx[i]; }
            else if (x[i] > L - 0.05) { x[i] = L - 0.05; if (vx[i] > 0) vx[i] = -vx[i]; }

            if (y[i] < 0.05) { y[i] = 0.05; if (vy[i] < 0) vy[i] = -vy[i]; }
            else if (y[i] > L - 0.05) { y[i] = L - 0.05; if (vy[i] > 0) vy[i] = -vy[i]; }
        }

        // 2. Recalcula acelerações a(t + dt) com as novas posições
        this.computeForces();

        // 2.5. Atualiza picos de força por frame e verifica disparos de trigger sonoro
        const { cooldown, framePeakForce } = this;
        const threshold = this.triggerThreshold;
        for (let i = 0; i < N; i++) {
            if (cooldown[i] > 0) {
                cooldown[i] = Math.max(0, cooldown[i] - dt);
            }

            const fMag = Math.hypot(ax[i], ay[i]);
            if (fMag > framePeakForce[i]) {
                framePeakForce[i] = fMag;
            }

            if (fMag >= threshold && cooldown[i] <= 0) {
                cooldown[i] = this.triggerCooldown;
                if (this.onTrigger) {
                    this.onTrigger(i, fMag);
                }
            }
        }

        // 3. Segundo meio-passo de velocidade (kick) + cálculo da energia cinética
        let ke = 0.0;
        for (let i = 0; i < N; i++) {
            vx[i] += ax[i] * halfDt;
            vy[i] += ay[i] * halfDt;
            ke += 0.5 * (vx[i] * vx[i] + vy[i] * vy[i]);
        }

        this.kineticEnergy = ke;
        this.instantTemp = N > 0 ? ke / N : 0.0;

        // 4. Termostato de Berendsen (aguarda o fim da janela de propagação após um clique)
        if (this.thermostatHold > 0) {
            this.thermostatHold = Math.max(0, this.thermostatHold - dt);
        } else if (this.thermostatEnabled) {
            this.applyBerendsen();
        }

        this.totalEnergy = this.kineticEnergy + this.potentialEnergy;
        this.time += dt;
    }

    /**
     * Executa múltiplos sub-passos por frame de animação.
     */
    step(substeps = 6) {
        for (let s = 0; s < substeps; s++) {
            this.stepSingle();
        }
    }
}