document.addEventListener("DOMContentLoaded", () => {
    const powerGate = document.getElementById("power-gate");
    const btnPowerOn = document.getElementById("btn-power-on");
    const btnAudio = document.getElementById("btn-audio-toggle");
    const crtFlash = document.getElementById("crt-flash");
    const terminal = document.getElementById("terminal");
    const output = document.getElementById("terminal-output");
    const inputRow = document.getElementById("input-row");
    const promptEl = document.querySelector(".terminal-prompt");
    const input = document.getElementById("terminal-input");

    const vehicles = terminal.dataset.vehicles || "0";
    const operators = terminal.dataset.operators || "0";
    const missions = terminal.dataset.missions || "0";
    const targetUrl = terminal.dataset.target || "/operations";

    const commandHistory = [];
    let historyIndex = -1;
    let isBooting = false;
    let poweredOn = false;

    // INTERACTIVE SUB-MODES: "SHELL" | "CAT_INPUT" | "ED_CMD" | "ED_APPEND"
    let mode = "SHELL";
    let catSession = null;
    let edSession = null;

    const KNOWN_COMMANDS = [
        ".START PROCEDURE", "help", "ls", "cat", "echo", "touch", "rm",
        "ed", "cc", "as", "pwd", "date", "uname", "who", "status", "clear", "login"
    ];

    // VIRTUAL UNIX FILESYSTEM SEEDED WITH READ-ONLY SYSTEM FILES + PERSISTED USER FILES
    const SYSTEM_FILES = {
        "README.TM": {
            readonly: true,
            owner: "kessler",
            content:
                "------------------------------------------------------------\n" +
                "KESSLER LABORATORIES, INC. — TECHNICAL MEMORANDUM\n" +
                "DOC NO: KSL-XS01-TM-001 | CLASSIFICATION: INTERNAL RESEARCH\n" +
                "SUBJECT: XS-01 Experimental Flight Simulation System\n" +
                "SUBSYSTEMS: FCS-1 (CLOS Guidance), ARGUS (Telemetry Engine)\n" +
                "------------------------------------------------------------"
        },
        "pioneer.rc": {
            readonly: true,
            owner: "root",
            content:
                "# /usr/pioneer/pioneer.rc — SYSTEM BOOT SCRIPT\n" +
                "mount /dev/pg5434 /var/argus\n" +
                "load /usr/pioneer/fcs1.asm -> CORE_BANK_0\n" +
                "exec /usr/pioneer/xs01.bin --clos-mode=MANUAL"
        },
        "fcs1.asm": {
            readonly: true,
            owner: "kessler",
            content:
                "SECTION .TEXT\n" +
                "ORG 0x0100\n" +
                "_CLOS_LOOP:\n" +
                "    IN  AX, [PORT_RADAR_DEV]\n" +
                "    MUL AX, [K_CLOS_GAIN]\n" +
                "    OUT [PORT_GIMBAL_SERVO], AX\n" +
                "    JMP _CLOS_LOOP"
        },
        "telemetry.c": {
            readonly: true,
            owner: "kessler",
            content:
                "/* KSL-16 TELEMETRY SELF-TEST (K&R C) */\n" +
                "main()\n" +
                "{\n" +
                "    printf(\"KESSLER LABS // KSL-16 FLOATING POINT DIAGNOSTIC\\n\");\n" +
                "    printf(\"REF VEHICLE: KSL-X1 VANGUARD (ISP=285s, M0=22700kg)\\n\");\n" +
                "    printf(\"TSIOLKOVSKY DELTA-V: 4401.41 m/s  [NOMINAL]\\n\");\n" +
                "    printf(\"ARGUS BUS LINK: READY FOR LAUNCH SEQUENCE\\n\");\n" +
                "}"
        },
        "argus.sys": {
            readonly: true,
            owner: "root",
            content:
                "ARGUS TELEMETRY DAEMON CONFIG (REV 1.0)\n" +
                "ENDPOINT: /api/argus/missions/{id}/step\n" +
                "STORAGE:  POSTGRESQL 16 (DOCKER PORT 5434)\n" +
                "LOGGING:  INTERVAL=0.9s + ON_OPERATOR_INPUT"
        },
        "xs01.bin": {
            readonly: true,
            executable: true,
            binaryType: "XS01_BOOT",
            owner: "root",
            content:
                "0000000: 7f45 4c46 0101 0100 4b53 4c2d 5853 3031  .ELF....KSL-XS01\n" +
                "0000010: e53f 2b3d 54b6 7d69 d0e8 7e1e eb93 d000  .?+=T.}i..~.....\n" +
                "[BINARY EXECUTABLE — RUN './xs01.bin' OR '.START PROCEDURE']"
        }
    };

    const VFS_STORAGE_KEY = "kessler_unix_user_files_v1";

    function loadUserFiles() {
        try {
            const raw = localStorage.getItem(VFS_STORAGE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch {
            return {};
        }
    }

    function saveUserFiles(files) {
        try {
            localStorage.setItem(VFS_STORAGE_KEY, JSON.stringify(files));
        } catch {
            // IGNORE STORAGE QUOTA ERRORS
        }
    }

    let userFiles = loadUserFiles();

    function getAllFiles() {
        return { ...SYSTEM_FILES, ...userFiles };
    }

    function findFileKey(requestedName) {
        const all = getAllFiles();
        if (all[requestedName]) return requestedName;
        const lower = requestedName.toLowerCase();
        return Object.keys(all).find((k) => k.toLowerCase() === lower) || null;
    }

    function stripQuotes(text) {
        const t = text.trim();
        if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
            return t.slice(1, -1);
        }
        return t;
    }

    function setPrompt(symbol) {
        if (promptEl) promptEl.textContent = symbol;
    }

    function syncAudioLabel() {
        btnAudio.textContent = window.kesslerAudio.isMuted() ? "AUDIO: OFF" : "AUDIO: ON";
    }
    syncAudioLabel();

    btnAudio.addEventListener("click", () => {
        window.kesslerAudio.init();
        window.kesslerAudio.toggleMute();
        syncAudioLabel();
    });

    function printLine(text, cssClass = "") {
        const div = document.createElement("div");
        div.className = "terminal-line" + (cssClass ? " " + cssClass : "");
        div.textContent = text;
        output.appendChild(div);
        terminal.scrollTop = terminal.scrollHeight;
        return div;
    }

    function engageMainframePower() {
        if (poweredOn) return;
        poweredOn = true;

        powerGate.classList.add("hidden");
        crtFlash.classList.add("ignite");
        window.kesslerAudio.playPowerOn();

        const coldBootLines = [
            { text: "KSL-16 ROM MONITOR REV 4.2 — CORE BANK SELF-TEST", cls: "muted", delay: 220 },
            { text: "ADDR 0x0000..0xFFFF FERRITE CORE PARITY CHECK ........... 65536 WORDS OK", cls: "", delay: 200 },
            { text: "MOUNTING MAGNETIC DRUM /dev/drum0 -> /usr/pioneer ....... OK", cls: "", delay: 190 },
            { text: "LINKING POSTGRESQL TELEMETRY BUS [PORT 5434] ............ ACTIVE", cls: "", delay: 210 },
            { text: "STARTING KSL-UNIX V6 (THOMPSON SHELL) ON TTY0", cls: "amber", delay: 220 },
            { text: "", cls: "", delay: 100 },
            { text: "  _  _______ ____ ____  _     _____ ____    _        _    ____  ____  ", cls: "amber", delay: 70 },
            { text: " | |/ / ____/ ___/ ___|| |   | ____|  _ \\  | |      / \\  | __ )/ ___| ", cls: "amber", delay: 70 },
            { text: " | ' /|  _| \\___ \\___ \\| |   |  _| | |_) | | |     / _ \\ |  _ \\\\___ \\ ", cls: "amber", delay: 70 },
            { text: " | . \\| |___ ___) |__) | |___| |___|  _ <  | |___ / ___ \\| |_) |___) |", cls: "amber", delay: 70 },
            { text: " |_|\\_\\_____|____/____/|_____|_____|_| \\_\\ |_____/_/   \\_\\____/|____/ ", cls: "amber", delay: 70 },
            { text: "", cls: "", delay: 90 },
            { text: "PROGRAM: PROJECT PIONEER (KSL-PNR-01) | SYSTEM: XS-01 | ENGINE: ARGUS", cls: "muted", delay: 130 },
            { text: 'TYPE ".START PROCEDURE" (OR "./xs01.bin") TO LAUNCH FLIGHT OPERATIONS.', cls: "", delay: 120 },
            { text: 'TYPE "help" FOR UNIX TOOLS (ed, cc, as, cat, ls, TAB completion).', cls: "muted", delay: 120 },
            { text: "", cls: "", delay: 60 }
        ];

        let elapsed = 320;
        coldBootLines.forEach((item, idx) => {
            elapsed += item.delay;
            setTimeout(() => {
                printLine(item.text, item.cls);
                if (idx < 5) window.kesslerAudio.playTelemetryTick(idx === 4);
            }, elapsed);
        });

        setTimeout(() => {
            inputRow.style.display = "flex";
            input.focus();
        }, elapsed + 120);
    }

    function runBootProcedure() {
        isBooting = true;
        inputRow.style.display = "none";

        window.kesslerAudio.playBootSymphony();

        const progressWrap = document.createElement("div");
        progressWrap.className = "boot-progress-wrap";
        progressWrap.innerHTML = `<div class="boot-progress-bar"><div id="boot-fill" class="boot-progress-fill"></div></div>`;

        const steps = [
            { text: "INIT: EXECUTING /usr/pioneer/pioneer.rc [PID 0014]", cls: "amber", delay: 280, pct: 8 },
            { text: "0x0010  E5 1A 04   LOAD  R0, [PORT_PGSQL_5434]", cls: "muted", delay: 330, pct: 16 },
            { text: "0x0014  B8 7F 00   MOV   AX, 0x7F00 ; CORE_MEMORY_LOCK", cls: "muted", delay: 290, pct: 24 },
            { text: `[OK] POSTGRESQL VEHICLE REGISTRY SYNCED ............... ${vehicles} UNITS`, cls: "", delay: 370, pct: 34 },
            { text: `[OK] MISSION TELEMETRY ARCHIVES INDEXED ............... ${missions} MEMORANDA`, cls: "", delay: 350, pct: 44 },
            { text: `[OK] SECURITY CLEARANCE TABLE VERIFIED ................ ${operators} ACCOUNTS`, cls: "", delay: 350, pct: 54 },
            { text: "0x0100  3D 54 B6   CMP   AX, [GYRO_REF_ZERO]", cls: "muted", delay: 270, pct: 62 },
            { text: "0x0104  E8 7E 1E   CALL  _FCS1_CLOS_CALIBRATE", cls: "muted", delay: 270, pct: 70 },
            { text: "[OK] FCS-1 CLOS GUIDANCE SERVOS ....................... LOCKED", cls: "", delay: 350, pct: 78 },
            { text: "[OK] ARGUS REAL-TIME TELEMETRY DAEMON ................. ARMED", cls: "", delay: 370, pct: 86 },
            { text: "[OK] OPTICAL TRACKING CAMERAS & OSCILLOSCOPE .......... ONLINE", cls: "", delay: 390, pct: 94 },
            { text: "", cls: "", delay: 240, pct: 100 },
            { text: ">> SYSTEM XS-01 ONLINE — SYNCHRONIZING KSL-CR80 CARD READER...", cls: "amber", delay: 420, pct: 100 }
        ];

        printLine("");
        output.appendChild(progressWrap);
        const fillEl = document.getElementById("boot-fill");

        let elapsed = 0;
        steps.forEach((step) => {
            elapsed += step.delay;
            setTimeout(() => {
                printLine(step.text, step.cls);
                if (fillEl) fillEl.style.width = step.pct + "%";
            }, elapsed);
        });

        setTimeout(() => {
            printLine(">> HANDOFF COMPLETE. ENTERING SECURITY CLEARANCE...", "muted");
        }, elapsed + 1400);

        setTimeout(() => {
            window.kesslerAudio.fadeOut(0.55);
        }, elapsed + 2250);

        setTimeout(() => {
            window.location.href = targetUrl;
        }, elapsed + 2850);
    }

    // INTERACTIVE CAT REDIRECTION (cat > file / cat >> file)
    function startCatInput(fileName, isAppend) {
        if (!fileName || fileName.includes("/")) {
            window.kesslerAudio.playErrorBuzz();
            printLine("sh: invalid filename", "danger");
            return;
        }
        const existingKey = findFileKey(fileName);
        if (existingKey && SYSTEM_FILES[existingKey]) {
            window.kesslerAudio.playErrorBuzz();
            printLine(`${existingKey}: cannot create (read-only system file)`, "danger");
            return;
        }

        const targetKey = existingKey || fileName;
        mode = "CAT_INPUT";
        catSession = {
            targetKey,
            isAppend,
            lines: []
        };
        setPrompt(">");
        printLine(`[ENTERING TEXT FOR ${targetKey} — FINISH WITH CTRL+D OR '.' ON NEW LINE]`, "muted");
    }

    function finishCatInput() {
        if (!catSession) return;
        const { targetKey, isAppend, lines } = catSession;
        const joined = lines.join("\n");
        const prevContent = (userFiles[targetKey] && userFiles[targetKey].content) || "";
        const finalContent = isAppend && prevContent.length > 0
            ? (joined ? prevContent + "\n" + joined : prevContent)
            : joined;

        userFiles[targetKey] = {
            readonly: false,
            owner: "operator",
            content: finalContent
        };
        saveUserFiles(userFiles);
        printLine(`[EOF] WROTE ${finalContent.length} BYTES TO ${targetKey}`, "muted");

        catSession = null;
        mode = "SHELL";
        setPrompt("%");
    }

    // CLASSIC UNIX V6 LINE EDITOR (ed)
    function startEd(fileName) {
        if (!fileName) {
            window.kesslerAudio.playErrorBuzz();
            printLine("usage: ed filename", "muted");
            return;
        }
        const existingKey = findFileKey(fileName);
        const entry = existingKey ? getAllFiles()[existingKey] : null;
        const lines = entry && entry.content.length > 0 ? entry.content.split("\n") : [];

        edSession = {
            fileName: existingKey || fileName,
            readonly: Boolean(existingKey && SYSTEM_FILES[existingKey]),
            lines,
            modified: false
        };
        mode = "ED_CMD";
        setPrompt(":");

        if (entry) {
            printLine(String(entry.content.length));
        } else {
            printLine(`?${fileName} [new file]`, "muted");
        }
        printLine("[ed: 'a' append, '.' stop, ',p' print, 'n' numbered, 'd' delete, 'w' write, 'q' quit]", "muted");
    }

    function handleEdLine(rawLine) {
        if (mode === "ED_APPEND") {
            printLine("  " + rawLine);
            if (rawLine === ".") {
                mode = "ED_CMD";
                setPrompt(":");
                return;
            }
            edSession.lines.push(rawLine);
            edSession.modified = true;
            return;
        }

        printLine(": " + rawLine);
        const cmd = rawLine.trim();
        if (!cmd) return;

        if (cmd === "a") {
            mode = "ED_APPEND";
            setPrompt(" ");
            return;
        }

        if (cmd === "p" || cmd === ",p" || cmd === "1,$p") {
            if (edSession.lines.length === 0) {
                printLine("?", "danger");
                return;
            }
            if (cmd === "p") {
                printLine(edSession.lines[edSession.lines.length - 1]);
            } else {
                edSession.lines.forEach((l) => printLine(l));
            }
            return;
        }

        if (cmd === "n" || cmd === ",n") {
            if (edSession.lines.length === 0) {
                printLine("(buffer empty)", "muted");
                return;
            }
            edSession.lines.forEach((l, i) => printLine(`${String(i + 1).padStart(3, " ")}\t${l}`));
            return;
        }

        if (cmd === "d" || /^\d+d$/.test(cmd)) {
            if (edSession.lines.length === 0) {
                printLine("?", "danger");
                return;
            }
            const idx = cmd === "d" ? edSession.lines.length - 1 : parseInt(cmd, 10) - 1;
            if (idx < 0 || idx >= edSession.lines.length) {
                printLine("?", "danger");
                return;
            }
            edSession.lines.splice(idx, 1);
            edSession.modified = true;
            return;
        }

        if (cmd === "w" || cmd === "wq") {
            if (edSession.readonly) {
                window.kesslerAudio.playErrorBuzz();
                printLine("? (read-only system file)", "danger");
                return;
            }
            const content = edSession.lines.join("\n");
            userFiles[edSession.fileName] = {
                readonly: false,
                owner: "operator",
                content
            };
            saveUserFiles(userFiles);
            edSession.modified = false;
            printLine(String(content.length));
            if (cmd === "wq") {
                edSession = null;
                mode = "SHELL";
                setPrompt("%");
            }
            return;
        }

        if (cmd === "q" || cmd === "Q") {
            if (edSession.modified && cmd === "q") {
                printLine("? (unsaved changes — use 'w' to write or 'Q' to force quit)", "amber");
                return;
            }
            edSession = null;
            mode = "SHELL";
            setPrompt("%");
            return;
        }

        if (cmd === "h") {
            printLine("ed commands: a (append) | . (end append) | ,p (print) | n (numbered) | [N]d (delete) | w (write) | q/Q (quit)", "muted");
            return;
        }

        window.kesslerAudio.playErrorBuzz();
        printLine("?", "danger");
    }

    // SIMULATED UNIX V6 C COMPILER (cc) — SUPPORTS -c (.o) AND -o (a.out)
    function handleCc(parts) {
        if (parts.length < 2) {
            printLine("usage: cc [-c] [-o output] file.c", "muted");
            return;
        }

        let compileOnly = false;
        let outName = null;
        let srcArg = null;

        for (let i = 1; i < parts.length; i++) {
            if (parts[i] === "-c") {
                compileOnly = true;
            } else if (parts[i] === "-o" && parts[i + 1]) {
                outName = parts[++i];
            } else if (!parts[i].startsWith("-")) {
                srcArg = parts[i];
            }
        }

        if (!srcArg) {
            window.kesslerAudio.playErrorBuzz();
            printLine("cc: no source file specified", "danger");
            return;
        }

        const srcKey = findFileKey(srcArg);
        if (!srcKey) {
            window.kesslerAudio.playErrorBuzz();
            printLine(`cc: ${srcArg}: not found`, "danger");
            return;
        }

        const src = getAllFiles()[srcKey].content;

        // LINK EXISTING .o OBJECT FILE INTO EXECUTABLE
        if (srcKey.toLowerCase().endsWith(".o")) {
            const entry = getAllFiles()[srcKey];
            const binName = outName || "a.out";
            userFiles[binName] = {
                readonly: false,
                executable: true,
                binaryType: "C_OUT",
                owner: "operator",
                runtimeLines: entry.runtimeLines || ["[PROGRAM EXITED WITH STATUS 0]"],
                content: `PDP-11 A.OUT LINKED FROM ${srcKey} (${(entry.runtimeLines || []).length * 64 + 128} BYTES)`
            };
            saveUserFiles(userFiles);
            window.kesslerAudio.playTelemetryTick(true);
            printLine(`ld: linked ${srcKey} -> ${binName} [OK]`, "amber");
            return;
        }

        if (!src.includes("main")) {
            window.kesslerAudio.playErrorBuzz();
            printLine(`${srcKey}:1: error: undefined symbol '_main'`, "danger");
            return;
        }

        // CHECK FOR UNTERMINATED STRING LITERAL (ODD NUMBER OF QUOTES)
        const quoteCount = (src.match(/"/g) || []).length;
        if (quoteCount % 2 !== 0) {
            window.kesslerAudio.playErrorBuzz();
            printLine(`${srcKey}: error: missing terminating " character`, "danger");
            return;
        }

        // EXTRACT PRINTF OUTPUTS FROM USER OR SYSTEM C CODE
        const runtimeLines = [];
        const printfRegex = /printf\s*\(\s*"([^"]*)"\s*\)/g;
        let match;
        while ((match = printfRegex.exec(src)) !== null) {
            const decoded = match[1].replace(/\\n/g, "\n").replace(/\\t/g, "    ");
            decoded.split("\n").forEach((line, idx, arr) => {
                if (!(idx === arr.length - 1 && line === "")) {
                    runtimeLines.push(line);
                }
            });
        }

        if (runtimeLines.length === 0) {
            runtimeLines.push(`[${srcKey}] main() executed — exit status 0`);
        }

        if (compileOnly) {
            const objName = outName || srcKey.replace(/\.c$/i, "") + ".o";
            userFiles[objName] = {
                readonly: false,
                executable: false,
                binaryType: "C_OBJ",
                owner: "operator",
                runtimeLines,
                content: `PDP-11 RELOCATABLE OBJECT (${objName}) — SYMBOLS: _main _printf`
            };
            saveUserFiles(userFiles);
            window.kesslerAudio.playTelemetryTick(false);
            printLine(`cc: compiled ${srcKey} -> ${objName} (relocatable object)`, "muted");
            return;
        }

        const binName = outName || "a.out";
        userFiles[binName] = {
            readonly: false,
            executable: true,
            binaryType: "C_OUT",
            owner: "operator",
            runtimeLines,
            content: `0000000: 0701 0040 0000 0020 4b53 4c2d 4343 0000  ...@... KSL-CC..\n[PDP-11 A.OUT EXECUTABLE FROM ${srcKey} — RUN './${binName}']`
        };
        saveUserFiles(userFiles);
        window.kesslerAudio.playTelemetryTick(true);
        printLine(`cc: ${srcKey} -> ${binName} (${runtimeLines.length * 48 + 128} bytes) [OK]`, "amber");
    }

    // SIMULATED KSL-16 ASSEMBLER (as)
    function handleAs(parts) {
        if (parts.length < 2) {
            printLine("usage: as [-o output] file.asm", "muted");
            return;
        }

        let outName = "a.out";
        let srcArg = null;
        for (let i = 1; i < parts.length; i++) {
            if (parts[i] === "-o" && parts[i + 1]) {
                outName = parts[++i];
            } else if (!parts[i].startsWith("-")) {
                srcArg = parts[i];
            }
        }

        const srcKey = srcArg ? findFileKey(srcArg) : null;
        if (!srcKey) {
            window.kesslerAudio.playErrorBuzz();
            printLine(`as: ${srcArg || ""}: not found`, "danger");
            return;
        }

        const asmLines = getAllFiles()[srcKey].content
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean);

        const traceLines = [
            `[KSL-16 EXEC] LOADING ${outName} (${asmLines.length * 4} BYTES CORE IMAGE)`,
            ...asmLines.slice(0, 6).map((l, i) => `  0x${(0x0100 + i * 4).toString(16).toUpperCase().padStart(4, "0")}  EXEC  ${l}`),
            `[REGISTERS] AX=0x04A2  BX=0x001F  CLOS_GAIN=1.25  FLAGS=ZF0`,
            `[HALT] PROCESS EXITED NORMALLY (0x0000)`
        ];

        userFiles[outName] = {
            readonly: false,
            executable: true,
            binaryType: "ASM_OUT",
            owner: "operator",
            runtimeLines: traceLines,
            content: `0000000: e53f 2b3d 54b6 7d69 4b53 4c2d 4153 4d00  .?+=T.}iKSL-ASM.\n[KSL-16 ASSEMBLED BINARY FROM ${srcKey} — RUN './${outName}']`
        };
        saveUserFiles(userFiles);
        window.kesslerAudio.playTelemetryTick(true);
        printLine(`as: assembled ${srcKey} -> ${outName} (${asmLines.length} ops) [OK]`, "amber");
    }

    function executeBinary(fileKey) {
        const entry = getAllFiles()[fileKey];
        if (!entry) return false;

        if (entry.binaryType === "C_OBJ") {
            window.kesslerAudio.playErrorBuzz();
            printLine(`${fileKey}: cannot execute relocatable object (link with 'cc ${fileKey}')`, "danger");
            return true;
        }

        if (!entry.executable) {
            window.kesslerAudio.playErrorBuzz();
            printLine(`${fileKey}: permission denied (not executable)`, "danger");
            return true;
        }

        if (entry.binaryType === "XS01_BOOT") {
            runBootProcedure();
            return true;
        }

        const lines = entry.runtimeLines || [];
        lines.forEach((line, idx) => {
            setTimeout(() => {
                printLine(line, entry.binaryType === "ASM_OUT" && idx === 0 ? "amber" : "");
                window.kesslerAudio.playTelemetryTick(idx === lines.length - 1);
            }, idx * 70);
        });
        return true;
    }

    function handleEcho(argsStr) {
        const appendIdx = argsStr.indexOf(">>");
        const overwriteIdx = appendIdx === -1 ? argsStr.indexOf(">") : -1;

        if (appendIdx !== -1 || overwriteIdx !== -1) {
            const isAppend = appendIdx !== -1;
            const splitPos = isAppend ? appendIdx : overwriteIdx;
            const textPart = stripQuotes(argsStr.slice(0, splitPos));
            const fileName = argsStr.slice(splitPos + (isAppend ? 2 : 1)).trim().split(/\s+/)[0];

            if (!fileName || fileName.includes("/")) {
                window.kesslerAudio.playErrorBuzz();
                printLine("sh: invalid redirect filename", "danger");
                return;
            }

            const existingKey = findFileKey(fileName);
            if (existingKey && SYSTEM_FILES[existingKey]) {
                window.kesslerAudio.playErrorBuzz();
                printLine(`${existingKey}: cannot create (read-only system file)`, "danger");
                return;
            }

            const targetKey = existingKey || fileName;
            const prevContent = (userFiles[targetKey] && userFiles[targetKey].content) || "";
            const newContent = isAppend && prevContent.length > 0
                ? prevContent + "\n" + textPart
                : textPart;

            userFiles[targetKey] = {
                readonly: false,
                owner: "operator",
                content: newContent
            };
            saveUserFiles(userFiles);
            printLine(`[OK] WROTE ${textPart.length} BYTES TO ${targetKey}`, "muted");
            return;
        }

        printLine(stripQuotes(argsStr));
    }

    // TAB AUTOCOMPLETION FOR COMMANDS AND VIRTUAL FILES
    function handleTabCompletion() {
        if (mode !== "SHELL") return;
        const val = input.value;
        const hasSpace = val.includes(" ");

        if (!hasSpace) {
            const prefix = val.toLowerCase();
            const execCandidates = Object.entries(getAllFiles())
                .filter(([, meta]) => meta.executable)
                .map(([name]) => "./" + name);
            const pool = [...KNOWN_COMMANDS, ...execCandidates];
            const matches = pool.filter((item) => item.toLowerCase().startsWith(prefix));
            applyCompletion(matches, "");
            return;
        }

        const lastSpaceIdx = val.lastIndexOf(" ");
        const before = val.slice(0, lastSpaceIdx + 1);
        const partial = val.slice(lastSpaceIdx + 1);
        const fileKeys = Object.keys(getAllFiles());
        const matches = fileKeys.filter((k) => k.toLowerCase().startsWith(partial.toLowerCase()));
        applyCompletion(matches, before);
    }

    function applyCompletion(matches, prefixKeep) {
        if (matches.length === 0) {
            window.kesslerAudio.playTelemetryTick(false);
            return;
        }
        if (matches.length === 1) {
            input.value = prefixKeep + matches[0];
            window.kesslerAudio.playKeyClick();
            return;
        }
        // FILL COMMON PREFIX AND LIST CANDIDATES
        let common = matches[0];
        for (let i = 1; i < matches.length; i++) {
            while (!matches[i].toLowerCase().startsWith(common.toLowerCase()) && common.length > 0) {
                common = common.slice(0, -1);
            }
        }
        if (common.length > 0) {
            input.value = prefixKeep + common;
        }
        printLine("% " + input.value);
        printLine(matches.join("    "), "muted");
        window.kesslerAudio.playTelemetryTick(false);
    }

    function handleCommand(rawCmd) {
        const trimmed = rawCmd.trim();
        printLine("% " + rawCmd);

        if (!trimmed) return;

        commandHistory.push(trimmed);
        historyIndex = commandHistory.length;

        const normalized = trimmed.toLowerCase();
        const parts = trimmed.split(/\s+/);
        const cmd = parts[0].toLowerCase();

        if (
            normalized === ".start procedure" ||
            normalized === "start" ||
            normalized === "sh pioneer.rc" ||
            normalized === "boot"
        ) {
            runBootProcedure();
            return;
        }

        // DIRECT BINARY EXECUTION: ./a.out, a.out, ./xs01.bin
        const execCandidate = parts[0].startsWith("./") ? parts[0].slice(2) : parts[0];
        const execKey = findFileKey(execCandidate);
        if (execKey && (parts[0].startsWith("./") || getAllFiles()[execKey].executable || execKey.endsWith(".o"))) {
            executeBinary(execKey);
            return;
        }

        if (cmd === "help") {
            printLine("AVAILABLE KSL-UNIX V6 COMMANDS (TAB AUTOCOMPLETE ENABLED):", "amber");
            printLine("  .START PROCEDURE       launch XS-01 boot sequence & analog telemetry");
            printLine("  ls [-l]                list files in /usr/pioneer");
            printLine("  cat <file>             display file  |  cat > f / cat >> f (write)");
            printLine("  ed <file>              classic Unix line editor (a, ., ,p, n, d, w, q)");
            printLine("  cc [-c] [-o f] src.c   K&R C compiler -> a.out (try: cc telemetry.c)");
            printLine("  as [-o f] src.asm      KSL-16 assembler -> a.out (try: as fcs1.asm)");
            printLine("  ./a.out                execute compiled C or assembled binary");
            printLine("  echo <text> [>|>> f]   print text or redirect into custom file");
            printLine("  touch | rm             create or remove user files on drum");
            printLine("  pwd | date | uname     system directory, 1975 clock, kernel version");
            printLine("  who | status           active terminal & live PostgreSQL counters");
            printLine("  clear | login          clear CRT buffer / jump to card reader");
            return;
        }

        if (cmd === "ls") {
            const all = getAllFiles();
            const keys = Object.keys(all);
            if (parts[1] === "-l") {
                printLine(`total ${keys.length}`, "muted");
                keys.forEach((name) => {
                    const entry = all[name];
                    const perms = entry.executable
                        ? (entry.readonly ? "-r-xr-xr-x" : "-rwxr-xr-x")
                        : (entry.readonly ? "-r--r--r--" : "-rw-r--r--");
                    const size = String(entry.content.length).padStart(5, " ");
                    const owner = entry.owner.padEnd(8, " ");
                    printLine(`${perms}  1 ${owner}  ${size} Nov 26 1975  ${name}`);
                });
            } else {
                printLine(keys.join("    "));
            }
            return;
        }

        if (cmd === "cat") {
            // HANDLE INTERACTIVE REDIRECTION: cat > file OR cat >> file
            const catRest = trimmed.slice(3).trim();
            if (catRest.startsWith(">>")) {
                startCatInput(catRest.slice(2).trim().split(/\s+/)[0], true);
                return;
            }
            if (catRest.startsWith(">")) {
                startCatInput(catRest.slice(1).trim().split(/\s+/)[0], false);
                return;
            }
            if (parts.length < 2) {
                printLine("usage: cat file  |  cat > file  |  cat >> file", "muted");
                return;
            }
            const key = findFileKey(parts[1]);
            if (!key) {
                window.kesslerAudio.playErrorBuzz();
                printLine(`cat: can't open ${parts[1]}`, "danger");
                return;
            }
            const content = getAllFiles()[key].content;
            if (!content) {
                printLine("(empty file)", "muted");
                return;
            }
            content.split("\n").forEach((line) => printLine(line));
            return;
        }

        if (cmd === "ed") {
            startEd(parts[1]);
            return;
        }

        if (cmd === "cc") {
            handleCc(parts);
            return;
        }

        if (cmd === "as") {
            handleAs(parts);
            return;
        }

        if (cmd === "echo") {
            handleEcho(trimmed.slice(4).trim());
            return;
        }

        if (cmd === "touch") {
            if (parts.length < 2) {
                printLine("usage: touch filename", "muted");
                return;
            }
            const fileName = parts[1];
            const existingKey = findFileKey(fileName);
            if (existingKey && SYSTEM_FILES[existingKey]) {
                window.kesslerAudio.playErrorBuzz();
                printLine(`touch: ${existingKey}: read-only system file`, "danger");
                return;
            }
            if (!existingKey) {
                userFiles[fileName] = { readonly: false, owner: "operator", content: "" };
                saveUserFiles(userFiles);
            }
            printLine(`[OK] FILE READY: ${existingKey || fileName}`, "muted");
            return;
        }

        if (cmd === "rm") {
            if (parts.length < 2) {
                printLine("usage: rm filename", "muted");
                return;
            }
            const key = findFileKey(parts[1]);
            if (!key) {
                window.kesslerAudio.playErrorBuzz();
                printLine(`rm: ${parts[1]} nonexistent`, "danger");
                return;
            }
            if (SYSTEM_FILES[key]) {
                window.kesslerAudio.playErrorBuzz();
                printLine(`rm: ${key}: permission denied (read-only drum)`, "danger");
                return;
            }
            delete userFiles[key];
            saveUserFiles(userFiles);
            printLine(`[OK] REMOVED ${key}`, "muted");
            return;
        }

        if (cmd === "pwd") {
            printLine("/usr/pioneer");
            return;
        }

        if (cmd === "uname") {
            printLine("KSL-UNIX V6 ksl16-tty0 1975 PDP-11/45 (THOMPSON SHELL)");
            return;
        }

        if (cmd === "date") {
            const now = new Date();
            const hhmmss = now.toTimeString().slice(0, 8);
            printLine(`Wed Nov 26 ${hhmmss} EST 1975`);
            return;
        }

        if (cmd === "who" || cmd === "whoami") {
            printLine("tty0     kessler-console   Nov 26 1975");
            printLine(`REGISTERED CLEARANCE ACCOUNTS IN DB: ${operators}`, "muted");
            return;
        }

        if (cmd === "status") {
            printLine(`POSTGRESQL LINK: ONLINE | VEHICLES: ${vehicles} | MISSIONS: ${missions}`);
            return;
        }

        if (cmd === "clear") {
            output.innerHTML = "";
            return;
        }

        if (cmd === "login") {
            window.kesslerAudio.fadeOut(0.25);
            setTimeout(() => { window.location.href = targetUrl; }, 260);
            return;
        }

        window.kesslerAudio.playErrorBuzz();
        printLine(`${parts[0]}: not found`, "danger");
    }

    btnPowerOn.addEventListener("click", engageMainframePower);

    terminal.addEventListener("click", () => {
        if (poweredOn && !isBooting) input.focus();
    });

    input.addEventListener("keydown", (e) => {
        if (isBooting) return;

        // CTRL+D TERMINATES INTERACTIVE CAT INPUT
        if (e.ctrlKey && e.key.toLowerCase() === "d" && mode === "CAT_INPUT") {
            e.preventDefault();
            finishCatInput();
            return;
        }

        if (e.key === "Tab") {
            e.preventDefault();
            handleTabCompletion();
            return;
        }

        if (e.key === "Enter") {
            window.kesslerAudio.playTelemetryTick(true);
            const value = input.value;
            input.value = "";

            if (mode === "CAT_INPUT") {
                printLine("> " + value);
                if (value === ".") {
                    finishCatInput();
                } else {
                    catSession.lines.push(value);
                }
                return;
            }

            if (mode === "ED_CMD" || mode === "ED_APPEND") {
                handleEdLine(value);
                return;
            }

            handleCommand(value);
        } else if (e.key === "ArrowUp" && mode === "SHELL") {
            e.preventDefault();
            if (historyIndex > 0) {
                historyIndex--;
                input.value = commandHistory[historyIndex];
            }
        } else if (e.key === "ArrowDown" && mode === "SHELL") {
            e.preventDefault();
            if (historyIndex < commandHistory.length - 1) {
                historyIndex++;
                input.value = commandHistory[historyIndex];
            } else {
                historyIndex = commandHistory.length;
                input.value = "";
            }
        } else if (e.key.length === 1 || e.key === "Backspace") {
            window.kesslerAudio.playKeyClick();
        }
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            window.location.href = targetUrl;
        } else if (!poweredOn && e.key === "Enter") {
            engageMainframePower();
        }
    });
});