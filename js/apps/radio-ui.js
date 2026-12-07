/* Imports */
import { RadioAudio } from '../apps/radio-audio.js';
import { bringToFront } from '../windows.js';
import { playSound } from '../sound/audio-samples.js';
import { getAudioContext, getUIBus } from '../sound/audio.js';

/* Frequency knob friction sound engine */
let frictionBuffer = null;
let frictionSource = null;
let frictionFilter = null;
let frictionGain = null;
let frictionStopTimer = null;

async function loadTuningFriction(url) {
    const response = await fetch(url);
    const arrayBuffer = await response.arrayBuffer();
    const ctx = getAudioContext();
    frictionBuffer = await ctx.decodeAudioData(arrayBuffer);
}

// Function to create the buffer and node connections
function ensureFrictionStarted() {
    if (frictionSource || !frictionBuffer) return false;

    // Get Audio Context
    const ctx = getAudioContext();
    const t = ctx.currentTime;

    // Create buffer and loop it
    frictionSource = ctx.createBufferSource();
    frictionSource.buffer = frictionBuffer;
    frictionSource.loop = true;

    // Filter
    frictionFilter = ctx.createBiquadFilter();
    frictionFilter.type = 'lowpass';
    frictionFilter.frequency.setValueAtTime(300, t);
    frictionFilter.Q.setValueAtTime(1.1, t);

    // Gain
    frictionGain = ctx.createGain();
    frictionGain.gain.setValueAtTime(0, t);

    // Source -> Filter -> Gain -> UI Bus
    frictionSource.connect(frictionFilter);
    frictionFilter.connect(frictionGain);
    frictionGain.connect(getUIBus());

    frictionSource.start(t);
    return true;
}

let smoothedSpeed = 0;

// Function to update de friction sound according to the parameters defined inside
function updateTuningFriction(instantSpeed) {
    if (!frictionBuffer) return;

    const ctx = getAudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    if (!frictionSource && !ensureFrictionStarted()) return;

    const t = ctx.currentTime;

    smoothedSpeed = smoothedSpeed * 0.55 + instantSpeed * 0.45;

    // Separate gain and timbre shapes to avoid artifacts
    const timbreShape = Math.pow(smoothedSpeed, 1.5);
    const gainShape = Math.pow(smoothedSpeed, 0.95);

    frictionGain.gain.setTargetAtTime(gainShape * 0.8, t, 0.05);
    frictionSource.playbackRate.setTargetAtTime(0.5 + timbreShape * 1.0, t, 0.05);
    frictionFilter.frequency.setTargetAtTime(200 + timbreShape * 3500, t, 0.05);

    // Watchdog
    clearTimeout(frictionStopTimer);
    frictionStopTimer = setTimeout(() => {
        smoothedSpeed = 0;
        if (frictionGain) {
            frictionGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
        }
    }, 160);
}

// Triggers the needle's end-stop sound according to speed
function triggerTuningEndStop(instantSpeed) {
    const impactSpeed = Math.max(instantSpeed, smoothedSpeed);
    const impactCurve = Math.pow(impactSpeed, 2.0);

    playSound('radio-freqknob-stop', {
        volume: 0.01 + impactCurve * 3.0,
        playbackRate: 0.6 + impactCurve * 2.5,
        pitchVar: 30
    });

    clearTimeout(frictionStopTimer);
    smoothedSpeed = 0;
    if (frictionGain) {
        frictionGain.gain.setTargetAtTime(0, getAudioContext().currentTime, 0.015);
    }
}


export function initRadio() {
    const radioIcon = document.getElementById('radio-icon');
    const radioWidget = document.getElementById('radio-widget');
    const radioTop = radioWidget.querySelector('.radio-top-section');

    const bandSwitch = radioWidget.querySelector('#band-switch');
    const fmLabel = radioWidget.querySelector('.band-label:nth-child(1)');
    const amLabel = radioWidget.querySelector('.band-label:nth-child(2)');

    const volInput = radioWidget.querySelector('.radio-volume-input');

    if (!radioIcon || !radioWidget) return;

    /* Load tune knob friction sound */
    loadTuningFriction('./audio/samples/ui/radio-freqknob-glide.wav');

    /* Z-Index */
    radioWidget.addEventListener('mousedown', () => bringToFront(radioWidget));


    /* Open widget */
    radioIcon.addEventListener('click', () => {
        radioWidget.style.display = 'flex';
        radioWidget.classList.remove('radio-minimized');
        bringToFront(radioWidget);
    });


    /* Close vs minimize */
    radioTop.addEventListener('click', () => {
        const isPoweredOn = radioWidget.classList.contains('is-powered-on');

        if (isPoweredOn) {
            radioWidget.classList.toggle('radio-minimized');
        } else {
            radioWidget.style.display = 'none';
            radioWidget.classList.remove('radio-minimized');
        }
    });


    /* Volume + Power */
    if (volInput) {
        volInput.addEventListener('input', (e) => {
            const volume = parseFloat(e.target.value);

            if (volume > 0.05) {
                RadioAudio.setVolume(volume);

                if (!radioWidget.classList.contains('is-powered-on')) {
                    // Play sounds
                    playSound('radio-switch', {volume: 4.0, pitchVar: 25});
                    playSound('radio-startup', {volume: 1.1, pitchVar: 500});

                    radioWidget.classList.add('is-powered-on');
                    RadioAudio.play();

                    // Start magic-eye warmup
                    warmupStartTime = Date.now();
                    isWarmingUp = true;

                    currentGap = 300;
                    currentGlow = 4;
                    currentIntensity = 0;

                    if (!isEyeActive) {
                        isEyeActive = true;
                        requestAnimationFrame(animateEye);
                    }
                }
            } else {
                if (radioWidget.classList.contains('is-powered-on')) {
                    // Play power switch sound
                    playSound('radio-switch', {volume: 3.5, pitchVar: 25});

                    radioWidget.classList.remove('is-powered-on');
                    RadioAudio.setVolume(0);
                    RadioAudio.pause();
                    
                    isWarmingUp = false;
                    isEyeActive = false;
                    if (magicEye) magicEye.style.setProperty('--eye-intensity', '0');
                }
            }
        });
    }


    /* Info button */
    const infoBtn = radioWidget.querySelector('.radio-info-btn');

    if (infoBtn) {
        infoBtn.addEventListener('click', () => {
            if (!radioWidget.classList.contains('is-powered-on')) return;

            const guideWindow = document.getElementById('user-guide-window');
            if (!guideWindow) return;

            // Open User Guide and Bring to Front
            guideWindow.style.display = 'flex';
            bringToFront(guideWindow);

            // Get the target guide page via info button 'data-target' attribute or appName as a fallback
            const targetId = infoBtn.getAttribute('data-target') || `guide-${appName}`;

            // Selects the corresponding User Guide entry
            const tocItem = document.querySelector(`.toc-item[data-target="${targetId}"]`);
            if (tocItem) {
                tocItem.click();
            } else {
                console.warn(`Guide page not found for target ID "${targetId}"`);
            }
        });
    }


    /* Source button */
    const srcBtn = radioWidget.querySelector('.src-btn');

    if (srcBtn) {
        // Light up if source link exists
        document.addEventListener('radio-link-update', (e) => {
            const hasLink = e.detail;
            
            if (hasLink && radioWidget.classList.contains('is-powered-on')) {
                srcBtn.classList.add('has-source');
            } else {
                srcBtn.classList.remove('has-source');
            }
        });

        // Click event listener
        srcBtn.addEventListener('click', () => {
            if (!radioWidget.classList.contains('is-powered-on')) return;

            const link = RadioAudio.getTunedTrackLink();

            if (link) {
                window.open(link, '_blank');
            } else {
                console.log('No associated link or station out of tune');
            }
        });
    }


    /* AM/FM Selector */
    if (bandSwitch && fmLabel && amLabel) {
        bandSwitch.addEventListener('click', () => {
            const isAM = bandSwitch.classList.toggle('is-am');
            const newBand = isAM ? 'am' : 'fm';

            if (isAM) {
                fmLabel.classList.remove('active');
                amLabel.classList.add('active');
            } else {
                amLabel.classList.remove('active');
                fmLabel.classList.add('active');
            }

            RadioAudio.setBand(newBand);

            /* Adjust needle position to stay the same when switching bands */
            if (tuneInput) {
                const oldMin = parseFloat(tuneInput.min);
                const oldMax = parseFloat(tuneInput.max);
                const currentProgress = (parseFloat(tuneInput.value) - oldMin) / (oldMax - oldMin);

                const newMin = isAM ? 52 : 86;
                const newMax = isAM ? 162 : 110;
                tuneInput.min = newMin;
                tuneInput.max = newMax;
                tuneInput.value = (currentProgress * (newMax - newMin)) + newMin;

                tuneInput.dispatchEvent(new Event('input'));
            }
        });
    }


    /* Needle position and friction sound */
    const tuneInput = radioWidget.querySelector('.radio-freq-input');
    const needle = radioWidget.querySelector('.dial-needle');
    let lastDialProgress = null;
    let lastDialMoveTime = 0;

    if (tuneInput && needle) {
        tuneInput.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            const min = parseFloat(e.target.min);
            const max = parseFloat(e.target.max);

            const progress = (val - min) / (max - min);
            const percent = 5 + (progress * 90);

            needle.style.left = `${percent}%`;

            /* Friction and end-stop sound logic */
            const now = performance.now();
            if (lastDialProgress === null) {
                lastDialProgress = progress;
                lastDialMoveTime = now;
            } else {
                const deltaProgress = progress - lastDialProgress;

                if (Math.abs(deltaProgress) > 0.0001) {
                    const dt = Math.min(Math.max((now - lastDialMoveTime) / 1000, 0.004), 0.25);
                    const instantSpeed = Math.min((Math.abs(deltaProgress) / dt) / 0.8, 1.0);

                    // End-stop conditions
                    const hitLeft = progress <= 0.001 && lastDialProgress > 0.001;
                    const hitRight = progress >= 0.999 && lastDialProgress < 0.999;

                    if (hitLeft || hitRight) {
                        triggerTuningEndStop(instantSpeed);
                    } else {
                        updateTuningFriction(instantSpeed);
                    }

                    lastDialProgress = progress;
                    lastDialMoveTime = now;
                }
            }

            // Send freq value to radio-audio
            RadioAudio.setFrequency(val);
        });
    }
    
    // Initialize needle position
    if (tuneInput) {
        tuneInput.dispatchEvent(new Event('input'));
    }

    /* -- Magic Eye Logic -- */
    const magicEye = radioWidget.querySelector('.magic-eye-tube');

    /* Warmup Logic */
    let warmupStartTime = 0;
    const WARMUP_DURATION = 10000;
    let isWarmingUp = false;
    let isEyeActive = false;

    let targetGap = 300;
    let targetGlow = 4;
    let targetIntensity = 1.0;

    let currentGap = 300;
    let currentGlow = 4;
    let currentIntensity = 0;

    // Animation loop
    function animateEye() {
        if (!isEyeActive) return;

        // Warmup curve
        let thermalCurve = 1.0;
        if (isWarmingUp) {
            const elapsed = Date.now() - warmupStartTime;
            let progress = Math.min(1.0, elapsed / WARMUP_DURATION);
            thermalCurve = Math.pow(progress, 3);
            if (progress >= 1.0) isWarmingUp = false;
        }

        // Current state calculation
        const frameTargetGap = 300 - ((300 - targetGap) * thermalCurve);
        const frameTargetGlow = 4 + ((targetGlow - 4) * thermalCurve);
        const frameTargetIntensity = targetIntensity * thermalCurve;

        // Analog inertia
        let inertiaScale = 0.05
        currentGap += (frameTargetGap - currentGap) * inertiaScale;
        currentGlow += (frameTargetGlow - currentGlow) * inertiaScale;
        currentIntensity += (frameTargetIntensity - currentIntensity) * inertiaScale;

        // Apply to CSS
        if (magicEye) {
            magicEye.style.setProperty('--eye-gap', `${currentGap}deg`);
            magicEye.style.setProperty('--eye-glow', `${currentGlow}px`);
            magicEye.style.setProperty('--eye-intensity', currentIntensity.toString());
        }

        requestAnimationFrame(animateEye);
    }

    document.addEventListener('radio-tuning', (e) => {
        const tuneFactor = e.detail; 
        
        // Target values
        targetGap = 300 - (tuneFactor * 305);
        targetGlow = 4 + (tuneFactor * 50);
    });


    /* Bank/AFC seek logic */
    const bankBtns = radioWidget.querySelectorAll('.bank-btn');
    let seekAnimationId = null;

    if (bankBtns.length >= 2 && tuneInput) {
        const btnDown = bankBtns[0]; // <
        const btnUp = bankBtns[1];   // >

        const visualKnob = radioWidget.querySelector('.tune-knob');
        
        const startSeek = (direction) => {
            if (!radioWidget.classList.contains('is-powered-on')) return;
            
            const targetFreq = RadioAudio.getNextBankedFrequency(direction);
            if (!targetFreq) return;

            // Cancel with double-click
            if (seekAnimationId) cancelAnimationFrame(seekAnimationId);

            const startFreq = parseFloat(tuneInput.value);
            const distance = targetFreq - startFreq;
            const min = parseFloat(tuneInput.min);
            const max = parseFloat(tuneInput.max);
            const normDist = Math.abs(distance) / (max-min);
            
            // Duration based on distance
            const duration = Math.max(1000, normDist * 6000);

            const startTime = performance.now();
            const animateSeek = (currentTime) => {
                const elapsed = currentTime - startTime;
                let progress = Math.min(elapsed / duration, 1.0);
                
                // Easing in-out
                const ease = progress < 0.5 
                    ? 2 * progress * progress 
                    : 1 - Math.pow(-2 * progress + 2, 2) / 2;

                const currentVal = startFreq + (distance * ease);

                // Update input value
                tuneInput.value = currentVal;
                tuneInput.dispatchEvent(new Event('input'));

                // Turning the knob
                if (visualKnob) {
                    const min = parseFloat(tuneInput.min);
                    const max = parseFloat(tuneInput.max);
                    const percent = (currentVal - min) / (max - min);

                    const degrees = percent * 1800;
                    visualKnob.style.transform = `rotate(${degrees}deg)`;
                }

                if (progress < 1.0) {
                    seekAnimationId = requestAnimationFrame(animateSeek);
                } else {
                    seekAnimationId = null;
                }
            };
            
            seekAnimationId = requestAnimationFrame(animateSeek);
        };

        btnDown.addEventListener('click', () => startSeek(-1));
        btnUp.addEventListener('click', () => startSeek(1));
    }

    /* Antenna Logic */
    const antennaMount = radioWidget.querySelector('.radio-antenna-mount');
    const antennaEl = radioWidget.querySelector('#radio-antenna');
    const antennaTip = radioWidget.querySelector('.antenna-tip');

    if (antennaMount && antennaEl && antennaTip) {
        const MIN_HEIGHT = 10;
        const MAX_ANGLE = 75;
        const SNAP_THRESHOLD = 0.12;

        let antPointerId = null;
        let antExtension = 0; // [0, 1]
        let antAngle = 0;     // [-75, 75] deg

        // Adjust max height on mobile
        const getMaxHeight = () =>
            document.documentElement.classList.contains('is-mobile') ? 90 : 175;

        // Apply height and angle
        const applyAntennaState = (extension, angle) => {
            antExtension = extension;
            antAngle = angle;

            const maxHeight = getMaxHeight();
            const heightPx = MIN_HEIGHT + extension * (maxHeight - MIN_HEIGHT);

            antennaEl.style.setProperty('--ant-height', `${heightPx.toFixed(1)}px`);
            antennaEl.style.setProperty('--ant-angle', `${angle.toFixed(1)}deg`);

            // TEMP
            if (typeof RadioAudio.setAntennaState === 'function') {
                RadioAudio.setAntennaState(extension, angle);
            }
        };

        // Cursor logic
        const updateFromPointer = (clientX, clientY) => {
            const pivot = antennaMount.getBoundingClientRect();
            const dx = clientX - pivot.left;
            const dy = clientY - pivot.top;

            // Angle to normal
            const rawAngle = Math.atan2(dx, -Math.min(dy, -0.001)) * (180 / Math.PI);
            const clampedAngle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, rawAngle));

            // Vertical projection
            const rad = clampedAngle * (Math.PI / 180);
            const projectedDist = dx * Math.sin(rad) - dy * Math.cos(rad);

            const maxHeight = getMaxHeight();
            const extension = Math.max(0, Math.min(1, (projectedDist - MIN_HEIGHT) / (maxHeight - MIN_HEIGHT)));

            // Smooth straightening when close to base
            const angleScale = Math.min(1, extension / 0.15);
            const finalAngle = clampedAngle * angleScale;

            applyAntennaState(extension, finalAngle);
        };

        // Pointerdown
        antennaTip.addEventListener('pointerdown', (e) => {
            if ((e.pointerType === 'mouse' && e.button !== 0) || antPointerId !== null) return;
            if (radioWidget.classList.contains('radio-minimized')) return;

            e.stopPropagation();
            e.preventDefault();

            antPointerId = e.pointerId;
            antennaTip.setPointerCapture(antPointerId);
            antennaEl.classList.add('is-dragging');
            bringToFront(radioWidget);
        });

        // Pointermove
        antennaTip.addEventListener('pointermove', (e) => {
            if (e.pointerId !== antPointerId) return;
            updateFromPointer(e.clientX, e.clientY);
        });

        // Release pointer
        const releaseAntenna = (e) => {
            if (e.pointerId !== antPointerId) return;

            antPointerId = null;
            antennaEl.classList.remove('is-dragging');

            // Snap de volta ao repouso se soltar perto da base
            if (antExtension < SNAP_THRESHOLD) {
                applyAntennaState(0, 0);
            }
        };

        antennaTip.addEventListener('pointerup', releaseAntenna);
        antennaTip.addEventListener('pointercancel', releaseAntenna);
        antennaTip.addEventListener('click', (e) => e.stopPropagation());
    }
}