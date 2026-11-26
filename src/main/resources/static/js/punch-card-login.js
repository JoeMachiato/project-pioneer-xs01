document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("login-form");
    const userInput = document.getElementById("username");
    const passInput = document.getElementById("password");
    const cardEl = document.getElementById("punch-card");
    const cardText = document.getElementById("card-interpreted-text");
    const canvas = document.getElementById("punch-matrix-canvas");
    const statusLine = document.getElementById("reader-status-line");
    const scanBeam = document.getElementById("reader-scan-beam");
    const ledRead = document.getElementById("led-read");
    const ledAuth = document.getElementById("led-auth");
    const btnFeed = document.getElementById("btn-feed-card");
    const btnAudio = document.getElementById("btn-audio-toggle");
    const serverErrorBanner = document.getElementById("auth-error-banner");
    const jsErrorBanner = document.getElementById("js-auth-error");

    let isSubmitting = false;

    function syncAudioLabel() {
        btnAudio.textContent = window.kesslerAudio.isMuted() ? "AUDIO: OFF" : "AUDIO: ON";
    }
    syncAudioLabel();

    btnAudio.addEventListener("click", () => {
        window.kesslerAudio.init();
        window.kesslerAudio.toggleMute();
        syncAudioLabel();
    });

    if (serverErrorBanner) {
        ledAuth.classList.add("on-red");
    }

    function renderPunchMatrix() {
        const rect = canvas.getBoundingClientRect();
        canvas.width = Math.max(360, Math.floor(rect.width));
        canvas.height = 156;
        const ctx = canvas.getContext("2d");

        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        const cols = 48;
        const rows = 10;
        const padX = 14;
        const padY = 16;
        const cellW = (w - padX * 2) / cols;
        const cellH = (h - padY * 2) / rows;

        const userStr = (userInput.value || "").toUpperCase();
        const passStr = passInput.value || "";

        const maskedPass = passStr.length > 0 ? "*".repeat(Math.min(12, passStr.length)) : "--------";
        cardText.textContent = `ID: ${userStr || "[BLANK]"}   //   KEY: ${maskedPass}   //   CRC: ${computeChecksum(userStr + passStr)}`;

        ctx.font = "9px Courier New";
        ctx.fillStyle = "rgba(28, 36, 30, 0.35)";
        for (let r = 0; r < rows; r++) {
            const y = padY + r * cellH + cellH * 0.72;
            ctx.fillText(String(r), 4, y);
            for (let c = 0; c < cols; c += 4) {
                const x = padX + c * cellW;
                ctx.fillText(String(r), x + 1, y);
            }
        }

        const punchString = (str, startCol, maxCols) => {
            for (let i = 0; i < Math.min(str.length, maxCols); i++) {
                const code = str.charCodeAt(i);
                const col = startCol + i;
                const x = padX + col * cellW;

                const primaryRow = code % 10;
                const secondaryRow = Math.floor(code / 10) % 10;
                const rowsToPunch = primaryRow === secondaryRow ? [primaryRow, (primaryRow + 3) % 10] : [primaryRow, secondaryRow];

                rowsToPunch.forEach((r) => {
                    const y = padY + r * cellH + 1;
                    ctx.fillStyle = "#080c09";
                    ctx.fillRect(x + 1, y, Math.max(4, cellW - 3), Math.max(6, cellH - 3));
                });
            }
        };

        punchString(userStr, 1, 21);
        punchString(passStr, 25, 21);

        ctx.strokeStyle = "rgba(28, 36, 30, 0.45)";
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(padX + 23.5 * cellW, 4);
        ctx.lineTo(padX + 23.5 * cellW, h - 4);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    function computeChecksum(text) {
        let sum = 0;
        for (let i = 0; i < text.length; i++) {
            sum = (sum + text.charCodeAt(i) * (i + 7)) & 0xFFFF;
        }
        return "0x" + sum.toString(16).toUpperCase().padStart(4, "0");
    }

    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    async function triggerCardFeedAndSubmit() {
        if (isSubmitting) return;
        if (!userInput.value.trim() || !passInput.value) {
            window.kesslerAudio.playCardReject();
            statusLine.textContent = "ERROR: CANNOT FEED BLANK CARD — ENTER OPERATOR ID AND ACCESS CODE.";
            return;
        }

        isSubmitting = true;
        btnFeed.disabled = true;
        if (jsErrorBanner) jsErrorBanner.style.display = "none";
        if (serverErrorBanner) serverErrorBanner.style.display = "none";
        ledAuth.className = "led-dot";
        cardEl.classList.remove("rejected");

        // START PHYSICAL CARD FEED & OPTICAL SCAN
        window.kesslerAudio.playCardFeed();
        ledRead.className = "led-dot on-amber";
        scanBeam.classList.add("scanning");
        cardEl.classList.add("feeding");
        statusLine.textContent = "OPTICAL SENSOR READING 80 COLUMNS... VERIFYING BCRYPT CLEARANCE...";

        // SUBMIT CREDENTIALS WITH SPRING SECURITY CSRF TOKEN IN BACKGROUND
        const formData = new URLSearchParams(new FormData(form));
        const authRequest = fetch(form.action, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: formData.toString()
        });

        // WAIT FOR MECHANICAL SCAN PASS TO COMPLETE
        const [response] = await Promise.all([authRequest, sleep(1100)]).catch(() => [null]);

        scanBeam.classList.remove("scanning");

        if (!response || response.status === 403) {
            // FALLBACK TO FULL FORM SUBMIT IF CSRF SESSION EXPIRED
            HTMLFormElement.prototype.submit.call(form);
            return;
        }

        const isRejected = response.url.includes("error") || response.url.endsWith("/login");

        if (isRejected) {
            // EJECT CARD BACK OUT OF SLOT WITH REJECTION ALARM
            ledRead.className = "led-dot";
            ledAuth.className = "led-dot on-red";
            cardEl.classList.remove("feeding");
            window.kesslerAudio.playCardReject();

            await sleep(180);
            cardEl.classList.add("rejected");
            if (jsErrorBanner) jsErrorBanner.style.display = "block";
            statusLine.textContent = "CARD REJECTED & EJECTED: INVALID OPERATOR ID OR ACCESS CODE.";

            await sleep(500);
            isSubmitting = false;
            btnFeed.disabled = false;
            passInput.select();
            return;
        }

        // CLEARANCE GRANTED — LET FULL CHORD AND DELAY TAIL RING OUT BEFORE NAVIGATION
        ledRead.className = "led-dot on-green";
        ledAuth.className = "led-dot on-green";
        window.kesslerAudio.playAccessGranted();
        statusLine.textContent = "CLEARANCE ACCEPTED — INITIALIZING OPERATIONS CENTER SESSION...";

        await sleep(1750);
        window.kesslerAudio.fadeOut(0.5);
        await sleep(550);
        window.location.href = response.url || "/operations";
    }

    userInput.addEventListener("input", () => {
        window.kesslerAudio.playKeyClick();
        renderPunchMatrix();
    });

    passInput.addEventListener("input", () => {
        window.kesslerAudio.playKeyClick();
        renderPunchMatrix();
    });

    form.addEventListener("submit", (e) => {
        e.preventDefault();
        triggerCardFeedAndSubmit();
    });

    document.querySelectorAll(".desk-badge-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            if (isSubmitting) return;
            window.kesslerAudio.init();
            userInput.value = btn.dataset.user;
            passInput.value = btn.dataset.pass;
            renderPunchMatrix();
            statusLine.textContent = `CARD LOADED: ${btn.dataset.title} — FEEDING INTO KSL-CR80...`;
            setTimeout(triggerCardFeedAndSubmit, 280);
        });
    });

    window.addEventListener("resize", renderPunchMatrix);
    renderPunchMatrix();
});