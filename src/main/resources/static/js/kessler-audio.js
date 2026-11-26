class KesslerAudioEngine {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.reverbBus = null;
        this.humNode = null;
        this.muted = localStorage.getItem("kessler_audio_muted") === "true";
        this.briefingGain = null;
        this.briefingNodes = [];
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