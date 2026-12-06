document.addEventListener("DOMContentLoaded", () => {
    const root = document.getElementById("simulator-root");
    const canvas2d = document.getElementById("xs01-canvas");
    if (!root || !canvas2d) {
        return;
    }

    const missionId = root.dataset.missionId;
    const initialStatus = root.dataset.initialStatus;
    const evalUrl = root.dataset.evalUrl;
    const isOverride = root.dataset.override === "true";
    const maxThrustKn = Number(root.dataset.maxThrust) || 340;

    // IN-GAME RETRO REPLACEMENT FOR WINDOW.CONFIRM / ALERT
    function showRetroConfirm(header, bodyText, yesLabel, noLabel, isDanger, onConfirm) {
        const modal = document.getElementById("retro-confirm-modal");
        const modalHeader = document.getElementById("retro-modal-header");
        const modalBody = document.getElementById("retro-modal-body");
        const btnYes = document.getElementById("btn-retro-confirm-yes");
        const btnNo = document.getElementById("btn-retro-confirm-no");

        if (!modal || !modalHeader || !modalBody || !btnYes || !btnNo) return;

        modalHeader.textContent = header;
        modalBody.innerHTML = bodyText;
        btnYes.textContent = yesLabel;
        btnNo.textContent = noLabel;

        modal.className = "retro-modal" + (isDanger ? " modal-danger" : "");
        modal.classList.remove("hidden");

        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }

        const cleanup = () => {
            modal.classList.add("hidden");
            btnYes.replaceWith(btnYes.cloneNode(true));
            btnNo.replaceWith(btnNo.cloneNode(true));
        };

        document.getElementById("btn-retro-confirm-yes").addEventListener("click", () => {
            cleanup();
            if (window.kesslerAudio) window.kesslerAudio.playTelemetryTick(true);
            onConfirm();
        });

        document.getElementById("btn-retro-confirm-no").addEventListener("click", () => {
            cleanup();
            if (window.kesslerAudio) window.kesslerAudio.playGoCheckTone(false);
        });
    }

    function isUiBlocked() {
        const modal = document.getElementById("retro-confirm-modal");
        const modalOpen = Boolean(modal && !modal.classList.contains("hidden"));
        return Boolean(window.kesslerBriefingActive || window.kesslerWalkoutActive || modalOpen);
    }

    const lunarOverlay = document.getElementById("lunar-cam-overlay");
    const btnLunarMemo = document.getElementById("btn-lunar-memo");
    const btnLunarClose = document.getElementById("btn-lunar-close");

    function openLunarOverlay() {
        if (!lunarOverlay) return;
        lunarOverlay.classList.add("active");
    }

    function closeLunarOverlay() {
        if (!lunarOverlay) return;
        lunarOverlay.classList.remove("active");
    }

    if (btnLunarMemo) btnLunarMemo.addEventListener("click", () => { window.location.href = evalUrl; });
    if (btnLunarClose) btnLunarClose.addEventListener("click", closeLunarOverlay);

    document.addEventListener("keydown", (e) => {
        if (lunarOverlay && lunarOverlay.classList.contains("active") && e.code === "Escape") {
            e.preventDefault();
            closeLunarOverlay();
        }
    });

    // 2D VECTOR OSCILLOSCOPE + OPTIONAL 3D THREE.JS OPTICAL TRACKER
    const scope = new Xs01Oscilloscope(canvas2d);
    let scene3d = null;
    let activeView = "2D";

    const stage3d = document.getElementById("xs01-3d-stage");
    const stage2d = document.getElementById("xs01-2d-stage");
    const mount3d = document.getElementById("xs01-3d-mount");
    const hud3d = document.getElementById("xs01-3d-hud");
    const btnView3d = document.getElementById("btn-view-3d");
    const btnView2d = document.getElementById("btn-view-2d");
    const btnCamMode = document.getElementById("btn-cam-mode");

    if (window.THREE && mount3d && hud3d) {
        try {
            scene3d = new Xs01ThreeScene(mount3d, hud3d, {
                override: isOverride,
                maxThrustKn: maxThrustKn,
                onLunarFinaleComplete: () => openLunarOverlay()
            });
            // EXPOSE INSTANCE FOR STEP 3B TOP GUN WALKOUT CINEMATICS
            window.xs01Scene3d = scene3d;
        } catch (err) {
            console.warn("Three.js WebGL init failed, falling back to 2D oscilloscope:", err);
        }
    }

    function setActiveView(mode) {
        if (mode === "3D" && !scene3d) {
            mode = "2D";
        }
        activeView = mode;

        if (stage3d && stage2d) {
            stage3d.style.display = mode === "3D" ? "block" : "none";
            stage2d.style.display = mode === "2D" ? "block" : "none";
        }
        if (btnView3d && btnView2d) {
            btnView3d.classList.toggle("btn-view-active", mode === "3D");
            btnView2d.classList.toggle("btn-view-active", mode === "2D");
        }
        if (btnCamMode) {
            btnCamMode.style.display = mode === "3D" ? "inline-block" : "none";
        }

        if (mode === "3D" && scene3d) {
            scene3d.resize();
        } else {
            scope.resize();
            scope.render(lastKnownState);
        }
    }

    // DOM GAUGE ELEMENTS
    const elPhase = document.getElementById("hud-phase");
    const elTime = document.getElementById("hud-time");
    const elAlt = document.getElementById("hud-alt");
    const elVel = document.getElementById("hud-vel");
    const elClos = document.getElementById("hud-clos");
    const elFuel = document.getElementById("hud-fuel");
    const elFuelBar = document.getElementById("hud-fuel-bar");
    const elThrottle = document.getElementById("hud-throttle");
    const elThrottleBar = document.getElementById("hud-throttle-bar");
    const elMaxQ = document.getElementById("hud-maxq");
    const elGLoad = document.getElementById("hud-gload");
    const elEventStrip = document.getElementById("event-strip");
    const elCatchIndicator = document.getElementById("catch-indicator");
    const elLogFeed = document.getElementById("telemetry-log-feed");

    // ACTION BUTTONS
    const btnIgnite = document.getElementById("btn-ignite");
    const btnCatch = document.getElementById("btn-catch");
    const btnAbort = document.getElementById("btn-abort");
    const btnEval = document.getElementById("btn-evaluation");
    const btnThrottle0 = document.getElementById("btn-thr-0");
    const btnThrottle50 = document.getElementById("btn-thr-50");
    const btnThrottle100 = document.getElementById("btn-thr-100");

    let isRunning = false;
    let isCountingDown = false;
    let currentThrottle = 100;
    let pendingCatchArms = false;
    let pendingAbort = false;
    let lastCommandLabel = "HOLD";
    let tickTimer = null;
    let lastKnownState = null;
    let walkoutPlayed = false;
    const HIGH_ALT_MUSIC_THRESHOLD_M = 5000;
    let highAltMusicStarted = false;

    const keysHeld = new Set();

    function setOverlayBoth(text, color = "#33ff66") {
        scope.setOverlay(text, color);
        if (scene3d) scene3d.setOverlay(text, color);
    }

    function appendLog(msg) {
        const line = document.createElement("div");
        line.textContent = msg;
        elLogFeed.appendChild(line);
        elLogFeed.scrollTop = elLogFeed.scrollHeight;
    }

    function setControlsEnabled(enabled) {
        btnCatch.disabled = !enabled;
        btnAbort.disabled = !enabled;
        btnThrottle0.disabled = !enabled;
        btnThrottle50.disabled = !enabled;
        btnThrottle100.disabled = !enabled;
    }

    function updateHud(state) {
        if (!state) return;
        lastKnownState = state;

        const gVal = state.gload !== undefined ? state.gload : (state.gLoad || 0);
        const vVel = Number(state.verticalVelocityMps) || 0;
        const alt = Number(state.altitudeMeters) || 0;
        const clos = Number(state.closDeviationMeters) || 0;
        const fuelPct = Number(state.fuelPercent) || 0;
        const maxQ = Number(state.dynamicPressureKpa) || 0;
        const maxQLim = Number(state.maxQLimitKpa) || 1;

        elPhase.textContent = state.phase || state.status;
        elTime.textContent = `T+${(Number(state.flightTimeSec) || 0).toFixed(1)} s`;
        elAlt.textContent = `${alt.toFixed(1)} m`;
        elVel.textContent = `${vVel >= 0 ? "+" : ""}${vVel.toFixed(1)} m/s`;
        elClos.textContent = `${clos >= 0 ? "+" : ""}${clos.toFixed(1)} m`;
        elAlt.textContent = alt >= 10000 ? `${(alt / 1000).toFixed(2)} km` : `${alt.toFixed(1)} m`;

        elClos.className = "gauge-value" +
            (Math.abs(clos) > 250 ? " danger" : (Math.abs(clos) > 60 ? " amber" : ""));

        elFuel.textContent = `${(Number(state.fuelRemainingKg) || 0).toFixed(0)} kg (${fuelPct.toFixed(0)}%)`;
        elFuelBar.style.width = `${Math.max(0, Math.min(100, fuelPct))}%`;
        elFuelBar.className = "progress-fill" + (fuelPct < 15 ? " danger" : (fuelPct < 35 ? " amber" : ""));

        const thr = Number(state.throttlePercent) || 0;
        elThrottle.textContent = `${thr.toFixed(0)}%`;
        elThrottleBar.style.width = `${Math.max(0, Math.min(100, thr))}%`;

        elMaxQ.textContent = `${maxQ.toFixed(1)} / ${maxQLim.toFixed(0)} kPa`;
        elMaxQ.className = "gauge-value" +
            (maxQ > maxQLim * 0.9 ? " danger" : (maxQ > maxQLim * 0.7 ? " amber" : ""));

        elGLoad.textContent = `${Number(gVal).toFixed(2)} G`;
        elGLoad.className = "gauge-value" + (gVal > 10 ? " danger" : (gVal > 7 ? " amber" : ""));

        elEventStrip.textContent = state.eventMessage || "TELEMETRY ACTIVE";
        elEventStrip.className = "event-strip";
        if (state.status === "LUNAR_TRANSIT") {
         elEventStrip.classList.add("lunar");
        } else if (state.status === "LOST" || maxQ > maxQLim * 0.9) {
            elEventStrip.classList.add("danger");
        } else if (state.catchWindowActive || !state.targetAltitudeReached) {
            elEventStrip.classList.add("amber");
        }

        if (state.catchWindowActive) {
            elCatchIndicator.classList.add("active");
            elCatchIndicator.textContent = ">> CATCH WINDOW OPEN — PRESS [SPACE] TO CATCH BOOSTER <<";
            setOverlayBoth("CATCH WINDOW ACTIVE — TRIGGER ARMS [SPACE]", "#33ff66");
        } else if (state.status === "RECOVERED") {
            elCatchIndicator.classList.remove("active");
            elCatchIndicator.textContent = "BOOSTER SAFELY RECOVERED BY TOWER ARMS";
            setOverlayBoth("MISSION SUCCESS — BOOSTER RECOVERED", "#33ff66");
        } else if (state.status === "LUNAR_TRANSIT") {
            elCatchIndicator.classList.remove("active");
            elCatchIndicator.style.borderColor = "#38b6ff";
            elCatchIndicator.style.color = "#8fd4ff";
            elCatchIndicator.textContent = "EARTH DEPARTURE // TRANSLUNAR INJECTION CONFIRMED";
            setOverlayBoth("EARTH DEPARTURE // TRANSLUNAR INJECTION CONFIRMED", "#38b6ff");
        } else if (state.status === "LOST") {
            elCatchIndicator.classList.remove("active");
            elCatchIndicator.textContent = "SIGNAL LOST — VEHICLE TERMINATED";
            setOverlayBoth(isOverride ? "SIGNAL LOST // CREW EXPENDED" : "SIGNAL LOST — MISSION TERMINATED", "#ff3b30");
        } else {
            elCatchIndicator.classList.remove("active");
            elCatchIndicator.textContent = state.targetAltitudeReached
                ? "DESCEND TO 10–150m | SPEED < 40 m/s | CLOS WITHIN ±30m"
                : "CLIMB ABOVE 2000m TARGET GATE FIRST";
            setOverlayBoth("", "#33ff66");
        }
    }

    function computeCurrentCommand() {
        if (keysHeld.has("KeyW") || keysHeld.has("ArrowUp")) {
            currentThrottle = Math.min(100, currentThrottle + 8);
            lastCommandLabel = "THROTTLE_UP";
        }
        if (keysHeld.has("KeyS") || keysHeld.has("ArrowDown")) {
            currentThrottle = Math.max(0, currentThrottle - 8);
            lastCommandLabel = "THROTTLE_DOWN";
        }

        let gimbal = 0.0;
        if (keysHeld.has("KeyA") || keysHeld.has("ArrowLeft")) {
            gimbal -= 1.0;
            lastCommandLabel = "GIMBAL_LEFT";
        }
        if (keysHeld.has("KeyD") || keysHeld.has("ArrowRight")) {
            gimbal += 1.0;
            lastCommandLabel = "GIMBAL_RIGHT";
        }

        const cmd = {
            throttlePercent: currentThrottle,
            gimbalCommand: gimbal,
            activateCatchArms: pendingCatchArms,
            abortMission: pendingAbort,
            commandLabel: pendingAbort ? "FTS_ABORT" : (pendingCatchArms ? "CATCH_ARMS" : lastCommandLabel)
        };

        pendingCatchArms = false;
        pendingAbort = false;
        lastCommandLabel = "HOLD";
        return cmd;
    }

    async function runTick() {
        if (!isRunning) return;

        const command = computeCurrentCommand();
        try {
            const response = await fetch(`/api/argus/missions/${missionId}/step`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(command)
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const state = await response.json();
            scope.pushPoint(state.closDeviationMeters, state.altitudeMeters);
            updateHud(state);
            scope.render(state);
            if (scene3d) scene3d.updateTelemetry(state);
            
            if (window.kesslerAudio) {
                window.kesslerAudio.updateRocketEngine(
                    state.throttlePercent, state.altitudeMeters, state.dynamicPressureKpa, state.maxQLimitKpa
                );
            }

            if (!highAltMusicStarted
                    && state.status === "IN_FLIGHT"
                    && (Number(state.altitudeMeters) || 0) >= HIGH_ALT_MUSIC_THRESHOLD_M) {
                highAltMusicStarted = true;
                if (window.kesslerAudio && typeof window.kesslerAudio.startHighAltitudeTheme === "function") {
                    window.kesslerAudio.startHighAltitudeTheme();
                }
            }

            if (command.commandLabel !== "HOLD") {
                appendLog(`[T+${state.flightTimeSec.toFixed(1)}s] FCS-1 CMD: ${command.commandLabel}`);
            }

            if (state.status === "RECOVERED" || state.status === "LOST" || state.status === "LUNAR_TRANSIT") {
                finalizeFlightUi(state);
                return;
            }

            tickTimer = setTimeout(runTick, 115);
        } catch (err) {
            isRunning = false;
            setControlsEnabled(false);
            appendLog(`[ERROR] ARGUS TELEMETRY LINK INTERRUPTED: ${err.message}`);
            setOverlayBoth("ARGUS LINK ERROR", "#ff3b30");
        }
    }

    function finalizeFlightUi(state) {
        isRunning = false;
        if (tickTimer) clearTimeout(tickTimer);
        setControlsEnabled(false);
        btnIgnite.style.display = "none";
        btnEval.style.display = "inline-block";
        appendLog(`[FINAL] ${state.status}: ${state.eventMessage}`);

        if (window.kesslerAudio) {
            window.kesslerAudio.stopRocketEngine(0.8);
            if (state.status !== "LUNAR_TRANSIT" && typeof window.kesslerAudio.stopHighAltitudeTheme === "function") {
                window.kesslerAudio.stopHighAltitudeTheme(0.45);
            }
            if (state.status === "LOST") {
                window.kesslerAudio.playExplosionAndSignalLoss(isOverride);
            } else if (state.status === "LUNAR_TRANSIT") {
                // KEEP 5km FLIGHT THEME PLAYING CONTINUOUSLY INTO LUNAR VICTORY SCREEN
                //window.kesslerAudio.playLunarDepartureChime();
            } else {
                window.kesslerAudio.stopWalkoutAudio(1.2);
            }
        }
    }

    async function fireIgnition() {
        btnIgnite.disabled = true;
        appendLog("[ARGUS] INITIALIZING MAIN ENGINE IGNITION...");

        try {
            const response = await fetch(`/api/argus/missions/${missionId}/start`, {
                method: "POST",
                credentials: "same-origin"
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const state = await response.json();
            scope.resetTrail();
            scope.pushPoint(state.closDeviationMeters, state.altitudeMeters);
            if (scene3d) {
                scene3d.resetTrail();
                scene3d.updateTelemetry(state);
            }
            updateHud(state);
            scope.render(state);

            if (state.status === "RECOVERED" || state.status === "LOST") {
                finalizeFlightUi(state);
                return;
            }

            isRunning = true;
            setControlsEnabled(true);
            btnIgnite.style.display = "none";
            appendLog("[FCS-1] LIFTOFF CONFIRMED — CLOS CONTROL LOOP ENGAGED.");

            if (window.kesslerAudio) {
                window.kesslerAudio.startRocketEngine();
                window.kesslerAudio.updateRocketEngine(
                    state.throttlePercent, state.altitudeMeters, state.dynamicPressureKpa, state.maxQLimitKpa
                );
            }

            highAltMusicStarted = false;
            tickTimer = setTimeout(runTick, 115);
        } catch (err) {
            btnIgnite.disabled = false;
            appendLog(`[ERROR] IGNITION FAILED: ${err.message}`);
        }
    }

    function startCountdown() {
        if (isRunning || isCountingDown || isUiBlocked()) return;
        isCountingDown = true;
        btnIgnite.disabled = true;

        if (window.kesslerAudio) {
            window.kesslerAudio.playPreLaunchWarmup();
        }

        const counts = ["T-3... PRESSURIZING PROPELLANT TANKS", "T-2... FCS-1 GYROS LOCKED", "T-1... IGNITION SEQUENCE START"];
        counts.forEach((msg, idx) => {
            setTimeout(() => {
                setOverlayBoth(msg, "#ffb000");
                scope.render(null);
                appendLog(`[COUNTDOWN] ${msg}`);
                if (window.kesslerAudio) window.kesslerAudio.playTelemetryTick(idx === 2);
            }, idx * 750);
        });

        setTimeout(() => {
            isCountingDown = false;
            fireIgnition();
        }, counts.length * 750);
    }

    // EXPOSE COUNTDOWN HOOK SO STEP 3B WALKOUT CAN TRIGGER LAUNCH AUTOMATICALLY
    window.xs01StartCountdown = startCountdown;

    function launchWithWalkout() {
        if (isRunning || isCountingDown || window.kesslerWalkoutActive) return;

        if (isOverride && !walkoutPlayed) {
            showRetroConfirm(
                "!!! CRITICAL PREFLIGHT OVERRIDE WARNING !!!",
                "THEORY AUDIT DETECTED NON-NOMINAL LAUNCH PARAMETERS.<br>" +
                "FORCING IGNITION CARRIES EXTREME RISK OF CATASTROPHIC FAILURE AND LOSS OF CREW.<br><br>" +
                "CONFIRM MANUAL OVERRIDE AND PROCEED TO IGNITION?",
                "FORCE IGNITION [OVERRIDE]",
                "HOLD LAUNCH [CANCEL]",
                true,
                () => { triggerWalkoutSequence(); }
            );
            return;
        }

        triggerWalkoutSequence();
    }

    function triggerWalkoutSequence() {
        if (!walkoutPlayed && typeof window.xs01PlayWalkout === "function" && scene3d) {
            walkoutPlayed = true;
            setActiveView("3D");
            btnIgnite.disabled = true;
            window.xs01PlayWalkout({
                onComplete: () => {
                    btnIgnite.disabled = false;
                    startCountdown();
                }
            });
            return;
        }
        startCountdown();
    }

    async function loadArchivedMission() {
        btnIgnite.style.display = "none";
        setControlsEnabled(false);
        btnEval.style.display = "inline-block";

        try {
            const [stateRes, logsRes] = await Promise.all([
                fetch(`/api/argus/missions/${missionId}/state`, { credentials: "same-origin" }),
                fetch(`/api/argus/missions/${missionId}/telemetry`, { credentials: "same-origin" })
            ]);
            const state = await stateRes.json();
            const logs = await logsRes.json();

            scope.setTrailFromLogs(logs);
            if (scene3d) {
                scene3d.setTrailFromLogs(logs);
                scene3d.updateTelemetry(state);
            }
            updateHud(state);
            scope.render(state);
            appendLog(`[ARCHIVE] LOADED ${logs.length} TELEMETRY SAMPLES FROM POSTGRESQL.`);
        } catch (err) {
            appendLog(`[ERROR] FAILED TO LOAD ARCHIVE: ${err.message}`);
        }
    }

    // VIEW SWITCHER & CAMERA BUTTONS
    if (btnView3d) btnView3d.addEventListener("click", () => setActiveView("3D"));
    if (btnView2d) btnView2d.addEventListener("click", () => setActiveView("2D"));
    if (btnCamMode) {
        btnCamMode.addEventListener("click", () => {
            if (!scene3d) return;
            scene3d.cycleCameraMode();
            btnCamMode.textContent = `CAM [C]: ${scene3d.getCameraModeLabel()}`;
        });
    }

    // KEYBOARD CONTROLS
    document.addEventListener("keydown", (e) => {
        if (isUiBlocked()) return;

        if (e.code === "KeyV") {
            setActiveView(activeView === "3D" ? "2D" : "3D");
            return;
        }
        if (e.code === "KeyC" && activeView === "3D" && scene3d) {
            scene3d.cycleCameraMode();
            if (btnCamMode) btnCamMode.textContent = `CAM [C]: ${scene3d.getCameraModeLabel()}`;
            return;
        }

        if (!isRunning) {
            if (e.code === "Enter" && !isCountingDown && btnIgnite.style.display !== "none") {
                launchWithWalkout();
            }
            return;
        }

        if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
            e.preventDefault();
        }

        keysHeld.add(e.code);

        if (e.code === "Space") {
            pendingCatchArms = true;
        } else if (e.code === "Digit0" || e.code === "KeyZ") {
            currentThrottle = 0;
            lastCommandLabel = "MECO_THROTTLE_0";
        } else if (e.code === "Digit1" || e.code === "KeyF") {
            currentThrottle = 100;
            lastCommandLabel = "FULL_THROTTLE_100";
        } else if (e.code === "KeyX") {
            pendingAbort = true;
        }
    });

    document.addEventListener("keyup", (e) => {
        keysHeld.delete(e.code);
    });

    btnIgnite.addEventListener("click", launchWithWalkout);

    const btnReplayWalkout = document.getElementById("btn-replay-walkout");
    if (btnReplayWalkout) {
        btnReplayWalkout.addEventListener("click", () => {
            if (isRunning || isCountingDown || window.kesslerWalkoutActive) return;
            if (typeof window.xs01PlayWalkout === "function" && scene3d) {
                setActiveView("3D");
                window.xs01PlayWalkout({ onComplete: () => {} });
            }
        });
    }
    
    btnCatch.addEventListener("click", () => { pendingCatchArms = true; });
    btnAbort.addEventListener("click", () => {
        showRetroConfirm(
            "FTS ARMED // FLIGHT TERMINATION SYSTEM",
            "CONFIRM FLIGHT TERMINATION SYSTEM (FTS) ACTIVATION?<br>THIS WILL IMMEDIATELY DESTROY THE LAUNCH VEHICLE AND TERMINATE THE MISSION.",
            "TRIGGER FTS [DESTRUCT]",
            "STAND DOWN [CANCEL]",
            true,
            () => { pendingAbort = true; }
        );
    });
    btnThrottle0.addEventListener("click", () => { currentThrottle = 0; lastCommandLabel = "MECO_THROTTLE_0"; });
    btnThrottle50.addEventListener("click", () => { currentThrottle = 50; lastCommandLabel = "THROTTLE_50"; });
    btnThrottle100.addEventListener("click", () => { currentThrottle = 100; lastCommandLabel = "FULL_THROTTLE_100"; });
    btnEval.addEventListener("click", () => { window.location.href = evalUrl; });

    // INITIALIZATION (DEFAULT TO 3D OPTICAL TRACKER WHEN WEBGL IS AVAILABLE)
    setControlsEnabled(false);
    setActiveView(scene3d ? "3D" : "2D");

    if (initialStatus === "RECOVERED" || initialStatus === "LOST" || initialStatus === "LUNAR_TRANSIT") {
        loadArchivedMission();
    } else {
        scope.render(null);
        appendLog("[ARGUS] TELEMETRY READY. USE [V] TO TOGGLE 3D/2D, [C] TO CYCLE CAMERAS.");
    }
});