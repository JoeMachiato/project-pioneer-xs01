document.addEventListener("DOMContentLoaded", () => {
    const root = document.getElementById("simulator-root");
    const canvas = document.getElementById("xs01-canvas");
    if (!root || !canvas) {
        return;
    }

    const missionId = root.dataset.missionId;
    const initialStatus = root.dataset.initialStatus;
    const evalUrl = root.dataset.evalUrl;

    const scope = new Xs01Oscilloscope(canvas);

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

    // LIVE CONTROL STATE
    let isRunning = false;
    let isCountingDown = false;
    let currentThrottle = 100;
    let pendingCatchArms = false;
    let pendingAbort = false;
    let lastCommandLabel = "HOLD";
    let tickTimer = null;

    const keysHeld = new Set();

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
        if (!state) {
            return;
        }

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

        // EVENT BANNER STYLING
        elEventStrip.textContent = state.eventMessage || "TELEMETRY ACTIVE";
        elEventStrip.className = "event-strip";
        if (state.status === "LOST" || maxQ > maxQLim * 0.9) {
            elEventStrip.classList.add("danger");
        } else if (state.catchWindowActive || !state.targetAltitudeReached) {
            elEventStrip.classList.add("amber");
        }

        // CATCH WINDOW INDICATOR
        if (state.catchWindowActive) {
            elCatchIndicator.classList.add("active");
            elCatchIndicator.textContent = ">> CATCH WINDOW OPEN — PRESS [SPACE] TO CATCH BOOSTER <<";
            scope.setOverlay("CATCH WINDOW ACTIVE — TRIGGER ARMS [SPACE]", "#33ff66");
        } else if (state.status === "RECOVERED") {
            elCatchIndicator.classList.remove("active");
            elCatchIndicator.textContent = "BOOSTER SAFELY RECOVERED BY TOWER ARMS";
            scope.setOverlay("MISSION SUCCESS — BOOSTER RECOVERED", "#33ff66");
        } else if (state.status === "LOST") {
            elCatchIndicator.classList.remove("active");
            elCatchIndicator.textContent = "SIGNAL LOST — VEHICLE TERMINATED";
            scope.setOverlay("SIGNAL LOST — MISSION TERMINATED", "#ff3b30");
        } else {
            elCatchIndicator.classList.remove("active");
            elCatchIndicator.textContent = state.targetAltitudeReached
                ? "DESCEND TO 10–150m | SPEED < 40 m/s | CLOS WITHIN ±30m"
                : "CLIMB ABOVE 2000m TARGET GATE FIRST";
            scope.setOverlay("", "#33ff66");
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
        if (!isRunning) {
            return;
        }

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

            if (command.commandLabel !== "HOLD") {
                appendLog(`[T+${state.flightTimeSec.toFixed(1)}s] FCS-1 CMD: ${command.commandLabel}`);
            }

            if (state.status === "RECOVERED" || state.status === "LOST") {
                finalizeFlightUi(state);
                return;
            }

            // CHAIN NEXT TICK AFTER CURRENT RESPONSE TO PREVENT REQUEST OVERLAP
            tickTimer = setTimeout(runTick, 115);
        } catch (err) {
            isRunning = false;
            setControlsEnabled(false);
            appendLog(`[ERROR] ARGUS TELEMETRY LINK INTERRUPTED: ${err.message}`);
            scope.setOverlay("ARGUS LINK ERROR", "#ff3b30");
        }
    }

    function finalizeFlightUi(state) {
        isRunning = false;
        if (tickTimer) {
            clearTimeout(tickTimer);
        }
        setControlsEnabled(false);
        btnIgnite.style.display = "none";
        btnEval.style.display = "inline-block";
        appendLog(`[FINAL] ${state.status}: ${state.eventMessage}`);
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
            tickTimer = setTimeout(runTick, 115);
        } catch (err) {
            btnIgnite.disabled = false;
            appendLog(`[ERROR] IGNITION FAILED: ${err.message}`);
        }
    }

    function startCountdown() {
        if (isRunning || isCountingDown) {
            return;
        }
        isCountingDown = true;
        btnIgnite.disabled = true;

        const counts = ["T-3... PRESSURIZING PROPELLANT TANKS", "T-2... FCS-1 GYROS LOCKED", "T-1... IGNITION SEQUENCE START"];
        counts.forEach((msg, idx) => {
            setTimeout(() => {
                scope.setOverlay(msg, "#ffb000");
                scope.render(null);
                appendLog(`[COUNTDOWN] ${msg}`);
            }, idx * 750);
        });

        setTimeout(() => {
            isCountingDown = false;
            fireIgnition();
        }, counts.length * 750);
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
            updateHud(state);
            scope.render(state);
            appendLog(`[ARCHIVE] LOADED ${logs.length} TELEMETRY SAMPLES FROM POSTGRESQL.`);
        } catch (err) {
            appendLog(`[ERROR] FAILED TO LOAD ARCHIVE: ${err.message}`);
        }
    }

    // KEYBOARD CONTROLS (PREVENT PAGE SCROLLING ON ARROWS AND SPACE)
    document.addEventListener("keydown", (e) => {
        if (!isRunning) {
            if (e.code === "Enter" && !isCountingDown && btnIgnite.style.display !== "none") {
                startCountdown();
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

    // BUTTON HANDLERS
    btnIgnite.addEventListener("click", startCountdown);
    btnCatch.addEventListener("click", () => { pendingCatchArms = true; });
    btnAbort.addEventListener("click", () => {
        if (confirm("TRIGGER FLIGHT TERMINATION SYSTEM (FTS)? VEHICLE WILL BE DESTROYED.")) {
            pendingAbort = true;
        }
    });
    btnThrottle0.addEventListener("click", () => { currentThrottle = 0; lastCommandLabel = "MECO_THROTTLE_0"; });
    btnThrottle50.addEventListener("click", () => { currentThrottle = 50; lastCommandLabel = "THROTTLE_50"; });
    btnThrottle100.addEventListener("click", () => { currentThrottle = 100; lastCommandLabel = "FULL_THROTTLE_100"; });
    btnEval.addEventListener("click", () => { window.location.href = evalUrl; });

    // INITIALIZATION
    setControlsEnabled(false);
    if (initialStatus === "RECOVERED" || initialStatus === "LOST") {
        loadArchivedMission();
    } else {
        scope.render(null);
        appendLog("[ARGUS] TELEMETRY READY. PRESS [INITIATE COUNTDOWN] OR [ENTER] TO LAUNCH.");
    }
});