document.addEventListener("DOMContentLoaded", () => {
    const vehicleSelect = document.getElementById("vehicleId");
    const fuelInput = document.getElementById("loadedFuelKg");

    // AUTO-SUGGEST MAX TANK CAPACITY WHEN SWITCHING VEHICLE IN SETUP FORM
    if (vehicleSelect && fuelInput) {
        vehicleSelect.addEventListener("change", () => {
            const selectedOption = vehicleSelect.options[vehicleSelect.selectedIndex];
            if (selectedOption && selectedOption.dataset.fuel) {
                fuelInput.value = selectedOption.dataset.fuel;
            }
        });
    }

    const eqRows = document.querySelectorAll("#equation-console .eq-row");
    const asmConsole = document.getElementById("asm-compiler-console");
    const alertsPanel = document.getElementById("alerts-panel");
    const launchBtn = document.getElementById("launch-btn");

    if (!asmConsole || eqRows.length === 0) {
        return;
    }

    // PROGRESSIVELY REVEAL SOLVED PHYSICS EQUATIONS
    eqRows.forEach((row, index) => {
        setTimeout(() => {
            row.classList.add("visible");
            row.scrollIntoView({ block: "nearest" });
        }, 120 * (index + 1));
    });

    // SIMULATE 1970S ASSEMBLY-TO-MACHINE-CODE TRANSLATION
    const cpu = asmConsole.dataset.cpu || "KSL-16";
    const rawAsm = (asmConsole.dataset.asm || "").trim();
    const asmLines = rawAsm.split(/\r?\n/).filter(line => line.trim().length > 0);

    const opcodeMap = {
        "MOV": "B8", "IN": "E5", "OUT": "E7", "CMP": "3D",
        "SUB": "2D", "ADD": "05", "JZ": "74", "JGE": "7D",
        "JMP": "EB", "CALL": "E8", "SECTION": "00", "ORG": "FF"
    };

    function appendAsmLine(html) {
        const div = document.createElement("div");
        div.className = "asm-stream-line";
        div.innerHTML = html;
        asmConsole.appendChild(div);
        asmConsole.scrollTop = asmConsole.scrollHeight;
    }

    appendAsmLine(`<span class="asm-addr">ASSEMBLER TARGET: ${cpu} // PASS 1 SYMBOL TABLE</span>`);

    let address = 0x0100;
    asmLines.forEach((line, idx) => {
        setTimeout(() => {
            const trimmed = line.trim();
            const token = trimmed.split(/\s+/)[0].toUpperCase().replace(":", "");
            const op = opcodeMap[token] || "90";
            const byte2 = ((address + idx * 17) & 0xFF).toString(16).toUpperCase().padStart(2, "0");
            const byte3 = ((trimmed.length * 13) & 0xFF).toString(16).toUpperCase().padStart(2, "0");
            const addrHex = "0x" + address.toString(16).toUpperCase().padStart(4, "0");

            const safeLine = trimmed.replace(/</g, "&lt;").replace(/>/g, "&gt;");
            appendAsmLine(
                `<span class="asm-addr">${addrHex}</span>  ` +
                `<span class="asm-hex">${op} ${byte2} ${byte3}</span>  ` +
                `<span class="asm-src">${safeLine}</span>`
            );
            address += 4;
        }, 140 * (idx + 1));
    });

    const totalDelay = Math.max(eqRows.length * 120, asmLines.length * 140) + 250;

    setTimeout(() => {
        appendAsmLine(`<span class="asm-hex">[OK] BINARY IMAGE LOADED TO FCS-1 CORE MEMORY (${address - 0x0100} BYTES)</span>`);
        if (alertsPanel) {
            alertsPanel.style.display = "block";
        }
        if (launchBtn) {
            launchBtn.disabled = false;
        }
    }, totalDelay);
});

document.addEventListener("DOMContentLoaded", () => {
    const overrideForm = document.getElementById("override-launch-form");
    const modal = document.getElementById("retro-confirm-modal");
    const btnYes = document.getElementById("btn-retro-confirm-yes");
    const btnNo = document.getElementById("btn-retro-confirm-no");

    if (!overrideForm || !modal || !btnYes || !btnNo) return;

    function openOverrideModal() {
        modal.classList.remove("hidden");
        if (window.kesslerAudio) {
            window.kesslerAudio.playGoCheckTone(true);
        }
    }

    function closeOverrideModal(playCancelTone = true) {
        modal.classList.add("hidden");
        if (playCancelTone && window.kesslerAudio) {
            window.kesslerAudio.playGoCheckTone(false);
        }
    }

    overrideForm.addEventListener("submit", (e) => {
        e.preventDefault();
        openOverrideModal();
    });

    btnYes.addEventListener("click", () => {
        closeOverrideModal(false);
        if (window.kesslerAudio) {
            window.kesslerAudio.playTelemetryTick(true);
        }
        HTMLFormElement.prototype.submit.call(overrideForm);
    });

    btnNo.addEventListener("click", () => closeOverrideModal(true));

    document.addEventListener("keydown", (e) => {
        if (!modal.classList.contains("hidden") && e.code === "Escape") {
            e.preventDefault();
            closeOverrideModal(true);
        }
    });
});