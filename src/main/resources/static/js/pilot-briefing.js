document.addEventListener("DOMContentLoaded", () => {
    const overlay = document.getElementById("briefing-overlay");
    if (!overlay) return;

    const btnReplay = document.getElementById("btn-replay-briefing");
    const btnStart = document.getElementById("btn-start-briefing");
    const btnProceed = document.getElementById("btn-proceed-pad");
    const btnSkip = document.getElementById("btn-skip-briefing");
    const btnAudio = document.getElementById("btn-briefing-audio");
    const startBanner = document.getElementById("briefing-start-banner");
    const asmDumpEl = document.getElementById("briefing-asm-dump");
    const coreMatrixEl = document.getElementById("core-memory-matrix");
    const coreCountEl = document.getElementById("core-bytes-loaded");
    const bpmEl = document.getElementById("pilot-bpm");
    const portraitCanvas = document.getElementById("pilot-portrait-canvas");
    const ekgCanvas = document.getElementById("pilot-ekg-canvas");
    const blueprintCanvas = document.getElementById("briefing-blueprint-canvas");

    const regEls = {
        AX: document.getElementById("reg-ax"),
        BX: document.getElementById("reg-bx"),
        CX: document.getElementById("reg-cx"),
        DX: document.getElementById("reg-dx"),
        IP: document.getElementById("reg-ip"),
        SP: document.getElementById("reg-sp")
    };

    const missionData = {
        code: overlay.dataset.missionCode || "KSL-XS01-TM-001",
        vehicle: overlay.dataset.vehicle || "KSL-X1",
        cpu: overlay.dataset.cpu || "KSL-16 Core Memory",
        unit: overlay.dataset.unit || "FCS-1",
        closGain: Number(overlay.dataset.closGain) || 1.0,
        asm: (overlay.dataset.asm || "").trim(),
        operatorName: overlay.dataset.operatorName || "Flight Operator",
        operatorRole: overlay.dataset.operatorRole || "OPERATOR",
        override: overlay.dataset.override === "true",
        twr: Number(overlay.dataset.twr) || 1.0,
        deltaV: Number(overlay.dataset.deltav) || 0.0,
        maxQ: Number(overlay.dataset.maxq) || 40.0,
        dryMass: Number(overlay.dataset.drymass) || 4000.0,
        fuel: Number(overlay.dataset.fuel) || 15000.0,
        status: overlay.dataset.status || "PREFLIGHT"
    };

    let sequenceStarted = false;
    let sequenceTimers = [];
    let ekgRafId = null;
    let portraitTimer = null;
    let coreCells = [];

    function syncAudioBtn() {
        if (!btnAudio || !window.kesslerAudio) return;
        btnAudio.textContent = window.kesslerAudio.isMuted() ? "AUDIO: OFF" : "AUDIO: ON";
    }
    syncAudioBtn();

    if (btnAudio) {
        btnAudio.addEventListener("click", () => {
            window.kesslerAudio.init();
            window.kesslerAudio.toggleMute();
            syncAudioBtn();
        });
    }

    // BUILD 64-CELL FERRITE CORE MEMORY MATRIX
    function buildCoreMatrix() {
        coreMatrixEl.innerHTML = "";
        coreCells = [];
        for (let i = 0; i < 64; i++) {
            const cell = document.createElement("div");
            cell.className = "core-cell";
            coreMatrixEl.appendChild(cell);
            coreCells.push(cell);
        }
    }

    // EXPAND USER DB FIRMWARE INTO FULL 1975 FLIGHT COMPUTER CORE IMAGE
    function buildFullAssemblyListing() {
        const dbLines = missionData.asm
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);

        return [
            `; === KSL-16 FLIGHT EXECUTIVE LOADER (${missionData.unit}) ===`,
            `ORG 0x0080`,
            `CLI`,
            `MOV SP, 0xFFFE`,
            `MOV AX, 0x7F00`,
            `OUT [PORT_CORE_PARITY], AX`,
            `CALL _GYRO_ZERO_CALIB`,
            `IN  BX, [PORT_TANK_PRESS]`,
            `CMP BX, 0x04A0`,
            missionData.override ? `JMP _FORCE_OVERRIDE_BYPASS` : `JGE _IGNITION_INTERLOCK`,
            `; === DATABASE FIRMWARE PAYLOAD (${missionData.vehicle}) ===`,
            ...dbLines,
            `; === FCS-1 CLOS GUIDANCE & ARGUS TELEMETRY LOOP ===`,
            `_CLOS_EXEC_CYCLE:`,
            `IN  AX, [PORT_OPTICAL_TRACKER]`,
            `SUB AX, [TARGET_BEAM_ZERO]`,
            `MUL AX, [K_CLOS_${Math.round(missionData.closGain * 100)}]`,
            `OUT [PORT_GIMBAL_ACTUATOR], AX`,
            `IN  CX, [PORT_MAXQ_TRANSDUCER]`,
            `CMP CX, [LIMIT_${Math.round(missionData.maxQ)}KPA]`,
            missionData.override ? `NOP ; SAFETY_CUTOFF_DISABLED` : `JG  _FTS_EMERGENCY_ABORT`,
            `CALL _ARGUS_TX_PACKET`,
            `IN  DX, [PORT_TOWER_PROXIMITY]`,
            `CMP DX, 0x0096`,
            `JLE _ARM_TOWER_CATCH`,
            `JMP _CLOS_EXEC_CYCLE`,
            `; === CHECKSUM VERIFIED — VECTOR TABLE ARMED ===`
        ];
    }

    // PROCEDURAL 1970S CRT MONOCHROME PILOT / FLIGHT COMMANDER PORTRAIT
    function drawPilotPortrait(phase = 0) {
        if (!portraitCanvas) return;
        const ctx = portraitCanvas.getContext("2d");
        const w = portraitCanvas.width = 124;
        const h = portraitCanvas.height = 142;

        ctx.fillStyle = "#040805";
        ctx.fillRect(0, 0, w, h);

        // SUBTLE PHOSPHOR GRID
        ctx.strokeStyle = "rgba(51, 255, 102, 0.1)";
        ctx.lineWidth = 1;
        for (let y = 0; y < h; y += 8) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }

        const primaryColor = missionData.override ? "#ffb000" : "#33ff66";
        ctx.strokeStyle = primaryColor;
        ctx.fillStyle = missionData.override ? "rgba(255, 176, 0, 0.14)" : "rgba(51, 255, 102, 0.14)";
        ctx.lineWidth = 1.8;

        // PRESSURE SUIT SHOULDERS & HARNESS STRAPS
        ctx.beginPath();
        ctx.moveTo(14, h);
        ctx.quadraticCurveTo(22, 106, 44, 100);
        ctx.lineTo(80, 100);
        ctx.quadraticCurveTo(102, 106, 110, h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // COLLAR RING (APOLLO/MERCURY STYLE NECK RING)
        ctx.beginPath();
        ctx.ellipse(62, 100, 22, 7, 0, 0, Math.PI * 2);
        ctx.stroke();

        // SHOULDER HARNESS LINES
        ctx.beginPath();
        ctx.moveTo(36, 103);
        ctx.lineTo(28, h);
        ctx.moveTo(88, 103);
        ctx.lineTo(96, h);
        ctx.stroke();

        // FLIGHT HELMET DOME
        ctx.beginPath();
        ctx.arc(62, 58, 30, Math.PI * 0.88, Math.PI * 2.12);
        ctx.quadraticCurveTo(88, 92, 62, 95);
        ctx.quadraticCurveTo(36, 92, 34, 68);
        ctx.fill();
        ctx.stroke();

        // VISOR SHIELD & REFLECTION GLINT
        ctx.fillStyle = "#08140c";
        ctx.beginPath();
        ctx.roundRect(41, 45, 42, 26, 9);
        ctx.fill();
        ctx.stroke();

        // ANIMATED VISOR TELEMETRY REFLECTION
        const glintX = 46 + Math.sin(phase * 0.6) * 4;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
        ctx.beginPath();
        ctx.moveTo(glintX, 50);
        ctx.lineTo(glintX + 10, 50);
        ctx.moveTo(glintX + 2, 55);
        ctx.lineTo(glintX + 7, 55);
        ctx.stroke();

        // COMM BOOM MICROPHONE & EAR CUP
        ctx.strokeStyle = primaryColor;
        ctx.beginPath();
        ctx.arc(32, 62, 5, 0, Math.PI * 2);
        ctx.moveTo(32, 67);
        ctx.quadraticCurveTo(40, 82, 56, 80);
        ctx.stroke();

        // CAMERA RETICLE CORNERS & LIVE INDICATOR
        ctx.strokeStyle = "rgba(255, 176, 0, 0.7)";
        ctx.lineWidth = 1;
        [[6, 6, 16, 6, 6, 16], [w - 6, 6, w - 16, 6, w - 6, 16], [6, h - 6, 16, h - 6, 6, h - 16], [w - 6, h - 6, w - 16, h - 6, w - 6, h - 16]]
            .forEach(([x1, y1, x2, y2, x3, y3]) => {
                ctx.beginPath();
                ctx.moveTo(x2, y2);
                ctx.lineTo(x1, y1);
                ctx.lineTo(x3, y3);
                ctx.stroke();
            });

        ctx.fillStyle = phase % 2 === 0 ? primaryColor : "rgba(51, 255, 102, 0.3)";
        ctx.font = "9px Courier New";
        ctx.fillText("CAM-SUIT-01", 10, 18);
    }

    // TECHNICAL VEHICLE WIREFRAME SCHEMATIC
    function drawVehicleBlueprint() {
        if (!blueprintCanvas) return;
        const rect = blueprintCanvas.getBoundingClientRect();
        blueprintCanvas.width = Math.max(240, Math.floor(rect.width));
        blueprintCanvas.height = 128;
        const ctx = blueprintCanvas.getContext("2d");
        const w = blueprintCanvas.width;
        const h = blueprintCanvas.height;

        ctx.fillStyle = "#050806";
        ctx.fillRect(0, 0, w, h);

        // BLUEPRINT GRID
        ctx.strokeStyle = "rgba(51, 255, 102, 0.1)";
        ctx.lineWidth = 1;
        for (let x = 0; x < w; x += 18) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
        }
        for (let y = 0; y < h; y += 18) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }

        // HORIZONTAL ROCKET WIREFRAME SCALED BY PROPELLANT CAPACITY
        const bodyLen = Math.min(w - 110, Math.max(95, 70 + (missionData.fuel / 220)));
        const cy = h * 0.54;
        const leftX = (w - bodyLen) * 0.48;
        const rightX = leftX + bodyLen;

        ctx.strokeStyle = missionData.override ? "#ffb000" : "#33ff66";
        ctx.lineWidth = 1.6;

        // MAIN CYLINDER & NOSE CONE
        ctx.beginPath();
        ctx.moveTo(leftX, cy - 12);
        ctx.lineTo(rightX - 24, cy - 12);
        ctx.lineTo(rightX + 8, cy);
        ctx.lineTo(rightX - 24, cy + 12);
        ctx.lineTo(leftX, cy + 12);
        ctx.closePath();
        ctx.stroke();

        // INTERNAL STAGE BULKHEADS & FINS
        ctx.beginPath();
        ctx.moveTo(leftX + bodyLen * 0.35, cy - 12);
        ctx.lineTo(leftX + bodyLen * 0.35, cy + 12);
        ctx.moveTo(leftX + bodyLen * 0.72, cy - 12);
        ctx.lineTo(leftX + bodyLen * 0.72, cy + 12);
        // FINS
        ctx.moveTo(leftX + 18, cy - 12);
        ctx.lineTo(leftX - 8, cy - 26);
        ctx.lineTo(leftX, cy - 12);
        ctx.moveTo(leftX + 18, cy + 12);
        ctx.lineTo(leftX - 8, cy + 26);
        ctx.lineTo(leftX, cy + 12);
        // ENGINE BELL
        ctx.moveTo(leftX, cy - 7);
        ctx.lineTo(leftX - 13, cy - 11);
        ctx.lineTo(leftX - 13, cy + 11);
        ctx.lineTo(leftX, cy + 7);
        ctx.stroke();

        ctx.fillStyle = "#789182";
        ctx.font = "10px Courier New";
        ctx.fillText(`AIRFRAME: ${missionData.vehicle}`, 10, 16);
        ctx.fillText(`TWR: ${missionData.twr.toFixed(2)} | dV: ${missionData.deltaV.toFixed(0)} m/s | MAX-Q: ${missionData.maxQ} kPa`, 10, h - 10);
    }

    // LIVE P-QRS-T CARDIAC EKG OSCILLOSCOPE
    function startEkgMonitor() {
        if (!ekgCanvas) return;
        const rect = ekgCanvas.getBoundingClientRect();
        ekgCanvas.width = Math.max(240, Math.floor(rect.width));
        ekgCanvas.height = 108;
        const ctx = ekgCanvas.getContext("2d");
        const w = ekgCanvas.width;
        const h = ekgCanvas.height;

        const baseBpm = missionData.override ? 116 : 74;
        const traceColor = missionData.override ? "#ffb000" : "#33ff66";
        const points = new Array(w).fill(0);
        let cursor = 0;
        let beatPhase = 0;
        let lastTime = performance.now();
        let lastPeakTriggered = false;

        function sampleEkgWave(p) {
            // REALISTIC SYNTHETIC P-QRS-T COMPLEX IN PHASE [0..1]
            if (p > 0.12 && p < 0.20) return -0.14 * Math.sin(((p - 0.12) / 0.08) * Math.PI); // P WAVE
            if (p >= 0.24 && p < 0.27) return 0.18;                                           // Q DIP
            if (p >= 0.27 && p < 0.31) return -0.92;                                          // R SPIKE
            if (p >= 0.31 && p < 0.35) return 0.34;                                           // S DIP
            if (p >= 0.46 && p < 0.62) return -0.24 * Math.sin(((p - 0.46) / 0.16) * Math.PI); // T WAVE
            return (Math.random() - 0.5) * 0.03;
        }

        function tickEkg(now) {
            const dt = Math.min(0.05, (now - lastTime) / 1000);
            lastTime = now;

            const liveBpm = Math.round(baseBpm + Math.sin(now * 0.0015) * (missionData.override ? 6 : 2));
            if (bpmEl) {
                bpmEl.textContent = `${liveBpm} BPM`;
                bpmEl.style.color = missionData.override ? "var(--danger)" : "var(--phosphor)";
            }

            const beatsPerSec = liveBpm / 60.0;
            const pxPerSec = 95;
            const steps = Math.max(1, Math.round(dt * pxPerSec));

            for (let s = 0; s < steps; s++) {
                beatPhase = (beatPhase + (dt / steps) * beatsPerSec) % 1.0;
                const val = sampleEkgWave(beatPhase);
                points[cursor] = val;
                cursor = (cursor + 1) % w;

                if (beatPhase >= 0.27 && beatPhase <= 0.31 && !lastPeakTriggered) {
                    lastPeakTriggered = true;
                    if (sequenceStarted && window.kesslerAudio) {
                        window.kesslerAudio.playEkgBeep(missionData.override);
                    }
                } else if (beatPhase > 0.4) {
                    lastPeakTriggered = false;
                }
            }

            // DRAW CRT EKG GRID & PHOSPHOR TRACE
            ctx.fillStyle = "#040805";
            ctx.fillRect(0, 0, w, h);

            ctx.strokeStyle = "rgba(51, 255, 102, 0.1)";
            ctx.lineWidth = 1;
            for (let x = 0; x < w; x += 20) {
                ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
            }
            for (let y = 0; y < h; y += 20) {
                ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
            }

            ctx.strokeStyle = traceColor;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            for (let x = 0; x < w; x++) {
                const distBehind = (cursor - x + w) % w;
                if (distBehind < 10) continue; // ERASE GAP AHEAD OF SWEEP BEAM
                const y = h * 0.58 + points[x] * (h * 0.42);
                if (x === 0 || ((cursor - (x - 1) + w) % w) < 10) {
                    ctx.moveTo(x, y);
                } else {
                    ctx.lineTo(x, y);
                }
            }
            ctx.stroke();

            // GLOWING SWEEP HEAD DOT
            const headY = h * 0.58 + points[(cursor - 1 + w) % w] * (h * 0.42);
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(cursor, headY, 2.5, 0, Math.PI * 2);
            ctx.fill();

            ekgRafId = requestAnimationFrame(tickEkg);
        }

        ekgRafId = requestAnimationFrame(tickEkg);
    }

    function clearBriefingTimers() {
        sequenceTimers.forEach((id) => clearTimeout(id));
        sequenceTimers = [];
        if (ekgRafId) {
            cancelAnimationFrame(ekgRafId);
            ekgRafId = null;
        }
        if (portraitTimer) {
            clearInterval(portraitTimer);
            portraitTimer = null;
        }
    }

    function hex4(n) {
        return "0x" + (n & 0xFFFF).toString(16).toUpperCase().padStart(4, "0");
    }

    function runBriefingSequence() {
        if (sequenceStarted) return;
        sequenceStarted = true;

        if (startBanner) startBanner.style.display = "none";
        if (btnProceed) btnProceed.disabled = true;

        // START CINEMATIC BRIEFING SOUNDTRACK
        if (window.kesslerAudio) {
            window.kesslerAudio.playPilotBriefingTheme(missionData.override);
        }

        asmDumpEl.innerHTML = "";
        buildCoreMatrix();

        // RESET STATION LAMPS
        document.querySelectorAll(".station-lamp").forEach((el) => {
            el.className = "station-lamp";
            const st = el.querySelector(".station-status");
            if (st) st.textContent = "POLLING...";
        });

        const listing = buildFullAssemblyListing();
        const opMap = {
            ORG: "FF", CLI: "FA", MOV: "B8", OUT: "E7", IN: "E5",
            CALL: "E8", CMP: "3D", JMP: "EB", JGE: "7D", JLE: "7E",
            JG: "7F", SUB: "2D", MUL: "F7", ADD: "05", JZ: "74",
            NOP: "90", SECTION: "00"
        };

        let addr = 0x0080;
        let bytesWritten = 0;

        listing.forEach((line, idx) => {
            const timerId = setTimeout(() => {
                const row = document.createElement("div");
                if (line.startsWith(";")) {
                    row.className = "asm-line-row comment";
                    row.textContent = line;
                } else {
                    const token = line.split(/\s+/)[0].toUpperCase().replace(":", "");
                    const op = opMap[token] || "8B";
                    const b2 = ((addr + idx * 19) & 0xFF).toString(16).toUpperCase().padStart(2, "0");
                    const b3 = ((line.length * 11 + idx * 7) & 0xFF).toString(16).toUpperCase().padStart(2, "0");

                    row.className = "asm-line-row highlight";
                    row.innerHTML =
                        `<span class="asm-addr">${hex4(addr)}</span>` +
                        `<span class="asm-hex">${op} ${b2} ${b3}</span>` +
                        `<span class="asm-src">${line.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</span>`;

                    // UPDATE LIVE KSL-16 CPU REGISTERS
                    addr += 4;
                    bytesWritten += 4;
                    if (regEls.IP) regEls.IP.textContent = hex4(addr);
                    if (regEls.AX) regEls.AX.textContent = hex4(0x0400 + idx * 93);
                    if (regEls.BX) regEls.BX.textContent = hex4(0x1200 + line.length * 41);
                    if (regEls.CX) regEls.CX.textContent = hex4(Math.round(missionData.maxQ * 16) + idx);
                    if (regEls.DX) regEls.DX.textContent = hex4(Math.round(missionData.closGain * 256));
                    if (regEls.SP) regEls.SP.textContent = hex4(0xFFFE - (idx % 8) * 2);
                    if (coreCountEl) coreCountEl.textContent = `${bytesWritten} / ${listing.length * 4} BYTES`;

                    // LIGHT UP FERRITE CORE CELLS PROGRESSIVELY
                    const cellStart = Math.floor((idx / listing.length) * coreCells.length);
                    const cellEnd = Math.min(coreCells.length, cellStart + 3);
                    for (let c = cellStart; c < cellEnd; c++) {
                        coreCells[c].className = "core-cell writing";
                        setTimeout(() => {
                            if (missionData.override && c % 11 === 0) {
                                coreCells[c].className = "core-cell fault";
                            } else {
                                coreCells[c].className = "core-cell loaded";
                            }
                        }, 160);
                    }
                }

                // REMOVE PREVIOUS ROW HIGHLIGHT
                const prev = asmDumpEl.querySelector(".asm-line-row.highlight");
                if (prev) prev.classList.remove("highlight");

                asmDumpEl.appendChild(row);
                asmDumpEl.scrollTop = asmDumpEl.scrollHeight;
            }, 250 * (idx + 1));

            sequenceTimers.push(timerId);
        });

        // SEQUENTIAL FLIGHT DIRECTOR GO / NO-GO POLLING
        const stations = [
            { id: "st-prop", delay: 2400, overrideWarn: false, okText: "GO — PRESSURIZED" },
            { id: "st-fcs", delay: 4200, overrideWarn: false, okText: "GO — CORE LOCKED" },
            { id: "st-argus", delay: 6000, overrideWarn: false, okText: "GO — TELEMETRY SYNC" },
            { id: "st-biomed", delay: 7800, overrideWarn: false, okText: missionData.override ? "ELEVATED HR" : "GO — NOMINAL" },
            {
                id: "st-safety",
                delay: 9600,
                overrideWarn: missionData.override,
                okText: missionData.override ? "BYPASSED [OVERRIDE]" : "GO — RANGE CLEAR"
            }
        ];

        stations.forEach((st) => {
            const tid = setTimeout(() => {
                const el = document.getElementById(st.id);
                if (!el) return;
                el.classList.add(st.overrideWarn ? "override" : "go");
                const statusEl = el.querySelector(".station-status");
                if (statusEl) statusEl.textContent = st.okText;
                if (window.kesslerAudio) {
                    window.kesslerAudio.playGoCheckTone(st.overrideWarn);
                }
            }, st.delay);
            sequenceTimers.push(tid);
        });

        // UNLOCK PROCEED BUTTON ONCE ALL STATIONS POLL COMPLETE
        const finishId = setTimeout(() => {
            coreCells.forEach((cell, idx) => {
                if (!cell.classList.contains("loaded") && !cell.classList.contains("fault")) {
                    cell.className = (missionData.override && idx % 11 === 0) ? "core-cell fault" : "core-cell loaded";
                }
            });
            if (btnProceed) {
                btnProceed.disabled = false;
                btnProceed.textContent = missionData.override
                    ? "PROCEED TO LAUNCH PAD [OVERRIDE ARMED] >>"
                    : "ALL STATIONS GO — PROCEED TO LAUNCH PAD >>";
            }
        }, 10300);
        sequenceTimers.push(finishId);
    }

    function closeBriefingOverlay() {
        if (window.kesslerAudio) {
            window.kesslerAudio.stopBriefingTheme(0.45);
        }
        overlay.classList.add("fading-out");
        setTimeout(() => {
            overlay.classList.add("hidden");
            overlay.classList.remove("fading-out");
            clearBriefingTimers();
            sequenceStarted = false;
            window.kesslerBriefingActive = false;
            // FORCE OSCILLOSCOPE CANVAS RE-MEASURE NOW THAT IT IS FULLY VISIBLE
            window.dispatchEvent(new Event("resize"));
        }, 460);
    }

    function openBriefingOverlay(autoStart = false) {
        clearBriefingTimers();
        sequenceStarted = false;
        window.kesslerBriefingActive = true;

        overlay.classList.remove("hidden");
        overlay.classList.remove("fading-out");
        if (startBanner) startBanner.style.display = autoStart ? "none" : "flex";
        if (btnProceed) {
            btnProceed.disabled = true;
            btnProceed.textContent = "AWAITING FLIGHT DIRECTOR POLL...";
        }

        buildCoreMatrix();
        drawVehicleBlueprint();

        let frame = 0;
        drawPilotPortrait(frame);
        portraitTimer = setInterval(() => {
            frame++;
            drawPilotPortrait(frame);
        }, 650);

        startEkgMonitor();

        if (autoStart) {
            runBriefingSequence();
        }
    }

    if (btnStart) {
        btnStart.addEventListener("click", runBriefingSequence);
    }
    if (btnProceed) {
        btnProceed.addEventListener("click", closeBriefingOverlay);
    }
    if (btnSkip) {
        btnSkip.addEventListener("click", closeBriefingOverlay);
    }
    if (btnReplay) {
        btnReplay.addEventListener("click", () => openBriefingOverlay(true));
    }

    // INTERCEPT ENTER & ESC IN CAPTURE PHASE SO SIMULATOR COUNTDOWN DOES NOT FIRE BEHIND OVERLAY
    document.addEventListener("keydown", (e) => {
        if (!window.kesslerBriefingActive) return;

        if (e.code === "Escape") {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeBriefingOverlay();
        } else if (e.code === "Enter") {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (!sequenceStarted) {
                runBriefingSequence();
            } else if (btnProceed && !btnProceed.disabled) {
                closeBriefingOverlay();
            }
        }
    }, true);

    // AUTO-OPEN BRIEFING FOR ACTIVE/NEW MISSIONS, SKIP FOR ALREADY ARCHIVED FLIGHTS
    if (missionData.status !== "RECOVERED" && missionData.status !== "LOST") {
        openBriefingOverlay(false);
    } else {
        window.kesslerBriefingActive = false;
    }
});