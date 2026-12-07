/* Imports */
import { PinkNoise } from '../random.js'
import { getAudioContext, getMasterBus } from '../sound/audio.js';

/* Function to create the radio static from pink noise */
function createStaticNoise(ctx) {
    // Pink noise generator
    const pinkGen = new PinkNoise();

    // 5 second audio buffer that will be looped
    const bufferSize = ctx.sampleRate * 5;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);

    // Fill buffer
    for (let i = 0; i < bufferSize; i++) {
        output[i] = pinkGen.next();
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = buffer;
    noiseSource.loop = true;

    // Gain control
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;
    /* Noise source -> Noise gain */
    noiseSource.connect(noiseGain);

    return { noiseSource, noiseGain };
}


/* --- RADIO STATIONS --- */
/* Cloudflare CDN */
const RADIO_CDN = 'https://pub-db2777921eb94e268312e6067f9f9b26.r2.dev';
const STATIONS_URL = `${RADIO_CDN}/stations`

/* Station mapping */
const stationConfigs = [
    
    /* FM */
    {
        id: 'fm-98',
        freq: 98,
        isBanked: true,
        tracks: [
            {file: `Anomnia-I_Dont_Wanna_Be.mp3`, link: 'https://linktr.ee/anomnia'},
            {file: `Anomnia-Bodies.mp3`, link: 'https://linktr.ee/anomnia'},
            {file: `Anomnia-Wont_You_Say_Anything.mp3`, link: 'https://linktr.ee/anomnia'}
        ]
    },
    {
        id: 'fm-107',
        freq: 107,
        isBanked: true,
        tracks: [
            {file: `1-dorian.mp3`, link: 'https://soundcloud.com/gabriel-kiev-375092820'},
            {file: `2-lydian.mp3`, link: 'https://soundcloud.com/gabriel-kiev-375092820'},
            //`${RADIO_CDN}/stations/fm-107/3-aeolian.mp3`,
            {file: `4-locrian.mp3`, link: 'https://soundcloud.com/gabriel-kiev-375092820'},
            {file: `5-phrygian.mp3`, link: 'https://soundcloud.com/gabriel-kiev-375092820'},
            //`${RADIO_CDN}/stations/fm-107/6-mixolydian.mp3`,
            {file: `7-ionian.mp3`, link: 'https://soundcloud.com/gabriel-kiev-375092820'}
        ]
    },

    /* AM */
    {
        id: 'am-75',
        freq: 75,
        isBanked: true,
        tracks: [
            {file: `ambient-test.mp3`, link: null},
            {file: `ssmd-pd-granular-demo.mp3`, link: null}
        ]
    },

    {
        id: 'am-99',
        freq: 99,
        isBanked: true,
        tracks: [
            {file: 'anomnia-live-ferrobar.mp3', link:'https://www.youtube.com/watch?v=aAS-VTi6bpY'}
        ]
    },

    /* Ghost stations */
    {
        id: 'am-138-ghost',
        freq: 138.5,
        isBanked: false,
        isGhost: true,
        antenna: {
            minExt: 0.6,
            maxExt: 0.85,
            minAngle: -55,
            maxAngle: -30
        },
        tracks: [
            { file: `hanoi-hannah.mp3`, link: null }
        ]
    }
];

/* Station class */
class RadioStation {
    constructor(config) {
        this.band = config.id.split('-')[0];
        this.freq = config.freq;
        this.id = config.id;
        this.tracks = config.tracks;
        this.isBanked = config.isBanked;
        this.isGhost = !!config.isGhost;
        this.antennaZone = config.antenna || null;

        this.audio = new Audio();
        this.audio.crossOrigin = "anonymous";
        this.isRoutedToMixer = false;

        this.isPlaying = false;
        this.isFirstPlay = true;
        this.currentTrackIndex = -1;

        this.audio.addEventListener('ended', () => this.playRandomTrack());
    }

    /* -- Methods -- */
    /* Function to play a random track from the tracklist */
    /* Includes Audio Context and low-pass filter connections */
    playRandomTrack() {
        // Route audio to mixer
        if (!this.isRoutedToMixer) {
            const ctx = getAudioContext();
            const trackSource = ctx.createMediaElementSource(this.audio);

            // Low-pass filter
            this.filterNode = ctx.createBiquadFilter();
            this.filterNode.type = 'lowpass';

            // Audio -> Filter -> Normal Bus
            // Ghost stations go straight to the mixer
            const destination = this.isGhost ? getMasterBus() : getNormalStationsBus(ctx).input;
            trackSource.connect(this.filterNode);
            this.filterNode.connect(destination);
            this.isRoutedToMixer = true;
        }

        let randomIndex;

        if(this.tracks.length > 1) {
            do {
                randomIndex = Math.floor(Math.random() * this.tracks.length);
            } while (randomIndex === this.currentTrackIndex);
        } else {
            randomIndex = 0;
        }

        this.currentTrackIndex = randomIndex;
        const trackFile = this.tracks[randomIndex].file;
        this.audio.src = `${STATIONS_URL}/${this.id}/${trackFile}`;
        this.audio.currentTime = 0;
        this.audio.play();
        notifyLinkStatus();
    }

    /* Function to pause audio and store the currently playing track's time */
    pauseAndStoreTime() {
        this.audio.pause();
        this.lastPauseTime = Date.now();
        this.isPlaying = false;
    }

    /* Function to get the current track's source link */
    getCurrentLink() {
        if (this.currentTrackIndex === -1) return null;
        return this.tracks[this.currentTrackIndex].link;
    }

    /* Function to play the simulated "broadcast" when tuning to radio */
    resumeSimulatedBroadcast() {
        if (this.isFirstPlay) {
            // If it's the first play on the station, play a random track...
            this.playRandomTrack();

            // ... at a random time
            this.audio.addEventListener('loadedmetadata', () => {
                if (this.isFirstPlay) {
                    this.audio.currentTime = Math.random() * (this.audio.duration || 0);
                    this.isFirstPlay = false;
                }
            }, {once: true});
        } else {
            // If station has been played before, simulate runtime to advance track
            const elapsedSeconds = (Date.now() - this.lastPauseTime) / 1000;
            const remainingTimeOnTrack = this.audio.duration - this.audio.currentTime;

            if (elapsedSeconds < remainingTimeOnTrack) {
                // Last music playing has not finished yet, continue it
                this.audio.currentTime += elapsedSeconds;
                this.audio.play();
            } else {
                // Last music playing has finished, get a new random track at a random time (in the first half of song)
                this.playRandomTrack();

                this.audio.addEventListener('loadedmetadata', () => {
                    this.audio.currentTime = Math.random() * (this.audio.duration*0.5 || 0);
                }, {once: true});
            }
        }

        this.isPlaying = true;
        notifyLinkStatus();
    }

    /* Function to sync station volume and play/pause status to tuned freq */
    updateTuning(currentFreq, masterVolume, antennaMatch = 1) {  // TODO: Add "hasBeenTunedTo" logic to AFC


        /* Inside tuning window, volume > 0, inside antenna range */
        // Tuning window width
        const tuningWindow = this.band === 'fm' ? 3.5 : 6;
        const lockWindow = 0.25; // zona central onde a sintonia crava em 1.0 exato
        const distance = Math.abs(currentFreq - this.freq);
        let tuneFactor = 0;

        // Calculate freqFactor and tuneFactor
        if (distance <= tuningWindow && masterVolume > 0 && antennaMatch > 0.001) {
            const effectiveDist = Math.max(0, distance - lockWindow);
            const freqFactor = Math.pow(1 - (effectiveDist / (tuningWindow - lockWindow)), 2);
            tuneFactor = this.isGhost ? freqFactor * antennaMatch : freqFactor;
        }

        /* Inside tuning window, volume > 0 */
        // Station sound logic
        if (tuneFactor > 0.001 && masterVolume > 0) {
            this.audio.volume = masterVolume * tuneFactor;

            // Low-pass filter logic
            if (this.filterNode) {
                const ctx = getAudioContext();

                // Cutoff range
                const maxCutoff = ctx.sampleRate / 2;  // No filter if perfectly tuned
                const minCutoff = 100;

                // Exponential curve
                const currentCutoff = minCutoff + (maxCutoff - minCutoff)*Math.pow(tuneFactor, 3);

                // Resonance
                const currentQ = 3.5 * (1 - tuneFactor);

                // Apply smoothly
                this.filterNode.frequency.setTargetAtTime(currentCutoff, ctx.currentTime, 0.05);
                this.filterNode.Q.setTargetAtTime(currentQ, ctx.currentTime, 0.05);
            }

            if (!this.isPlaying) {
                this.resumeSimulatedBroadcast();
            }
        } else {
            /* Outside station window */
            if (this.isPlaying) {
                this.pauseAndStoreTime();
            }
        }

        return tuneFactor;
    }

    /* Function to get rangeMatch from the antenna position */
    getAntennaMatch(ext, angle) {
        if (!this.isGhost || !this.antennaZone) return 1;
        const { minExt, maxExt, minAngle, maxAngle } = this.antennaZone;
        return rangeMatch(ext, minExt, maxExt) * rangeMatch(angle, minAngle, maxAngle);
    }

}


/* --- ANTENNA LOGIC & INTERFERENCE EFFECTS */
/* Function to map a distortion curve */
function makeDistortionCurve(amount = 25) {
    const samples = 44100;
    const curve = new Float32Array(samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < samples; i++) {
        const x = (i * 2) / samples - 1;
        curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
}

/* Function to map: 0 if val < min | val > max; smooth ramp around borders, 30% plateau in the center */
function rangeMatch(val, min, max) {
    if (max <= min || val <= min || val >= max) return 0;
    const center = (min + max) / 2;
    const halfSpan = (max - min) / 2;
    const normDist = Math.abs(val - center) / halfSpan;
    const edge = Math.max(0, (normDist - 0.3) / 0.7);
    return Math.pow(1 - edge, 2);
}

/* Define a bus for the normal radio stations */
// Input gain + Fading LFO + Distortion + BP filter + Dry/Wet control
let normalBus = null;
function getNormalStationsBus(ctx) {
    if (normalBus) return normalBus;

    // Input, dry/wet & fading LFO gains
    const input = ctx.createGain();
    const dryGain = ctx.createGain();
    const wetGain = ctx.createGain();
    const fadingGain = ctx.createGain();

    // Distortion chain
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDistortionCurve(25);
    shaper.oversample = '2x';

    // Bandpass filter
    const bandFilter = ctx.createBiquadFilter();
    bandFilter.type = 'bandpass';
    bandFilter.frequency.value = 1200;
    bandFilter.Q.value = 1.6;

    // Fading LFO
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.6;
    const lfoDepthGain = ctx.createGain();
    lfoDepthGain.gain.value = 0;

    // Dry/Wet
    dryGain.gain.value = 1;
    wetGain.gain.value = 0;
    fadingGain.gain.value = 1;
    
    // Input -> Dry -> Fading LFO -> Master Bus
    input.connect(dryGain);
    dryGain.connect(fadingGain);
    // Input -> Distortion -> BPF -> Wet -> Fading -> Master Bus
    input.connect(shaper);
    shaper.connect(bandFilter);
    bandFilter.connect(wetGain);
    wetGain.connect(fadingGain);

    // connect and start Fading LFO -> Master Bus
    lfo.connect(lfoDepthGain);
    lfoDepthGain.connect(fadingGain.gain);
    lfo.start();
    fadingGain.connect(getMasterBus());

    normalBus = { input, dryGain, wetGain, fadingGain, lfo, lfoDepthGain };
    return normalBus;
}

/* Heterodyne whistle */
let heterodyneOsc = null;
let heterodyneGain = null;
function ensureHeterodyne(ctx) {
    if (heterodyneOsc) return;

    heterodyneOsc = ctx.createOscillator();
    heterodyneOsc.type = 'sine';
    heterodyneOsc.frequency.value = 1100;

    heterodyneGain = ctx.createGain();
    heterodyneGain.gain.value = 0;

    // Osc -> Gain -> Master Bus
    heterodyneOsc.connect(heterodyneGain);
    heterodyneGain.connect(getMasterBus());
    heterodyneOsc.start();
}


/* --- AUDIO PLAYER --- */
const stations = stationConfigs.map(config => new RadioStation(config));

let isRadioPowered = false;
let currentMasterVolume = 0;
let currentFrequency = 90;
let currentBand = 'fm';
let currentStation = null;
let antennaExtension = 0;
let antennaAngle = 0;

let staticSourceNode = null;
let staticGainNode = null;
let isStaticInitialized = false;

/* Function to tell the UI if the current track has a source link or not */
function notifyLinkStatus() {
    const link = RadioAudio.getTunedTrackLink();
    const hasLink = !!link;
    document.dispatchEvent(new CustomEvent('radio-link-update', { detail: hasLink }));
}

export const RadioAudio = {
    play: () => {
        isRadioPowered = true;

        // Initialize static noise
        if (!isStaticInitialized) {
            const ctx = getAudioContext();
            const { noiseSource, noiseGain } = createStaticNoise(ctx);
            staticSourceNode = noiseSource;
            staticGainNode = noiseGain;

            /* [Noise source -> Noise gain] -> Master Bus */
            staticGainNode.connect(getMasterBus());
            staticSourceNode.start();

            // Heterodyne whistle
            ensureHeterodyne(ctx);
            getNormalStationsBus(ctx);

            isStaticInitialized = true;
        }
        

        RadioAudio.updateAllStations();
        //console.log('Radio playing')

        document.dispatchEvent(new CustomEvent('audio-focus-change', {detail: {isPlaying: true}}));
    },

    pause: () => {
        isRadioPowered = false;
        // Pause all stations
        stations.forEach(station => {
            if (station.isPlaying) station.pauseAndStoreTime();
        });
        //console.log('All stations paused')

        // Turn off het. whistle
        if (heterodyneGain) {
            heterodyneGain.gain.setTargetAtTime(0, getAudioContext().currentTime, 0.03);
        }

        document.dispatchEvent(new CustomEvent('audio-focus-change', {detail: {isPlaying: false}}));
    },
    
    setVolume: (val) => {
        currentMasterVolume = Math.max(0, Math.min(1, val));
        RadioAudio.updateAllStations();
    },

    setBand: (band) => {
        currentBand = band;
        RadioAudio.updateAllStations();
    },

    setFrequency: (freq) => {
        currentFrequency = freq;
        RadioAudio.updateAllStations();
    },

    setAntennaState: (extension, angle) => {
        antennaExtension = Math.max(0, Math.min(1, extension));
        antennaAngle = angle;
        if (isRadioPowered) {
            RadioAudio.updateAllStations();
        }
    },

    /* Function to get the link from the current active station */
    getTunedTrackLink: () => {
        if (!isRadioPowered || !currentStation) return null;
        return currentStation.getCurrentLink();
    },

    /* Function to seek the closest banked station in the given direction */
    getNextBankedFrequency: (direction) => {
        // Filter through "isBanked=true" stations in the current frequency band
        const validStations = stations
            .filter(s => s.band === currentBand && s.isBanked)
            .map(s => s.freq)
            .sort((a, b) => a - b);

        if (validStations.length === 0) return null;

        if (direction === 1) { // To the right
            const nextFreq = validStations.find(f => f > currentFrequency + 0.1);
            return nextFreq !== undefined ? nextFreq : null; 
        } else { // Buscar para a Esquerda (Frequência Menor)
            const prevFreq = [...validStations].reverse().find(f => f < currentFrequency - 0.1);
            return prevFreq !== undefined ? prevFreq : null;
        }
    },

    /* Function to send the volume and frequency changes into all stations */
    updateAllStations: () => {
        if (!isRadioPowered) return;

        const ctx = getAudioContext();
        const t = ctx.currentTime;

        // Safe zone - no interference benath 25% extension
        const safeExt = 0.2;
        const safeAngle = 5;
        const angleRamp = 40; // Angle beyond safe zone to reach max interference

        // Calculate interference
        const extFactor = Math.max(0, (antennaExtension - safeExt) / (1 - safeExt));
        const angleFactor = Math.min(1, Math.max(0, (Math.abs(antennaAngle) - safeAngle) / angleRamp));

        const interference = extFactor * angleFactor;

        let maxTuneFactor = 0;
        let maxNormalTuneFactor = 0;
        let hasActiveNormal = false;
        let maxGhostTuneFactor = 0;
        const cueRadius = 45;
        let bestCueStrength = 0;
        let bestCueDist = cueRadius;
        currentStation = null;

        stations.forEach(station => {
            const isSameBand = station.band === currentBand;
            const effectiveFreq = isSameBand ? currentFrequency : Infinity;
            const antennaMatch = station.getAntennaMatch(antennaExtension, antennaAngle);

            const tuneFactor = station.updateTuning(effectiveFreq, currentMasterVolume, antennaMatch);

            if (station.isGhost && isSameBand && antennaMatch > 0.05) {
                const freqDist = Math.abs(currentFrequency - station.freq);
                if (freqDist < cueRadius) {
                    const freqProximity = 1 - (freqDist / cueRadius);
                    const cueStrength = antennaMatch * Math.pow(freqProximity, 1.5);

                    if (cueStrength > bestCueStrength) {
                        bestCueStrength = cueStrength;
                        bestCueDist = freqDist;
                    }
                }
            }

            if (tuneFactor > 0) {
                if (station.isGhost) {
                    if (tuneFactor > maxGhostTuneFactor) maxGhostTuneFactor = tuneFactor;
                } else {
                    hasActiveNormal = true;
                    if (tuneFactor > maxNormalTuneFactor) maxNormalTuneFactor = tuneFactor;
                }
            }

            if (tuneFactor > maxTuneFactor) {
                maxTuneFactor = tuneFactor;
                if (tuneFactor > 0.5) {
                    currentStation = station;
                }
            }
        });

        /* Normal stations - Distortion + Fading LFO */
        if (normalBus) {
            // Proportional to distance + interference
            const detuneFade = hasActiveNormal ? Math.pow(1 - maxNormalTuneFactor, 1.3) * 0.75 : 0;
            const antennaFade = interference * 0.45;
            const fadeDepth = Math.min(0.85, Math.max(detuneFade, antennaFade));

            normalBus.dryGain.gain.setTargetAtTime(1 - interference * 0.85, t, 0.05);
            normalBus.wetGain.gain.setTargetAtTime(interference * 1.1, t, 0.05);

            normalBus.fadingGain.gain.setTargetAtTime(1 - fadeDepth * 0.5, t, 0.06);
            normalBus.lfoDepthGain.gain.setTargetAtTime(fadeDepth * 0.5, t, 0.06);
            normalBus.lfo.frequency.setTargetAtTime(0.25 + fadeDepth * 1.75, t, 0.1);
        }

        /* Static noise */
        if (staticGainNode) {
            const staticPresence = 1.0 - maxTuneFactor;
            const extraStatic = interference * 0.3 * (1 - maxGhostTuneFactor);
            const effectiveStatic = Math.min(1.0, Math.pow(staticPresence, 2) + extraStatic);

            staticGainNode.gain.setTargetAtTime(currentMasterVolume * effectiveStatic * 0.15, t, 0.05);
        }

        /* Heterodyne whistle */
        if (heterodyneGain && heterodyneOsc) {
            const activeCue = currentBand === 'am' && bestCueStrength > 0.01 && currentMasterVolume > 0;

            const ghostDuck = Math.max(0, 1 - (maxGhostTuneFactor / 0.9));
            const cueGain = activeCue
                ? currentMasterVolume * bestCueStrength * ghostDuck * 0.03
                : 0;

            const cueFreq = 850 + (bestCueDist / cueRadius) * 750;

            heterodyneGain.gain.setTargetAtTime(cueGain, t, 0.08);
            if (activeCue && ghostDuck > 0) {
                heterodyneOsc.frequency.setTargetAtTime(cueFreq, t, 0.06);
            }
        }

        /* Magic Eye affected by interference */
        const eyeFactor = maxGhostTuneFactor > 0
            ? maxTuneFactor
            : maxTuneFactor * (1 - interference * 0.2);

        document.dispatchEvent(new CustomEvent('radio-tuning', { detail: eyeFactor }));
        notifyLinkStatus();
    }

};
