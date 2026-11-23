document.addEventListener("DOMContentLoaded", () => {
    const terminal = document.getElementById("terminal");
    const output = document.getElementById("terminal-output");
    const inputRow = document.getElementById("input-row");
    const input = document.getElementById("terminal-input");

    const vehicles = terminal.dataset.vehicles || "0";
    const operators = terminal.dataset.operators || "0";
    const missions = terminal.dataset.missions || "0";
    const targetUrl = terminal.dataset.target || "/operations";

    const commandHistory = [];
    let historyIndex = -1;
    let isBooting = false;

    function printLine(text, cssClass = "") {
        const div = document.createElement("div");
        div.className = "terminal-line" + (cssClass ? " " + cssClass : "");
        div.textContent = text;
        output.appendChild(div);
        terminal.scrollTop = terminal.scrollHeight;
    }

    function printBanner() {
        printLine("KESSLER LABORATORIES, INC. — EXPERIMENTAL SYSTEMS DIVISION", "amber");
        printLine("KSL-UNIX V6 (THOMPSON SHELL) ON PDP-11/45 EMULATION — TTY0");
        printLine("PROGRAM ID: KSL-PNR-01 | SYSTEM: XS-01 | ENGINE: ARGUS", "muted");
        printLine("");
        printLine('TYPE ".START PROCEDURE" (OR "sh pioneer.rc") TO INITIALIZE SYSTEM XS-01.');
        printLine('TYPE "help" FOR AVAILABLE SHELL COMMANDS.', "muted");
        printLine("");
    }

    function runBootProcedure() {
        isBooting = true;
        inputRow.style.display = "none";

        // SIMULATED MAINFRAME BOOT SEQUENCE USING LIVE DATABASE COUNTS
        const steps = [
            { text: "INIT: READING /etc/pioneer.rc ...", cls: "muted", delay: 180 },
            { text: "[OK] MOUNTING CORE MEMORY BANK (64K WORDS) ........... PASS", cls: "", delay: 220 },
            { text: "[OK] CHECKING POSTGRESQL TELEMETRY LINK (PORT 5434) .. ACTIVE", cls: "", delay: 260 },
            { text: `[OK] SYNCING VEHICLE REGISTRY ........................ ${vehicles} UNITS`, cls: "", delay: 220 },
            { text: `[OK] LOADING MISSION ARCHIVES ........................ ${missions} RECORDS`, cls: "", delay: 200 },
            { text: `[OK] VERIFYING SECURITY CLEARANCE TABLE .............. ${operators} OPERATORS`, cls: "", delay: 220 },
            { text: "[OK] CALIBRATING FCS-1 CLOS CONTROL LOOP ............. NOMINAL", cls: "", delay: 240 },
            { text: "[OK] STARTING ARGUS TELEMETRY DAEMON ................. READY", cls: "", delay: 260 },
            { text: "", cls: "", delay: 120 },
            { text: ">> HANDING CONTROL TO OPERATIONS CENTER / SECURITY CLEARANCE...", cls: "amber", delay: 450 }
        ];

        let elapsed = 0;
        steps.forEach((step) => {
            elapsed += step.delay;
            setTimeout(() => printLine(step.text, step.cls), elapsed);
        });

        setTimeout(() => {
            window.location.href = targetUrl;
        }, elapsed + 350);
    }

    function handleCommand(rawCmd) {
        const trimmed = rawCmd.trim();
        printLine("% " + rawCmd);

        if (!trimmed) {
            return;
        }

        commandHistory.push(trimmed);
        historyIndex = commandHistory.length;

        const normalized = trimmed.toLowerCase();

        if (
            normalized === ".start procedure" ||
            normalized === "start" ||
            normalized === "sh pioneer.rc" ||
            normalized === "boot"
        ) {
            runBootProcedure();
            return;
        }

        if (normalized === "help") {
            printLine("AVAILABLE COMMANDS:", "amber");
            printLine("  .START PROCEDURE   initialize XS-01 simulator and launch system");
            printLine("  sh pioneer.rc      alias for .START PROCEDURE");
            printLine("  ls                 list system files in /usr/pioneer");
            printLine("  cat readme.tm      read technical memorandum KSL-XS01-TM-001");
            printLine("  who                show active terminal and registered operators");
            printLine("  status             query live PostgreSQL record counts");
            printLine("  clear              clear CRT phosphor buffer");
            printLine("  login              skip boot sequence and go directly to auth");
            return;
        }

        if (normalized === "ls") {
            printLine("pioneer.rc    README.TM    xs01.bin    fcs1.asm    argus.sys");
            return;
        }

        if (normalized === "cat readme.tm") {
            printLine("------------------------------------------------------------", "muted");
            printLine("KESSLER LABORATORIES, INC. — TECHNICAL MEMORANDUM", "amber");
            printLine("DOC NO: KSL-XS01-TM-001 | CLASSIFICATION: INTERNAL RESEARCH");
            printLine("SUBJECT: XS-01 Experimental Flight Simulation System");
            printLine("SUBSYSTEMS: FCS-1 (CLOS Guidance), ARGUS (Telemetry Engine)");
            printLine("------------------------------------------------------------", "muted");
            return;
        }

        if (normalized === "who") {
            printLine("tty0     kessler-console   Nov 1962");
            printLine(`REGISTERED CLEARANCE ACCOUNTS IN DB: ${operators}`, "muted");
            return;
        }

        if (normalized === "status") {
            printLine(`POSTGRESQL LINK: ONLINE | VEHICLES: ${vehicles} | MISSIONS: ${missions}`);
            return;
        }

        if (normalized === "clear") {
            output.innerHTML = "";
            return;
        }

        if (normalized === "login") {
            window.location.href = targetUrl;
            return;
        }

        // TERSE THOMPSON SHELL STYLE ERROR MESSAGE
        const cmdToken = trimmed.split(/\s+/)[0];
        printLine(`${cmdToken}: not found`, "danger");
    }

    terminal.addEventListener("click", () => {
        if (!isBooting) {
            input.focus();
        }
    });

    input.addEventListener("keydown", (e) => {
        if (isBooting) {
            return;
        }

        if (e.key === "Enter") {
            const value = input.value;
            input.value = "";
            handleCommand(value);
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (historyIndex > 0) {
                historyIndex--;
                input.value = commandHistory[historyIndex];
            }
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            if (historyIndex < commandHistory.length - 1) {
                historyIndex++;
                input.value = commandHistory[historyIndex];
            } else {
                historyIndex = commandHistory.length;
                input.value = "";
            }
        }
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            window.location.href = targetUrl;
        }
    });

    printBanner();
});