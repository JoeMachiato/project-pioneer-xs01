class KesslerAudioEngine {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.reverbBus = null;
        this.humNode = null;
        this.muted = localStorage.getItem("kessler_audio_muted") === "true";
        this.briefingGain = null;
        this.briefingNodes = [];
        this.walkoutGain = null;
        this.walkoutNodes = [];
        this.engineState = null;
        this.lastThrottleNonZero = false;
    }

    init() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return false;
            this.ctx = new AudioCtx();

            const compressor = this.ctx.createDynamicsCompressor();
            compressor.threshold.value = -16;
            compressor.ratio.value = 6;

            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = this.muted ? 0.0 : 0.72;

            // STEREO-STYLE FEEDBACK DELAY BUS FOR WARM ANALOG SPACE
            const delay = this.ctx.createDelay(1.0);
            delay.delayTime.value = 0.28;
            const feedback = this.ctx.createGain();
            feedback.gain.value = 0.34;
            const dampFilter = this.ctx.createBiquadFilter();
            dampFilter.type = "lowpass";
            dampFilter.frequency.value = 2200;

            this.reverbBus = this.ctx.createGain();
            this.reverbBus.gain.value = 0.35;

            this.reverbBus.connect(delay);
            delay.connect(dampFilter);
            dampFilter.connect(feedback);
            feedback.connect(delay);
            dampFilter.connect(compressor);

            compressor.connect(this.masterGain);
            this.masterGain.connect(this.ctx.destination);
            this.dryBus = compressor;
        }

        if (this.ctx.state === "suspended") {
            this.ctx.resume();
        }
        return true;
    }

    toggleMute() {
        this.muted = !this.muted;
        localStorage.setItem("kessler_audio_muted", String(this.muted));

        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(this.muted ? 0.0 : 0.72, this.ctx.currentTime, 0.04);
        }

        [this.highAltAudioEl, this.lunarAudioEl].forEach((el) => {
            if (el) {
                el.volume = this.muted ? 0.0 : (Number(el.dataset.targetVol) || 0.65);
            }
        });

        return this.muted;
    }

    isMuted() {
        return this.muted;
    }

    // SMOOTH MASTER GAIN FADE-OUT BEFORE PAGE NAVIGATION TO PREVENT AUDIO CLICKS
    fadeOut(durationSec = 0.45) {
        if (!this.ctx || !this.masterGain || this.muted) return;
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    }

    // PHYSICAL POWER SWITCH RELAY + CRT FLYBACK WARM-UP + AMBIENT CHIME
    playPowerOn() {
        if (!this.init()) return;
        const now = this.ctx.currentTime;

        this.playNoiseBurst(now, 0.07, 420, 0.55);
        this.playTone(now, 95, 38, 0.14, "triangle", 0.5, false);

        const whine = this.ctx.createOscillator();
        const whineGain = this.ctx.createGain();
        whine.type = "sine";
        whine.frequency.setValueAtTime(11800, now + 0.06);
        whine.frequency.exponentialRampToValueAtTime(14800, now + 0.85);
        whineGain.gain.setValueAtTime(0.0001, now + 0.06);
        whineGain.gain.linearRampToValueAtTime(0.04, now + 0.25);
        whineGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
        whine.connect(whineGain);
        whineGain.connect(this.dryBus);
        whine.start(now + 0.06);
        whine.stop(now + 1.65);

        if (!this.humNode) {
            const hum = this.ctx.createOscillator();
            const humGain = this.ctx.createGain();
            hum.type = "sawtooth";
            hum.frequency.value = 55;
            const humFilter = this.ctx.createBiquadFilter();
            humFilter.type = "lowpass";
            humFilter.frequency.value = 110;
            humGain.gain.setValueAtTime(0.0001, now);
            humGain.gain.linearRampToValueAtTime(0.032, now + 1.2);
            hum.connect(humFilter);
            humFilter.connect(humGain);
            humGain.connect(this.dryBus);
            hum.start(now);
            this.humNode = hum;
        }

        [293.66, 440.0, 659.25].forEach((freq, idx) => {
            this.playBellNote(now + 0.35 + idx * 0.22, freq, 1.4, 0.14);
        });
    }

    playKeyClick() {
        if (!this.init()) return;
        const now = this.ctx.currentTime;
        this.playNoiseBurst(now, 0.018, 2600 + Math.random() * 600, 0.12);
        this.playTone(now, 1400 + Math.random() * 200, 500, 0.02, "square", 0.04, false);
    }

    playTelemetryTick(high = false) {
        if (!this.init()) return;
        const now = this.ctx.currentTime;
        this.playTone(now, high ? 1120 : 780, high ? 1120 : 780, 0.03, "square", 0.035, false);
    }

    playErrorBuzz() {
        if (!this.init()) return;
        const now = this.ctx.currentTime;
        this.playTone(now, 130, 110, 0.28, "sawtooth", 0.22, false);
        this.playTone(now + 0.04, 98, 92, 0.28, "square", 0.14, false);
    }

    // MECHANICAL CARD EJECT + DUAL-TONE SECURITY REJECTION ALARM
    playCardReject() {
        if (!this.init()) return;
        const now = this.ctx.currentTime;

        // MECHANICAL EJECTION CLUNK
        this.playNoiseBurst(now, 0.11, 520, 0.45);
        this.playTone(now, 190, 95, 0.12, "triangle", 0.25, false);

        // TWO HARSH DESCENDING SECURITY BUZZES
        [0.06, 0.34].forEach((offset, idx) => {
            const start = now + offset;
            const f1 = idx === 0 ? 220 : 165;
            const f2 = idx === 0 ? 185 : 110;
            this.playTone(start, f1, f2, 0.24, "sawtooth", 0.24, false);
            this.playTone(start, f1 * 0.5, f2 * 0.5, 0.24, "square", 0.16, false);
        });
    }

    // CINEMATIC TENSION-BUILDING SEQUENCE FOR ".START PROCEDURE"
    playBootSymphony() {
        if (!this.init()) return;
        const now = this.ctx.currentTime;

        this.playBellNote(now + 0.05, 293.66, 1.8, 0.16);
        this.playBellNote(now + 0.45, 349.23, 1.8, 0.15);
        this.playBellNote(now + 0.85, 440.00, 1.8, 0.16);

        const arpNotes = [
            146.83, 220.00, 293.66, 349.23,
            220.00, 293.66, 349.23, 440.00,
            293.66, 349.23, 440.00, 523.25,
            349.23, 440.00, 587.33, 659.25,
            440.00, 587.33, 659.25, 880.00,
            587.33, 698.46, 880.00, 1174.66
        ];

        let t = now + 1.15;
        arpNotes.forEach((freq, i) => {
            const stepDur = Math.max(0.055, 0.14 - i * 0.0036);
            const cutoff = 600 + i * 150;
            this.playFilteredSynthNote(t, freq, stepDur * 1.4, cutoff, 0.13);
            t += stepDur;
        });

        const sweepStart = t - 0.15;
        const sweepEnd = sweepStart + 0.95;
        const sweepOsc = this.ctx.createOscillator();
        const sweepFilter = this.ctx.createBiquadFilter();
        const sweepGain = this.ctx.createGain();

        sweepOsc.type = "sawtooth";
        sweepOsc.frequency.setValueAtTime(146.83, sweepStart);
        sweepOsc.frequency.exponentialRampToValueAtTime(587.33, sweepEnd);

        sweepFilter.type = "bandpass";
        sweepFilter.Q.value = 5.5;
        sweepFilter.frequency.setValueAtTime(300, sweepStart);
        sweepFilter.frequency.exponentialRampToValueAtTime(3600, sweepEnd);

        sweepGain.gain.setValueAtTime(0.001, sweepStart);
        sweepGain.gain.linearRampToValueAtTime(0.24, sweepEnd - 0.08);
        sweepGain.gain.exponentialRampToValueAtTime(0.001, sweepEnd + 0.15);

        sweepOsc.connect(sweepFilter);
        sweepFilter.connect(sweepGain);
        sweepGain.connect(this.dryBus);
        sweepGain.connect(this.reverbBus);
        sweepOsc.start(sweepStart);
        sweepOsc.stop(sweepEnd + 0.2);

        const climax = sweepEnd - 0.05;
        const chordFreqs = [73.42, 146.83, 220.00, 293.66, 369.99, 440.00, 659.25];
        chordFreqs.forEach((freq, idx) => {
            this.playWarmBrassVoice(climax, freq, 2.4, idx === 0 ? 0.22 : 0.11);
        });
    }

    playCardFeed() {
        if (!this.init()) return;
        const now = this.ctx.currentTime;
        this.playNoiseBurst(now, 0.14, 750, 0.32);
        this.playTone(now, 160, 210, 0.18, "sawtooth", 0.09, false);

        for (let i = 0; i < 14; i++) {
            const tickTime = now + 0.18 + i * 0.065;
            this.playNoiseBurst(tickTime, 0.015, 2200 + (i % 3) * 500, 0.14);
            this.playTone(tickTime, 620 + (i % 5) * 140, 620 + (i % 5) * 140, 0.035, "triangle", 0.07, true);
        }
    }

    playAccessGranted() {
        if (!this.init()) return;
        const now = this.ctx.currentTime;
        [293.66, 369.99, 440.00, 587.33].forEach((freq, idx) => {
            this.playWarmBrassVoice(now + idx * 0.055, freq, 1.45, 0.11);
        });
    }

    // DARK ANALOG BRASS & DRIVING SYNTH BRIEFING THEME (C MINOR)
    playPilotBriefingTheme(isOverride = false) {
        if (!this.init()) return;
        this.stopBriefingTheme(0.05);

        const now = this.ctx.currentTime;
        const bus = this.ctx.createGain();
        bus.gain.setValueAtTime(0.0001, now);
        bus.gain.linearRampToValueAtTime(0.9, now + 0.15);
        bus.connect(this.dryBus);
        bus.connect(this.reverbBus);
        this.briefingGain = bus;

        const registerNode = (node) => {
            this.briefingNodes.push(node);
            return node;
        };

        const playHeavyBrass = (start, freq, dur, vol, cutoffPeak = 1450) => {
            [-8, 0, 8].forEach((detune, idx) => {
                const osc = registerNode(this.ctx.createOscillator());
                const filter = this.ctx.createBiquadFilter();
                const gain = this.ctx.createGain();

                osc.type = idx === 1 ? "square" : "sawtooth";
                osc.frequency.setValueAtTime(freq, start);
                osc.detune.value = detune;

                filter.type = "lowpass";
                filter.Q.value = 3.2;
                filter.frequency.setValueAtTime(160, start);
                filter.frequency.exponentialRampToValueAtTime(cutoffPeak, start + Math.min(0.6, dur * 0.45));
                filter.frequency.exponentialRampToValueAtTime(340, start + dur);

                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.linearRampToValueAtTime(vol / 3, start + 0.12);
                gain.gain.setValueAtTime((vol / 3) * 0.85, start + dur * 0.72);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

                osc.connect(filter);
                filter.connect(gain);
                gain.connect(bus);

                osc.start(start);
                osc.stop(start + dur + 0.08);
            });
        };

        const playLeadNote = (start, freq, dur, vol, slideFrom = null) => {
            const osc = registerNode(this.ctx.createOscillator());
            const sub = registerNode(this.ctx.createOscillator());
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();

            osc.type = "sawtooth";
            sub.type = "triangle";
            if (slideFrom) {
                osc.frequency.setValueAtTime(slideFrom, start);
                osc.frequency.exponentialRampToValueAtTime(freq, start + 0.09);
            } else {
                osc.frequency.setValueAtTime(freq, start);
            }
            sub.frequency.setValueAtTime(freq * 0.5, start);

            filter.type = "lowpass";
            filter.Q.value = 4.0;
            filter.frequency.setValueAtTime(520, start);
            filter.frequency.exponentialRampToValueAtTime(2400, start + 0.14);
            filter.frequency.exponentialRampToValueAtTime(880, start + dur);

            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.linearRampToValueAtTime(vol, start + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

            osc.connect(filter);
            sub.connect(filter);
            filter.connect(gain);
            gain.connect(bus);

            osc.start(start);
            sub.start(start);
            osc.stop(start + dur + 0.06);
            sub.stop(start + dur + 0.06);
        };

        const playBassPulse = (start, freq, dur, vol) => {
            const osc = registerNode(this.ctx.createOscillator());
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();

            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(freq, start);

            filter.type = "lowpass";
            filter.Q.value = 2.4;
            filter.frequency.setValueAtTime(480, start);
            filter.frequency.exponentialRampToValueAtTime(140, start + dur);

            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.linearRampToValueAtTime(vol, start + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(bus);

            osc.start(start);
            osc.stop(start + dur + 0.04);
        };

        // PHASE 1: OMINOUS LOW ANALOG HORN SWELL (0.0s - 2.3s)
        const rootScale = isOverride ? 0.9438 : 1.0; // SLIGHTLY DARKER HALF-STEP SHIFT ON OVERRIDE
        playHeavyBrass(now + 0.05, 65.41 * rootScale, 2.3, 0.34, 920);   // C2
        playHeavyBrass(now + 0.20, 130.81 * rootScale, 2.1, 0.24, 1180); // C3
        playHeavyBrass(now + 0.65, 196.00 * rootScale, 1.7, 0.16, 1320); // G3

        // PHASE 2: HEAVY STEPPING ANALOG MOTIF (2.3s - 5.1s)
        const introMotif = [
            { t: 2.30, f: 261.63, d: 0.45, slide: 233.08 }, // C4
            { t: 2.80, f: 311.13, d: 0.42, slide: null },   // Eb4
            { t: 3.28, f: 293.66, d: 0.38, slide: null },   // D4
            { t: 3.72, f: 261.63, d: 0.55, slide: null },   // C4
            { t: 4.35, f: 196.00, d: 0.72, slide: 233.08 }  // G3
        ];
        introMotif.forEach((n) => {
            playLeadNote(now + n.t, n.f * rootScale, n.d, 0.14, n.slide ? n.slide * rootScale : null);
        });
        playHeavyBrass(now + 2.30, 65.41 * rootScale, 2.7, 0.28, 760);

        // PHASE 3: DRIVING CINEMATIC PROGRESSION (5.1s - 12.2s)
        const bars = [
            { bass: 65.41, chord: [130.81, 155.56, 196.00], lead: [311.13, 349.23, 392.00, 311.13] }, // Cm
            { bass: 51.91, chord: [103.83, 130.81, 155.56], lead: [392.00, 349.23, 311.13, 261.63] }, // Ab
            { bass: 58.27, chord: [116.54, 146.83, 174.61], lead: [293.66, 349.23, 392.00, 466.16] }, // Bb
            { bass: 49.00, chord: [123.47, 146.83, 196.00], lead: [392.00, 349.23, 293.66, 246.94] }  // G
        ];

        const barDur = 1.6;
        bars.forEach((bar, barIdx) => {
            const barStart = now + 5.1 + barIdx * barDur;

            // PULSING 8TH-NOTE ANALOG BASSLINE
            for (let step = 0; step < 8; step++) {
                const stepTime = barStart + step * (barDur / 8);
                const octaveJump = step % 2 === 1 ? 2.0 : 1.0;
                playBassPulse(stepTime, bar.bass * octaveJump * rootScale, 0.18, 0.22);
            }

            // LAYERED SYNTH BRASS CHORD PAD
            bar.chord.forEach((freq) => {
                playHeavyBrass(barStart, freq * rootScale, barDur * 0.96, 0.14, 1750);
            });

            // HEROIC MELODIC HOOK ON QUARTER BEATS
            bar.lead.forEach((freq, beatIdx) => {
                playLeadNote(barStart + beatIdx * (barDur / 4), freq * rootScale, 0.36, 0.12);
            });
        });

        // FINAL SUSTAINED LAUNCH-READY RESOLUTION CHORD (11.5s - 14.2s)
        const finale = now + 5.1 + bars.length * barDur;
        [65.41, 130.81, 196.00, 261.63, 311.13, 392.00].forEach((freq, idx) => {
            playHeavyBrass(finale, freq * rootScale, 2.7, idx === 0 ? 0.28 : 0.13, 2200);
        });
    }

    stopBriefingTheme(fadeSec = 0.4) {
        if (!this.ctx || !this.briefingGain) return;
        const now = this.ctx.currentTime;
        const gainNode = this.briefingGain;
        const nodesToStop = this.briefingNodes;
        this.briefingGain = null;
        this.briefingNodes = [];

        try {
            gainNode.gain.cancelScheduledValues(now);
            gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value), now);
            gainNode.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
        } catch {
            // IGNORE ALREADY-DISPOSED AUDIO PARAM
        }

        setTimeout(() => {
            nodesToStop.forEach((n) => {
                try { n.stop(); } catch {}
            });
        }, Math.ceil(fadeSec * 1000) + 60);
    }

    playEkgBeep(stressed = false) {
        if (!this.init()) return;
        const now = this.ctx.currentTime;
        this.playTone(now, stressed ? 1180 : 940, stressed ? 1180 : 940, 0.045, "sine", 0.045, false);
    }

    playGoCheckTone(isOverrideWarning = false) {
        if (!this.init()) return;
        const now = this.ctx.currentTime;
        if (isOverrideWarning) {
            this.playTone(now, 240, 180, 0.22, "sawtooth", 0.2, false);
            this.playTone(now + 0.14, 180, 140, 0.22, "square", 0.16, false);
        } else {
            this.playTone(now, 880, 880, 0.06, "triangle", 0.11, true);
            this.playTone(now + 0.07, 1318.5, 1318.5, 0.1, "triangle", 0.11, true);
        }
    }

    createDistortionCurve(amount = 45) {
        const samples = 44100;
        const curve = new Float32Array(samples);
        const deg = Math.PI / 180;
        for (let i = 0; i < samples; i++) {
            const x = (i * 2) / samples - 1;
            curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
        }
        return curve;
    }

    // SHARED TOP GUN WALKOUT INTRO (0.0-4.5s) -> BRANCHING GO ANTHEM OR NO-GO TRAGIC OSTINATO (4.5s+)
    playWalkoutSequence(isOverride = false) {
        if (!this.init()) return;
        this.stopWalkoutAudio(0.05);

        const now = this.ctx.currentTime;
        const bus = this.ctx.createGain();
        bus.gain.setValueAtTime(0.0001, now);
        bus.gain.linearRampToValueAtTime(0.95, now + 0.12);
        bus.connect(this.dryBus);
        bus.connect(this.reverbBus);
        this.walkoutGain = bus;

        const reg = (node) => {
            this.walkoutNodes.push(node);
            return node;
        };

        // HELPER: NOISE BURST ROUTED TO WALKOUT BUS
        const busNoise = (start, dur, filterType, freq, q, vol, endFreq = null) => {
            const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
            const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

            const src = reg(this.ctx.createBufferSource());
            src.buffer = buf;

            const flt = this.ctx.createBiquadFilter();
            flt.type = filterType;
            flt.Q.value = q;
            flt.frequency.setValueAtTime(freq, start);
            if (endFreq) flt.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + dur);

            const g = this.ctx.createGain();
            g.gain.setValueAtTime(0.0001, start);
            g.gain.linearRampToValueAtTime(vol, start + Math.min(0.04, dur * 0.2));
            g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

            src.connect(flt);
            flt.connect(g);
            g.connect(bus);
            src.start(start);
            src.stop(start + dur + 0.03);
        };

        // === PHASE 1: SHARED TENSE WALKOUT INTRO (0.0s - 4.5s) ===
        // LOW NEUTRAL SUB-DRONE BUILDING ANTICIPATION
        [55.0, 110.0].forEach((freq, idx) => {
            const osc = reg(this.ctx.createOscillator());
            const flt = this.ctx.createBiquadFilter();
            const g = this.ctx.createGain();
            osc.type = idx === 0 ? "triangle" : "sawtooth";
            osc.frequency.setValueAtTime(freq, now);
            flt.type = "lowpass";
            flt.frequency.setValueAtTime(140, now);
            flt.frequency.exponentialRampToValueAtTime(620, now + 4.45);
            g.gain.setValueAtTime(0.0001, now);
            g.gain.linearRampToValueAtTime(idx === 0 ? 0.24 : 0.11, now + 0.8);
            g.gain.linearRampToValueAtTime(idx === 0 ? 0.30 : 0.18, now + 4.45);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 4.65);

            osc.connect(flt);
            flt.connect(g);
            g.connect(bus);
            osc.start(now);
            osc.stop(now + 4.7);
        });

        // HEAVY BOOT FOOTSTEPS ON CONCRETE WALKWAY (7 STEPS)
        for (let s = 0; s < 7; s++) {
            const st = now + 0.28 + s * 0.58;
            const thump = reg(this.ctx.createOscillator());
            const tg = this.ctx.createGain();
            thump.type = "sine";
            thump.frequency.setValueAtTime(92, st);
            thump.frequency.exponentialRampToValueAtTime(34, st + 0.13);
            tg.gain.setValueAtTime(0.28, st);
            tg.gain.exponentialRampToValueAtTime(0.0001, st + 0.15);
            thump.connect(tg);
            tg.connect(bus);
            thump.start(st);
            thump.stop(st + 0.17);

            // CONCRETE GRAVEL CRUNCH
            busNoise(st + 0.01, 0.07, "bandpass", 1150 + (s % 2) * 260, 1.4, 0.12);
        }

        // MUFFLED PRESSURIZED HELMET BREATHING (2 CYCLES)
        [1.05, 2.75].forEach((bt) => {
            busNoise(now + bt, 0.55, "bandpass", 520, 2.8, 0.09, 780);
            busNoise(now + bt + 0.62, 0.68, "bandpass", 640, 2.4, 0.075, 360);
        });

        // === TURNPOINT AT 4.50s: 16MM FILM SHUTTER SNAP + CINEMATIC SUB DROP ===
        const cut = now + 4.50;
        busNoise(cut - 0.02, 0.08, "highpass", 1800, 1.2, 0.38);
        const drop = reg(this.ctx.createOscillator());
        const dropG = this.ctx.createGain();
        drop.type = "sine";
        drop.frequency.setValueAtTime(isOverride ? 115 : 130, cut);
        drop.frequency.exponentialRampToValueAtTime(28, cut + 0.75);
        dropG.gain.setValueAtTime(0.45, cut);
        dropG.gain.exponentialRampToValueAtTime(0.0001, cut + 0.85);
        drop.connect(dropG);
        dropG.connect(bus);
        drop.start(cut);
        drop.stop(cut + 0.9);

        if (!isOverride) {
            // === BRANCH A: GO — HEROIC GUITAR ANTHEM + WARM ANALOG PADS + PUNCHY DRUMS ===
            const beat = 0.54; // ~111 BPM
            const distCurve = this.createDistortionCurve(55);

            const playPadChord = (start, freqs, dur, vol) => {
                freqs.forEach((f) => {
                    [-5, 5].forEach((det) => {
                        const osc = reg(this.ctx.createOscillator());
                        const flt = this.ctx.createBiquadFilter();
                        const g = this.ctx.createGain();
                        osc.type = "sawtooth";
                        osc.frequency.setValueAtTime(f, start);
                        osc.detune.value = det;
                        flt.type = "lowpass";
                        flt.frequency.setValueAtTime(600, start);
                        flt.frequency.exponentialRampToValueAtTime(1950, start + 0.45);
                        flt.frequency.exponentialRampToValueAtTime(1100, start + dur);
                        g.gain.setValueAtTime(0.0001, start);
                        g.gain.linearRampToValueAtTime(vol, start + 0.18);
                        g.gain.setValueAtTime(vol * 0.85, start + dur * 0.75);
                        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
                        osc.connect(flt);
                        flt.connect(g);
                        g.connect(bus);
                        osc.start(start);
                        osc.stop(start + dur + 0.08);
                    });
                });
            };

            const playGuitarLead = (start, freq, dur, vol, slideFrom = null) => {
                const osc = reg(this.ctx.createOscillator());
                const shaper = this.ctx.createWaveShaper();
                const cab = this.ctx.createBiquadFilter();
                const lfo = reg(this.ctx.createOscillator());
                const lfoG = this.ctx.createGain();
                const g = this.ctx.createGain();

                osc.type = "sawtooth";
                if (slideFrom) {
                    osc.frequency.setValueAtTime(slideFrom, start);
                    osc.frequency.exponentialRampToValueAtTime(freq, start + 0.08);
                } else {
                    osc.frequency.setValueAtTime(freq, start);
                }

                // SINGING GUITAR VIBRATO
                lfo.frequency.value = 5.4;
                lfoG.gain.setValueAtTime(0, start);
                lfoG.gain.linearRampToValueAtTime(freq * 0.011, start + 0.25);
                lfo.connect(lfoG);
                lfoG.connect(osc.frequency);

                shaper.curve = distCurve;
                shaper.oversample = "2x";

                cab.type = "bandpass";
                cab.frequency.value = 1450;
                cab.Q.value = 0.85;

                g.gain.setValueAtTime(0.0001, start);
                g.gain.linearRampToValueAtTime(vol, start + 0.035);
                g.gain.setValueAtTime(vol * 0.82, start + dur * 0.7);
                g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

                osc.connect(shaper);
                shaper.connect(cab);
                cab.connect(g);
                g.connect(bus);

                osc.start(start);
                lfo.start(start);
                osc.stop(start + dur + 0.06);
                lfo.stop(start + dur + 0.06);
            };

            const playKick = (start) => {
                const o = reg(this.ctx.createOscillator());
                const g = this.ctx.createGain();
                o.type = "sine";
                o.frequency.setValueAtTime(140, start);
                o.frequency.exponentialRampToValueAtTime(42, start + 0.14);
                g.gain.setValueAtTime(0.38, start);
                g.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
                o.connect(g);
                g.connect(bus);
                o.start(start);
                o.stop(start + 0.24);
            };

            const playSnare = (start) => {
                busNoise(start, 0.22, "bandpass", 1500, 0.9, 0.22, 900);
                const o = reg(this.ctx.createOscillator());
                const g = this.ctx.createGain();
                o.type = "triangle";
                o.frequency.setValueAtTime(210, start);
                o.frequency.exponentialRampToValueAtTime(110, start + 0.09);
                g.gain.setValueAtTime(0.18, start);
                g.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
                o.connect(g);
                g.connect(bus);
                o.start(start);
                o.stop(start + 0.12);
            };

            // 6 BARS OF UPLIFTING HEROIC ANTHEM (Am -> F -> C -> G -> F -> G -> Am)
            const chords = [
                { b: 0, dur: 4, bass: 110.0, notes: [220.0, 261.63, 329.63] },  // Am
                { b: 4, dur: 4, bass: 87.31, notes: [174.61, 220.0, 261.63] },  // F
                { b: 8, dur: 4, bass: 130.81, notes: [261.63, 329.63, 392.0] }, // C
                { b: 12, dur: 4, bass: 98.0, notes: [196.0, 246.94, 293.66] },  // G
                { b: 16, dur: 4, bass: 87.31, notes: [174.61, 261.63, 329.63] },// Fmaj7
                { b: 20, dur: 4, bass: 110.0, notes: [220.0, 329.63, 440.0] }   // Am5
            ];

            chords.forEach((ch) => {
                const start = cut + ch.b * beat;
                const dur = ch.dur * beat;
                playPadChord(start, ch.notes, dur * 1.04, 0.065);
                // DRIVING 8TH-NOTE ROCK BASS
                for (let e = 0; e < ch.dur * 2; e++) {
                    const bt = start + e * (beat / 2);
                    const bo = reg(this.ctx.createOscillator());
                    const bf = this.ctx.createBiquadFilter();
                    const bg = this.ctx.createGain();
                    bo.type = "sawtooth";
                    bo.frequency.setValueAtTime(ch.bass, bt);
                    bf.type = "lowpass";
                    bf.frequency.value = 380;
                    bg.gain.setValueAtTime(0.18, bt);
                    bg.gain.exponentialRampToValueAtTime(0.001, bt + beat * 0.45);
                    bo.connect(bf);
                    bf.connect(bg);
                    bg.connect(bus);
                    bo.start(bt);
                    bo.stop(bt + beat * 0.48);
                }
            });

            // DRUM GROOVE ACROSS 24 BEATS
            for (let b = 0; b < 24; b++) {
                const bt = cut + b * beat;
                if (b % 4 === 0 || b % 4 === 2) playKick(bt);
                if (b % 4 === 1 || b % 4 === 3) playSnare(bt);
                busNoise(bt, 0.04, "highpass", 7200, 1.0, 0.04);
                busNoise(bt + beat * 0.5, 0.035, "highpass", 7200, 1.0, 0.03);
            }

            // SOARING HEROIC GUITAR MELODY
            const melody = [
                { b: 0.0, d: 1.8, f: 659.25, sl: 587.33 }, // E5
                { b: 2.0, d: 0.9, f: 587.33 },             // D5
                { b: 3.0, d: 0.9, f: 523.25 },             // C5
                { b: 4.0, d: 2.4, f: 440.00, sl: 493.88 }, // A4
                { b: 6.5, d: 1.3, f: 523.25 },             // C5
                { b: 8.0, d: 1.8, f: 783.99, sl: 659.25 }, // G5
                { b: 10.0, d: 1.8, f: 659.25 },            // E5
                { b: 12.0, d: 2.8, f: 587.33 },            // D5
                { b: 15.0, d: 0.9, f: 659.25 },            // E5
                { b: 16.0, d: 1.9, f: 880.00, sl: 783.99 },// A5 CLIMAX
                { b: 18.0, d: 1.8, f: 783.99 },            // G5
                { b: 20.0, d: 4.0, f: 659.25 }             // E5 SUSTAIN
            ];
            melody.forEach((m) => {
                playGuitarLead(cut + m.b * beat, m.f, m.d * beat, 0.145, m.sl || null);
            });
        } else {
            // === BRANCH B: NO-GO — RELENTLESS TRAGIC OSTINATO & MASSIVE OMINOUS BRASS ===
            // SHARP METALLIC SKULL REVEAL STING + STATIC GLITCH
            busNoise(cut + 0.02, 0.35, "bandpass", 2800, 4.0, 0.24, 900);
            [311.13, 329.63].forEach((f) => {
                const stOsc = reg(this.ctx.createOscillator());
                const stG = this.ctx.createGain();
                stOsc.type = "sawtooth";
                stOsc.frequency.setValueAtTime(f, cut + 0.03);
                stG.gain.setValueAtTime(0.11, cut + 0.03);
                stG.gain.exponentialRampToValueAtTime(0.0001, cut + 1.4);
                stOsc.connect(stG);
                stG.connect(bus);
                stOsc.start(cut + 0.03);
                stOsc.stop(cut + 1.45);
            });

            const playDarkBrass = (start, freqs, dur, vol, peakCutoff = 1400) => {
                freqs.forEach((f) => {
                    [-9, 0, 9].forEach((det, idx) => {
                        const o = reg(this.ctx.createOscillator());
                        const flt = this.ctx.createBiquadFilter();
                        const g = this.ctx.createGain();
                        o.type = idx === 1 ? "square" : "sawtooth";
                        o.frequency.setValueAtTime(f, start);
                        o.detune.value = det;

                        flt.type = "lowpass";
                        flt.Q.value = 2.8;
                        flt.frequency.setValueAtTime(140, start);
                        flt.frequency.exponentialRampToValueAtTime(peakCutoff, start + dur * 0.45);
                        flt.frequency.exponentialRampToValueAtTime(320, start + dur);

                        g.gain.setValueAtTime(0.0001, start);
                        g.gain.linearRampToValueAtTime(vol / 3, start + 0.18);
                        g.gain.setValueAtTime((vol / 3) * 0.85, start + dur * 0.72);
                        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

                        o.connect(flt);
                        flt.connect(g);
                        g.connect(bus);
                        o.start(start);
                        o.stop(start + dur + 0.08);
                    });
                });
            };

            // RELENTLESS 16TH-NOTE MINOR STRING/HARPSICHORD OSTINATO (D MINOR)
            const ostPattern = [
                146.83, 174.61, 220.00, 233.08, 220.00, 174.61, 146.83, 220.00, // Dm
                116.54, 146.83, 174.61, 220.00, 174.61, 146.83, 116.54, 174.61, // Bb
                98.00,  146.83, 174.61, 196.00, 174.61, 146.83, 98.00,  146.83, // Gm
                110.00, 138.59, 164.81, 220.00, 233.08, 220.00, 164.81, 138.59  // A7b9
            ];
            const stepDur = 0.165;
            for (let rep = 0; rep < 2; rep++) {
                ostPattern.forEach((freq, i) => {
                    const st = cut + (rep * ostPattern.length + i) * stepDur;
                    const o = reg(this.ctx.createOscillator());
                    const flt = this.ctx.createBiquadFilter();
                    const g = this.ctx.createGain();
                    o.type = "sawtooth";
                    o.frequency.setValueAtTime(freq, st);

                    const tension = (rep * ostPattern.length + i) / (ostPattern.length * 2);
                    flt.type = "lowpass";
                    flt.Q.value = 3.5;
                    flt.frequency.setValueAtTime(750 + tension * 2200, st);
                    flt.frequency.exponentialRampToValueAtTime(280, st + stepDur * 0.9);

                    g.gain.setValueAtTime(0.0001, st);
                    g.gain.linearRampToValueAtTime(0.11 + tension * 0.06, st + 0.012);
                    g.gain.exponentialRampToValueAtTime(0.0001, st + stepDur * 0.92);

                    o.connect(flt);
                    flt.connect(g);
                    g.connect(bus);
                    o.start(st);
                    o.stop(st + stepDur);
                });
            }

            // OMINOUS ORCHESTRAL BRASS SWELLS & TRAGIC HIGH STRINGS
            const barLen = stepDur * 8; // 1.32s per bar
            const brassBars = [
                { idx: 0, freqs: [73.42, 146.83, 220.0], top: 440.0 },    // Dm
                { idx: 1, freqs: [58.27, 116.54, 174.61], top: 466.16 },  // Bb
                { idx: 2, freqs: [49.00, 98.00, 174.61], top: 392.00 },   // Gm
                { idx: 3, freqs: [55.00, 110.00, 164.81], top: 349.23 },  // A
                { idx: 4, freqs: [73.42, 146.83, 293.66], top: 587.33 },  // Dm OCTAVE UP
                { idx: 5, freqs: [58.27, 116.54, 233.08], top: 523.25 },  // Bb
                { idx: 6, freqs: [49.00, 146.83, 233.08], top: 466.16 },  // Gm
                { idx: 7, freqs: [55.00, 138.59, 220.00], top: 440.00 }   // A7 FINAL TENSION
            ];
            brassBars.forEach((b) => {
                const start = cut + b.idx * barLen;
                const intensity = 0.20 + (b.idx / 8) * 0.14;
                playDarkBrass(start, b.freqs, barLen * 0.98, intensity, 1100 + b.idx * 160);
                // TRAGIC SOARING VIOLIN/BRASS COUNTER-MELODY
                playDarkBrass(start + 0.08, [b.top], barLen * 0.92, 0.13, 2400);
            });
        }
    }

    stopWalkoutAudio(fadeSec = 0.6) {
        if (!this.ctx || !this.walkoutGain) return;
        const now = this.ctx.currentTime;
        const gainNode = this.walkoutGain;
        const nodesToStop = this.walkoutNodes;
        this.walkoutGain = null;
        this.walkoutNodes = [];

        try {
            gainNode.gain.cancelScheduledValues(now);
            gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value), now);
            gainNode.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
        } catch {
            // IGNORE
        }

        setTimeout(() => {
            nodesToStop.forEach((n) => {
                try { n.stop(); } catch {}
            });
        }, Math.ceil(fadeSec * 1000) + 60);
    }

    // MASSIVE ROCKET EXPLOSION + 16MM STATIC BREAK + BIOMEDICAL FLATLINE ON OVERRIDE FAILURE
    playExplosionAndSignalLoss(isOverride = false) {
        if (!this.init()) return;
        this.stopWalkoutAudio(0.15);
        const now = this.ctx.currentTime;

        // DEEP CONCUSSIVE DETONATION BOOM
        this.playTone(now, 115, 22, 1.35, "sawtooth", 0.55, false);
        this.playTone(now, 75, 18, 1.55, "sine", 0.65, false);
        this.playNoiseBurst(now, 1.65, 280, 0.62);
        this.playNoiseBurst(now + 0.08, 1.2, 920, 0.34);

        // FILM STATIC BURST + MEDICAL FLATLINE FOR CREW LOSS UNDER OVERRIDE
        if (isOverride) {
            this.playNoiseBurst(now + 0.45, 0.65, 3200, 0.24);
            this.playTone(now + 0.85, 980, 980, 2.4, "sine", 0.11, true);
        }
    }

    // PRE-LAUNCH WARMUP: LOX VENTING, VALVE CLUNKS & RISING TURBOPUMP WHINE (T-3 -> T-0)
    playPreLaunchWarmup() {
        if (!this.init()) return;
        const now = this.ctx.currentTime;

        // CRYOGENIC LOX VENT HISS
        this.playNoiseBurst(now, 2.25, 2600, 0.075);

        // HEAVY PNEUMATIC VALVE CLUNKS AT T-2.2s AND T-1.1s
        [0.05, 1.15, 1.85].forEach((offset) => {
            this.playTone(now + offset, 150, 48, 0.12, "triangle", 0.24, false);
            this.playNoiseBurst(now + offset, 0.06, 820, 0.14);
        });

        // TURBOPUMP SPOOL-UP WHINE (160 Hz -> 940 Hz)
        const pumpOsc = this.ctx.createOscillator();
        const pumpSub = this.ctx.createOscillator();
        const pumpFilter = this.ctx.createBiquadFilter();
        const pumpGain = this.ctx.createGain();

        pumpOsc.type = "sawtooth";
        pumpSub.type = "triangle";
        pumpOsc.frequency.setValueAtTime(160, now + 0.35);
        pumpOsc.frequency.exponentialRampToValueAtTime(940, now + 2.25);
        pumpSub.frequency.setValueAtTime(80, now + 0.35);
        pumpSub.frequency.exponentialRampToValueAtTime(240, now + 2.25);

        pumpFilter.type = "bandpass";
        pumpFilter.frequency.setValueAtTime(420, now + 0.35);
        pumpFilter.frequency.exponentialRampToValueAtTime(1400, now + 2.25);
        pumpFilter.Q.value = 2.6;

        pumpGain.gain.setValueAtTime(0.0001, now + 0.35);
        pumpGain.gain.exponentialRampToValueAtTime(0.11, now + 2.15);
        pumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.45);

        pumpOsc.connect(pumpFilter);
        pumpSub.connect(pumpFilter);
        pumpFilter.connect(pumpGain);
        pumpGain.connect(this.dryBus);

        pumpOsc.start(now + 0.35);
        pumpSub.start(now + 0.35);
        pumpOsc.stop(now + 2.5);
        pumpSub.stop(now + 2.5);

        // DEEP IGNITION CHAMBER RUMBLE SWELL JUST BEFORE LIFTOFF
        const rumble = this.ctx.createOscillator();
        const rGain = this.ctx.createGain();
        rumble.type = "sawtooth";
        rumble.frequency.setValueAtTime(42, now + 1.4);
        rumble.frequency.linearRampToValueAtTime(64, now + 2.3);
        rGain.gain.setValueAtTime(0.0001, now + 1.4);
        rGain.gain.linearRampToValueAtTime(0.22, now + 2.25);
        rGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.55);
        rumble.connect(rGain);
        rGain.connect(this.dryBus);
        rumble.start(now + 1.4);
        rumble.stop(now + 2.6);
    }

    // CONTINUOUS REAL-TIME ROCKET ENGINE SYNTH (THROTTLE + CRACKLE + MAX-Q + VACUUM SILENCE)
    startRocketEngine() {
        if (!this.init()) return;
        if (this.engineState) return;

        const now = this.ctx.currentTime;

        // 2-SECOND LOOPING PINK-WEIGHTED NOISE BUFFER
        const len = this.ctx.sampleRate * 2;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.950 * b2 + white * 0.048;
            data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 2.2));
        }

        // LAYER 1: ATMOSPHERIC ROAR & SHOCKWAVE CRACKLE (FADES TO ZERO IN VACUUM)
        const roarSrc = this.ctx.createBufferSource();
        roarSrc.buffer = buf;
        roarSrc.loop = true;

        const shaper = this.ctx.createWaveShaper();
        shaper.curve = this.createDistortionCurve(28);

        const roarFilter = this.ctx.createBiquadFilter();
        roarFilter.type = "lowpass";
        roarFilter.frequency.setValueAtTime(420, now);
        roarFilter.Q.value = 1.1;

        const roarGain = this.ctx.createGain();
        roarGain.gain.setValueAtTime(0.0001, now);

        roarSrc.connect(shaper);
        shaper.connect(roarFilter);
        roarFilter.connect(roarGain);
        roarGain.connect(this.dryBus);

        // LAYER 2: HULL-CONDUCTED SUB-BASS VIBRATION (REMAINS AUDIBLE EVEN IN VACUUM)
        const hullOsc = this.ctx.createOscillator();
        hullOsc.type = "triangle";
        hullOsc.frequency.setValueAtTime(46, now);

        const hullFilter = this.ctx.createBiquadFilter();
        hullFilter.type = "lowpass";
        hullFilter.frequency.setValueAtTime(110, now);

        const hullGain = this.ctx.createGain();
        hullGain.gain.setValueAtTime(0.0001, now);

        hullOsc.connect(hullFilter);
        hullFilter.connect(hullGain);
        hullGain.connect(this.dryBus);

        // LAYER 3: AERODYNAMIC MAX-Q BUFFETING WIND
        const windSrc = this.ctx.createBufferSource();
        windSrc.buffer = buf;
        windSrc.loop = true;

        const windFilter = this.ctx.createBiquadFilter();
        windFilter.type = "bandpass";
        windFilter.frequency.setValueAtTime(360, now);
        windFilter.Q.value = 1.8;

        const windGain = this.ctx.createGain();
        windGain.gain.setValueAtTime(0.0001, now);

        windSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(this.dryBus);

        roarSrc.start(now);
        hullOsc.start(now);
        windSrc.start(now);

        this.engineState = {
            roarSrc, roarFilter, roarGain,
            hullOsc, hullGain,
            windSrc, windFilter, windGain
        };
        this.lastThrottleNonZero = true;
    }

    updateRocketEngine(throttlePct, altitudeM, dynamicPressureKpa, maxQLimitKpa) {
        if (!this.engineState || !this.ctx) return;

        const now = this.ctx.currentTime;
        const thr = Math.max(0, Math.min(1, (Number(throttlePct) || 0) / 100));
        const alt = Math.max(0, Number(altitudeM) || 0);
        const qRatio = Math.max(0, Math.min(1.3, (Number(dynamicPressureKpa) || 0) / Math.max(1, Number(maxQLimitKpa) || 48)));

        // MECO CUTOFF THUMP WHEN ENGINE SHUTS DOWN MID-FLIGHT
        if (this.lastThrottleNonZero && thr < 0.02) {
            this.playTone(now, 95, 32, 0.24, "sine", 0.2, false);
        }
        this.lastThrottleNonZero = thr >= 0.02;

        // ATMOSPHERIC SOUND TRANSMISSION FADES SMOOTHLY INTO VACUUM SILENCE (~0-55km)
        const airTransmission = Math.exp(-alt / 16000);
        const padTrenchBoost = alt < 220 ? (1.0 + (1 - alt / 220) * 0.45) : 1.0;

        const targetRoarGain = Math.max(0.0001, thr * 0.34 * airTransmission * padTrenchBoost);
        const targetRoarFreq = 180 + thr * 680 * airTransmission + (alt < 200 ? 320 : 0);

        // HULL RUMBLE REMAINS SUBTLY AUDIBLE THROUGH STRUCTURE EVEN IN SPACE
        const targetHullGain = Math.max(0.0001, thr * (0.14 + 0.07 * (1 - airTransmission)));
        const targetHullFreq = 38 + thr * 22;

        // MAX-Q AERODYNAMIC BUFFETING
        const windIntensity = qRatio > 0.3 ? Math.min(1, (qRatio - 0.3) / 0.7) : 0;
        const targetWindGain = Math.max(0.0001, windIntensity * 0.24 * airTransmission);
        const targetWindFreq = 260 + windIntensity * 540;

        this.engineState.roarGain.gain.setTargetAtTime(targetRoarGain, now, 0.08);
        this.engineState.roarFilter.frequency.setTargetAtTime(targetRoarFreq, now, 0.08);
        this.engineState.hullGain.gain.setTargetAtTime(targetHullGain, now, 0.08);
        this.engineState.hullOsc.frequency.setTargetAtTime(targetHullFreq, now, 0.08);
        this.engineState.windGain.gain.setTargetAtTime(targetWindGain, now, 0.1);
        this.engineState.windFilter.frequency.setTargetAtTime(targetWindFreq, now, 0.1);
    }

    stopRocketEngine(fadeSec = 0.35) {
        if (!this.engineState || !this.ctx) return;
        const now = this.ctx.currentTime;
        const es = this.engineState;
        this.engineState = null;

        [es.roarGain, es.hullGain, es.windGain].forEach((g) => {
            try {
                g.gain.cancelScheduledValues(now);
                g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
                g.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
            } catch {}
        });

        setTimeout(() => {
            [es.roarSrc, es.hullOsc, es.windSrc].forEach((src) => {
                try { src.stop(); } catch {}
            });
        }, Math.ceil(fadeSec * 1000) + 60);
    }

    // HYBRID AUDIO LOADER WITH OPTIONAL SMOOTH FADE-IN
    tryPlayCustomTrack(url, slotName, { volume = 0.65, loop = false, fadeInSec = 0, onFallback } = {}) {
        const fallback = () => {
            if (typeof onFallback === "function") onFallback();
        };

        fetch(url, { method: "HEAD" })
            .then((res) => {
                const ct = (res.headers.get("content-type") || "").toLowerCase();
                if (!res.ok || (!ct.startsWith("audio/") && !ct.includes("octet-stream"))) {
                    fallback();
                    return;
                }

                if (slotName === "highAltAudioEl" && !this.highAltActive) return;

                this.stopCustomTrack(slotName, 0.15);
                const audio = new Audio(url);
                audio.loop = loop;
                audio.dataset.targetVol = String(volume);
                audio.volume = (this.muted || fadeInSec > 0) ? 0 : volume;
                this[slotName] = audio;

                audio.play().then(() => {
                    if (fadeInSec > 0) {
                        const startTs = performance.now();
                        audio._fadeTimer = setInterval(() => {
                            if (this[slotName] !== audio) {
                                clearInterval(audio._fadeTimer);
                                return;
                            }
                            const progress = Math.min(1, (performance.now() - startTs) / (fadeInSec * 1000));
                            const target = this.muted ? 0 : volume;
                            // SMOOTH S-CURVE FADE-IN
                            audio.volume = target * (progress * progress * (3 - 2 * progress));
                            if (progress >= 1) {
                                clearInterval(audio._fadeTimer);
                                audio._fadeTimer = null;
                            }
                        }, 30);
                    }
                }).catch(() => {
                    this[slotName] = null;
                    fallback();
                });
            })
            .catch(() => fallback());
    }

    // EXPONENTIAL PERCEPTUAL FADE-OUT (NO ABRUPT CUTOFF)
    stopCustomTrack(slotName, fadeSec = 0.4) {
        const audio = this[slotName];
        if (!audio) return;
        this[slotName] = null;

        if (audio._fadeTimer) {
            clearInterval(audio._fadeTimer);
            audio._fadeTimer = null;
        }

        const startVol = audio.volume;
        if (startVol <= 0.005 || fadeSec <= 0.05) {
            try { audio.pause(); audio.currentTime = 0; } catch {}
            return;
        }

        const startTs = performance.now();
        const fadeTimer = setInterval(() => {
            const progress = Math.min(1, (performance.now() - startTs) / (fadeSec * 1000));
            const nextVol = startVol * Math.pow(1 - progress, 2.0);
            if (progress >= 1 || nextVol <= 0.004) {
                clearInterval(fadeTimer);
                try {
                    audio.volume = 0;
                    audio.pause();
                    audio.currentTime = 0;
                } catch {}
            } else {
                audio.volume = nextVol;
            }
        }, 30);
    }

    // CINEMATIC KARMAN-LINE TRANSITION STINGER (SUB-BOOM + REVERB WASH THAT GLUES BOTH TRACKS)
    playLunarTransitionStinger() {
        if (!this.ctx) return;
        const ctx = this.ctx;
        const now = ctx.currentTime;

        // DEEP CINEMATIC SUB-DROP (105 Hz -> 34 Hz)
        const sub = ctx.createOscillator();
        const subG = ctx.createGain();
        sub.type = "sine";
        sub.frequency.setValueAtTime(105, now);
        sub.frequency.exponentialRampToValueAtTime(34, now + 1.6);

        subG.gain.setValueAtTime(0.0001, now);
        subG.gain.linearRampToValueAtTime(0.38, now + 0.04);
        subG.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);

        sub.connect(subG);
        subG.connect(this.dryBus);
        sub.start(now);
        sub.stop(now + 2.4);

        // ETHEREAL HIGH-ALTITUDE REVERB WASH (MASKS TEMPO & KEY CHANGE)
        const len = Math.floor(ctx.sampleRate * 2.4);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

        const src = ctx.createBufferSource();
        src.buffer = buf;

        const flt = ctx.createBiquadFilter();
        flt.type = "bandpass";
        flt.frequency.setValueAtTime(2400, now);
        flt.frequency.exponentialRampToValueAtTime(320, now + 2.2);
        flt.Q.value = 1.2;

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.14, now + 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);

        src.connect(flt);
        flt.connect(g);
        g.connect(this.reverbBus);
        src.start(now);
        src.stop(now + 2.35);
    }

    stopHighAltitudeTheme(fadeSec = 0.45) {
        this.stopCustomTrack("highAltAudioEl", fadeSec);

        const timerToStop = this.highAltLoopTimer;
        this.highAltLoopTimer = null;

        if (!this.ctx || !this.highAltGain) {
            this.highAltActive = false;
            if (timerToStop) clearInterval(timerToStop);
            return;
        }

        const now = this.ctx.currentTime;
        const g = this.highAltGain;
        this.highAltGain = null;

        try {
            g.gain.cancelScheduledValues(now);
            g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
            g.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
        } catch {}

        // KEEP SEQUENCER RUNNING WHILE GAIN FADES OUT, THEN KILL IT AT ZERO
        setTimeout(() => {
            if (!this.highAltGain) this.highAltActive = false;
            if (timerToStop) clearInterval(timerToStop);
            try { g.disconnect(); } catch {}
        }, Math.ceil(fadeSec * 1000) + 80);
    }

    // SEAMLESS CROSSFADE AT 100km: 2.4s FADE-OUT + STINGER + IMMEDIATE WARM ENTRY OF VICTORY THEME
    playLunarDepartureChime() {
        if (!this.init()) return;
        this.stopLunarTheme(0.2);
        this.lunarTimers = [];

        // 1. DISSOLVE HIGH-ALTITUDE TRACK SMOOTHLY OVER 2.4s
        this.stopHighAltitudeTheme(2.4);

        // 2. MASK THE HARMONIC & TEMPO SHIFT WITH A DEEP-SPACE IMPACT STINGER
        this.playLunarTransitionStinger();

        // 3. BRING VICTORY THEME IN RIGHT AWAY (SHORT 0.6s FADE-IN SO QUIET INTRO IS AUDIBLE)
        const delayId = setTimeout(() => {
            this.tryPlayCustomTrack("/audio/lunar-victory.mp3", "lunarAudioEl", {
                volume: 0.78,
                loop: false,
                fadeInSec: 0.6,
                onFallback: () => this.playLunarDepartureSynth()
            });
        }, 250);
        this.lunarTimers.push(delayId);
    }

    startHighAltitudeTheme() {
        if (!this.init()) return;
        if (this.highAltActive) return;

        this.stopLunarTheme(0.25);
        this.highAltActive = true;

        this.tryPlayCustomTrack("/audio/frozone-10km.mp3", "highAltAudioEl", {
            volume: 0.62,
            loop: true,
            onFallback: () => {
                if (this.highAltActive) this.startHighAltitudeSynth();
            }
        });
    }

    // 10km+ EXOATMOSPHERIC ADRENALINE THEME (LIGHTWEIGHT LOOKAHEAD SEQUENCER, ~146 BPM)
    startHighAltitudeSynth() {
        const ctx = this.ctx;
        const bus = ctx.createGain();
        bus.gain.setValueAtTime(0.0001, ctx.currentTime);
        bus.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 0.2);
        bus.connect(this.dryBus);
        bus.connect(this.reverbBus);
        this.highAltGain = bus;

        // SHARED PERSISTENT FILTERS (ONLY 3 FILTERS TOTAL INSTEAD OF HUNDREDS — ZERO AUDIO THREAD STALL)
        const leadFilter = ctx.createBiquadFilter();
        leadFilter.type = "lowpass";
        leadFilter.frequency.value = 3400;
        leadFilter.Q.value = 1.6;
        leadFilter.connect(bus);

        const bassFilter = ctx.createBiquadFilter();
        bassFilter.type = "lowpass";
        bassFilter.frequency.value = 460;
        bassFilter.Q.value = 1.0;
        bassFilter.connect(bus);

        const hatFilter = ctx.createBiquadFilter();
        hatFilter.type = "highpass";
        hatFilter.frequency.value = 7200;
        hatFilter.connect(bus);

        // SINGLE REUSABLE HI-HAT NOISE BUFFER
        const hatLen = Math.floor(ctx.sampleRate * 0.045);
        const hatBuf = ctx.createBuffer(1, hatLen, ctx.sampleRate);
        const hatData = hatBuf.getChannelData(0);
        for (let i = 0; i < hatLen; i++) hatData[i] = Math.random() * 2 - 1;

        const stepDur = (60 / 146) / 4; // 16th note (~0.1027s)

        const playKick = (t) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(165, t);
            osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);

            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.42, t + 0.006);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

            osc.connect(g);
            g.connect(bus);
            osc.onended = () => { try { g.disconnect(); } catch {} };
            osc.start(t);
            osc.stop(t + 0.24);
        };

        const playHat = (t, vol = 0.07) => {
            const src = ctx.createBufferSource();
            src.buffer = hatBuf;
            const g = ctx.createGain();
            g.gain.setValueAtTime(vol, t);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);

            src.connect(g);
            g.connect(hatFilter);
            src.onended = () => { try { g.disconnect(); } catch {} };
            src.start(t);
            src.stop(t + 0.046);
        };

        const playSuperSaw = (t, freq, dur, vol = 0.075) => {
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(vol, t + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            g.connect(leadFilter);

            [-11, 11].forEach((det, idx) => {
                const osc = ctx.createOscillator();
                osc.type = "sawtooth";
                osc.frequency.setValueAtTime(freq, t);
                osc.detune.value = det;
                osc.connect(g);
                if (idx === 0) {
                    osc.onended = () => { try { g.disconnect(); } catch {} };
                }
                osc.start(t);
                osc.stop(t + dur + 0.02);
            });
        };

        const playBass = (t, freq, dur) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(freq, t);

            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.24, t + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

            osc.connect(g);
            g.connect(bassFilter);
            osc.onended = () => { try { g.disconnect(); } catch {} };
            osc.start(t);
            osc.stop(t + dur + 0.02);
        };

        // 4-BAR DROP RIFF (Dm -> Bb -> C -> Am) — LOOPS SEAMLESSLY AFTER 1.6s INTRO
        const barRoots = [73.42, 58.27, 65.41, 55.00];
        const dropRiffs = [
            [587.33, 0, 587.33, 698.46, 880.00, 0, 783.99, 698.46, 587.33, 0, 880.00, 783.99, 698.46, 0, 659.25, 698.46],
            [466.16, 0, 587.33, 698.46, 932.33, 0, 880.00, 698.46, 587.33, 0, 698.46, 880.00, 783.99, 0, 698.46, 587.33],
            [523.25, 0, 659.25, 783.99, 1046.50, 0, 987.77, 783.99, 659.25, 0, 783.99, 987.77, 880.00, 0, 783.99, 659.25],
            [659.25, 0, 783.99, 880.00, 1174.66, 0, 1046.50, 880.00, 783.99, 0, 880.00, 783.99, 698.46, 659.25, 587.33, 523.25]
        ];

        let stepIdx = 0;
        let nextTime = ctx.currentTime + 0.05;

        const scheduleStep = (idx, t) => {
            // STEPS 0..15 (~1.64s): PUNCHY SUPERSAW INTRO + QUICK RISER
            if (idx < 16) {
                if (idx === 0)  { playSuperSaw(t, 587.33, stepDur * 3.8, 0.09); playBass(t, 73.42, stepDur * 3.8); }
                if (idx === 4)  { playSuperSaw(t, 698.46, stepDur * 2.8, 0.09); playBass(t, 87.31, stepDur * 2.8); }
                if (idx === 7)  { playSuperSaw(t, 880.00, stepDur * 4.8, 0.095); playBass(t, 55.00, stepDur * 4.8); }
                if (idx === 12) { playSuperSaw(t, 783.99, stepDur * 1.9, 0.09); }
                if (idx === 14) { playSuperSaw(t, 659.25, stepDur * 1.9, 0.09); }
                if (idx >= 8)   { playHat(t, 0.03 + (idx - 8) * 0.012); }
                return;
            }

            // STEPS 16+: CONTINUOUS HIGH-ENERGY DROP
            const dropStep = (idx - 16) % 64;
            const barIdx = Math.floor(dropStep / 16);
            const inBar = dropStep % 16;
            const root = barRoots[barIdx];

            if (inBar % 4 === 0) playKick(t);
            if (inBar % 4 === 2) {
                playHat(t, 0.075);
                playBass(t, root * 2, stepDur * 1.8);
            }
            if (inBar % 4 === 3) {
                playBass(t, root, stepDur * 0.92);
            }

            const freq = dropRiffs[barIdx][inBar];
            if (freq > 0) {
                playSuperSaw(t, freq, stepDur * 1.45, 0.072);
            }
        };

        this.highAltLoopTimer = setInterval(() => {
            if (!this.highAltActive || !this.ctx) return;
            while (nextTime < this.ctx.currentTime + 0.18) {
                scheduleStep(stepIdx, nextTime);
                nextTime += stepDur;
                stepIdx++;
            }
        }, 45);
    }

    stopLunarTheme(fadeSec = 0.4) {
        this.stopCustomTrack("lunarAudioEl", fadeSec);
        if (this.lunarTimers && this.lunarTimers.length) {
            this.lunarTimers.forEach((id) => clearTimeout(id));
            this.lunarTimers = [];
        }
        if (!this.ctx || !this.lunarGain) return;

        const now = this.ctx.currentTime;
        const g = this.lunarGain;
        this.lunarGain = null;

        try {
            g.gain.cancelScheduledValues(now);
            g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
            g.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
        } catch {}

        setTimeout(() => {
            try { g.disconnect(); } catch {}
        }, Math.ceil(fadeSec * 1000) + 80);
    }

    playLunarDepartureChime() {
        if (!this.init()) return;
        this.stopHighAltitudeTheme(0.4);
        this.stopLunarTheme(0.2);

        this.tryPlayCustomTrack("/audio/lunar-victory.mp3", "lunarAudioEl", {
            volume: 0.72,
            loop: false,
            onFallback: () => this.playLunarDepartureSynth()
        });
    }

    // 100km LUNAR VICTORY FANFARE (ISOLATED BUS, FULL ~25s HOMM III ORCHESTRAL TRIUMPH)
    playLunarDepartureSynth() {
        const ctx = this.ctx;
        const now = ctx.currentTime + 0.08;
        this.lunarTimers = [];

        const bus = ctx.createGain();
        bus.gain.setValueAtTime(0.0001, now);
        bus.gain.linearRampToValueAtTime(0.95, now + 0.3);
        bus.connect(this.dryBus);
        bus.connect(this.reverbBus);
        this.lunarGain = bus;

        // ONLY 2 SHARED ORCHESTRAL BUS FILTERS (WARM, COHESIVE, ZERO CPU SPIKE)
        const stringsFilter = ctx.createBiquadFilter();
        stringsFilter.type = "lowpass";
        stringsFilter.frequency.value = 1750;
        stringsFilter.Q.value = 0.7;
        stringsFilter.connect(bus);

        const brassFilter = ctx.createBiquadFilter();
        brassFilter.type = "lowpass";
        brassFilter.frequency.value = 2100;
        brassFilter.Q.value = 1.2;
        brassFilter.connect(bus);

        const playStrings = (start, freqs, dur, vol = 0.044) => {
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, start);
            g.gain.linearRampToValueAtTime(vol, start + Math.min(0.9, dur * 0.3));
            g.gain.setValueAtTime(vol * 0.9, start + dur * 0.72);
            g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
            g.connect(stringsFilter);

            freqs.forEach((f, fIdx) => {
                [-6, 6].forEach((det, dIdx) => {
                    const osc = ctx.createOscillator();
                    osc.type = "sawtooth";
                    osc.frequency.setValueAtTime(f, start);
                    osc.detune.value = det;
                    osc.connect(g);
                    if (fIdx === 0 && dIdx === 0) {
                        osc.onended = () => { try { g.disconnect(); } catch {} };
                    }
                    osc.start(start);
                    osc.stop(start + dur + 0.05);
                });
            });
        };

        const playBrass = (start, freq, dur, vol = 0.11) => {
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, start);
            g.gain.linearRampToValueAtTime(vol, start + 0.11);
            g.gain.setValueAtTime(vol * 0.88, start + dur * 0.75);
            g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
            g.connect(brassFilter);

            const osc1 = ctx.createOscillator();
            const osc2 = ctx.createOscillator();
            osc1.type = "sawtooth";
            osc2.type = "triangle";
            osc1.frequency.setValueAtTime(freq, start);
            osc2.frequency.setValueAtTime(freq, start);
            osc2.detune.value = 4;

            osc1.connect(g);
            osc2.connect(g);
            osc1.onended = () => { try { g.disconnect(); } catch {} };
            osc1.start(start);
            osc2.start(start);
            osc1.stop(start + dur + 0.05);
            osc2.stop(start + dur + 0.05);
        };

        const playHarp = (start, freq, vol = 0.062) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(freq, start);
            g.gain.setValueAtTime(0.0001, start);
            g.gain.linearRampToValueAtTime(vol, start + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, start + 1.6);

            osc.connect(g);
            g.connect(bus);
            osc.onended = () => { try { g.disconnect(); } catch {} };
            osc.start(start);
            osc.stop(start + 1.65);
        };

        const playTimpani = (start, freq = 73.42, vol = 0.28) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq * 1.18, start);
            osc.frequency.exponentialRampToValueAtTime(freq, start + 0.09);

            g.gain.setValueAtTime(0.0001, start);
            g.gain.linearRampToValueAtTime(vol, start + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);

            osc.connect(g);
            g.connect(bus);
            osc.onended = () => { try { g.disconnect(); } catch {} };
            osc.start(start);
            osc.stop(start + 0.76);
        };

        const playCymbalSwell = (start, dur = 4.0) => {
            const len = Math.floor(ctx.sampleRate * dur);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

            const src = ctx.createBufferSource();
            src.buffer = buf;
            const bp = ctx.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.value = 5400;
            bp.Q.value = 0.9;

            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, start);
            g.gain.exponentialRampToValueAtTime(0.085, start + 0.35);
            g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

            src.connect(bp);
            bp.connect(g);
            g.connect(bus);
            src.onended = () => { try { g.disconnect(); bp.disconnect(); } catch {} };
            src.start(start);
            src.stop(start + dur + 0.05);
        };

        // SCHEDULE IN 3 CLEAN PHASES SO ONLY A HANDFUL OF OSCILLATORS EXIST AT ONCE
        const schedulePhase = (delaySec, fn) => {
            const id = setTimeout(() => {
                if (this.lunarGain !== bus || !this.ctx) return;
                fn(this.ctx.currentTime + 0.03);
            }, Math.max(0, delaySec * 1000));
            this.lunarTimers.push(id);
        };

        // PHASE 1 (0.0s - 3.6s): SOLEMN ORCHESTRAL INTRO DURING 3D ORBITAL PITCH MANEUVER
        playStrings(now, [73.42, 146.83, 220.00, 293.66], 4.0, 0.044);
        playTimpani(now + 0.05, 73.42, 0.25);
        playBrass(now + 0.65, 146.83, 1.4, 0.095); // D3
        playBrass(now + 2.05, 220.00, 1.55, 0.105); // A3

        // PHASE 2 (3.6s - 12.2s): NOBLE FRENCH HORN VICTORY THEME (BLUE DSN OVERLAY OPENS)
        schedulePhase(3.55, (t) => {
            playStrings(t,       [73.42, 146.83, 220.00, 293.66, 369.99], 3.3, 0.046); // D
            playStrings(t + 3.0, [98.00, 196.00, 246.94, 293.66, 392.00], 3.2, 0.046); // G
            playStrings(t + 6.0, [123.47, 185.00, 246.94, 293.66, 369.99], 2.9, 0.044); // Bm

            [
                { o: 0.0,  d: 0.75, f: 293.66 }, // D4
                { o: 0.75, d: 0.75, f: 369.99 }, // F#4
                { o: 1.5,  d: 1.5,  f: 440.00 }, // A4
                { o: 3.0,  d: 0.75, f: 493.88 }, // B4
                { o: 3.75, d: 0.75, f: 440.00 }, // A4
                { o: 4.5,  d: 1.5,  f: 392.00 }, // G4
                { o: 6.0,  d: 0.75, f: 369.99 }, // F#4
                { o: 6.75, d: 0.75, f: 440.00 }, // A4
                { o: 7.5,  d: 1.35, f: 587.33 }  // D5
            ].forEach((n) => playBrass(t + n.o, n.f, n.d, 0.115));

            [293.66, 369.99, 440.00, 587.33, 739.99, 880.00].forEach((f, idx) => {
                playHarp(t + 0.05 + idx * 0.11, f, 0.055);
            });
            [392.00, 493.88, 587.33, 783.99, 987.77].forEach((f, idx) => {
                playHarp(t + 3.05 + idx * 0.11, f, 0.055);
            });
        });

        // PHASE 3 (12.2s - 25.0s): TIMPANI CRESCENDO + FULL TRIUMPHANT BRASS FANFARE FINALE
        schedulePhase(12.15, (t) => {
            // HEROIC BUILD (A MAJOR -> G -> A)
            playStrings(t,       [110.00, 220.00, 277.18, 329.63, 440.00], 3.8, 0.048); // A
            playStrings(t + 3.7, [73.42, 146.83, 220.00, 293.66, 369.99, 440.00, 587.33], 8.6, 0.05); // GRAND D MAJOR RESOLVE

            // TIMPANI ROLL INTO CLIMAX
            for (let r = 0; r < 8; r++) {
                playTimpani(t + 2.5 + r * 0.14, r % 2 === 0 ? 110.0 : 73.42, 0.09 + r * 0.03);
            }

            // SOARING OCTAVE FANFARE MELODY
            [
                { o: 0.0,  d: 0.75, f: 554.37 }, // C#5
                { o: 0.75, d: 0.75, f: 587.33 }, // D5
                { o: 1.5,  d: 0.75, f: 659.25 }, // E5
                { o: 2.25, d: 0.75, f: 739.99 }, // F#5
                { o: 3.0,  d: 0.75, f: 880.00 }, // A5
                { o: 3.75, d: 7.5,  f: 1174.66 }, // D6 HIGH TRIUMPH
                { o: 3.75, d: 7.5,  f: 587.33 },  // D5 POWER OCTAVE
                { o: 3.75, d: 7.5,  f: 440.00 }   // A4 HARMONY
            ].forEach((n) => playBrass(t + n.o, n.f, n.d, 0.092));

            // GRAND FINALE TIMPANI + CYMBAL + TWO-OCTAVE HARP SWEEP
            playTimpani(t + 0.0, 110.0, 0.28);
            playTimpani(t + 3.75, 73.42, 0.36);
            playTimpani(t + 6.5, 73.42, 0.24);
            playCymbalSwell(t + 3.65, 4.8);

            [293.66, 369.99, 440.00, 587.33, 739.99, 880.00, 1174.66, 1479.98].forEach((f, idx) => {
                playHarp(t + 3.75 + idx * 0.085, f, 0.065);
            });
        });
    }

    playBellNote(startTime, freq, duration, volume) {
        const osc = this.ctx.createOscillator();
        const overtone = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = "triangle";
        osc.frequency.value = freq;
        overtone.type = "sine";
        overtone.frequency.value = freq * 2.0;

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(volume, startTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(gain);
        overtone.connect(gain);
        gain.connect(this.dryBus);
        gain.connect(this.reverbBus);

        osc.start(startTime);
        overtone.start(startTime);
        osc.stop(startTime + duration + 0.05);
        overtone.stop(startTime + duration + 0.05);
    }

    playFilteredSynthNote(startTime, freq, duration, cutoff, volume) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.value = freq;
        filter.type = "lowpass";
        filter.Q.value = 3.2;
        filter.frequency.setValueAtTime(cutoff, startTime);
        filter.frequency.exponentialRampToValueAtTime(Math.max(250, cutoff * 0.45), startTime + duration);

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(volume, startTime + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.dryBus);
        gain.connect(this.reverbBus);

        osc.start(startTime);
        osc.stop(startTime + duration + 0.04);
    }

    playWarmBrassVoice(startTime, freq, duration, volume) {
        [-6, 6].forEach((detuneCents) => {
            const osc = this.ctx.createOscillator();
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();

            osc.type = "sawtooth";
            osc.frequency.value = freq;
            osc.detune.value = detuneCents;

            filter.type = "lowpass";
            filter.Q.value = 1.6;
            filter.frequency.setValueAtTime(280, startTime);
            filter.frequency.exponentialRampToValueAtTime(2600, startTime + 0.55);
            filter.frequency.exponentialRampToValueAtTime(950, startTime + duration);

            gain.gain.setValueAtTime(0.0001, startTime);
            gain.gain.linearRampToValueAtTime(volume, startTime + 0.25);
            gain.gain.setValueAtTime(volume * 0.85, startTime + duration * 0.65);
            gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.dryBus);
            gain.connect(this.reverbBus);

            osc.start(startTime);
            osc.stop(startTime + duration + 0.1);
        });
    }

    playTone(startTime, startFreq, endFreq, duration, type, volume, useReverb) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(startFreq, startTime);
        if (startFreq !== endFreq) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
        }

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(gain);
        gain.connect(this.dryBus);
        if (useReverb) gain.connect(this.reverbBus);

        osc.start(startTime);
        osc.stop(startTime + duration + 0.03);
    }

    playNoiseBurst(startTime, duration, filterFreq, volume) {
        const sampleRate = this.ctx.sampleRate;
        const length = Math.max(1, Math.floor(sampleRate * duration));
        const buffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }

        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = filterFreq;
        filter.Q.value = 1.2;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(volume, startTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        source.connect(filter);
        filter.connect(gain);
        gain.connect(this.dryBus);

        source.start(startTime);
        source.stop(startTime + duration + 0.02);
    }
}

window.kesslerAudio = new KesslerAudioEngine();