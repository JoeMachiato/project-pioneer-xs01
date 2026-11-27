document.addEventListener("DOMContentLoaded", () => {
    const root = document.getElementById("simulator-root");
    const visorOverlay = document.getElementById("visor-cam-overlay");
    const visorFrame = document.getElementById("visor-cam-frame");
    const visorCanvas = document.getElementById("visor-cam-canvas");
    const shutterFlash = document.getElementById("visor-shutter-flash");
    const walkoutBarTop = document.getElementById("walkout-bar-top");
    const walkoutBarBottom = document.getElementById("walkout-bar-bottom");
    const walkoutCaption = document.getElementById("walkout-caption");
    const btnSkipWalkout = document.getElementById("btn-skip-walkout");
    const btnSkipVisor = document.getElementById("btn-skip-visor");

    if (!root || !visorOverlay || !visorCanvas) return;

    const isOverride = root.dataset.override === "true";
    const vehicleName = root.dataset.vehicle || "KSL-X1";
    const operatorName = root.dataset.operatorName || "LT. THOMAS VANCE";

    // OPTIONAL CUSTOM PNG ASSETS (AUTO-LOADED IF PRESENT IN /static/img/)
    const customAssets = { go: null, nogo: null };
    [
        { key: "go", src: "/img/pilot-go.png" },
        { key: "nogo", src: "/img/pilot-nogo.png" }
    ].forEach(({ key, src }) => {
        const img = new Image();
        img.onload = () => { customAssets[key] = img; };
        img.onerror = () => { customAssets[key] = null; };
        img.src = src;
    });

    let activeSession = null;

    // BUILD ARTICULATED 3D RETRO COSMONAUT (ORANGE PRESSURE SUIT + WHITE HELMET)
    function createCosmonautModel() {
        const group = new THREE.Group();
        const suitOrange = new THREE.MeshStandardMaterial({ color: 0xd9681c, roughness: 0.78, metalness: 0.05 });
        const suitDark = new THREE.MeshStandardMaterial({ color: 0x262928, roughness: 0.7, metalness: 0.25 });
        const helmetWhite = new THREE.MeshStandardMaterial({ color: 0xebe8dc, roughness: 0.28, metalness: 0.12 });
        const visorDark = new THREE.MeshStandardMaterial({
            color: isOverride ? 0x220707 : 0x0c1922,
            roughness: 0.1,
            metalness: 0.85
        });
        const packMat = new THREE.MeshStandardMaterial({ color: 0xc9c6ba, roughness: 0.5, metalness: 0.2 });

        // TORSO & HARNESS
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.56), suitOrange);
        torso.position.y = 2.05;
        torso.castShadow = true;
        group.add(torso);

        const chestPack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.24), packMat);
        chestPack.position.set(0, 2.05, -0.34);
        group.add(chestPack);

        // LIFE-SUPPORT BACKPACK (PROMINENT IN BACK-VIEW TOP GUN WALKOUT)
        const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.2, 0.44), packMat);
        backpack.position.set(0, 2.1, 0.44);
        backpack.castShadow = true;
        group.add(backpack);

        [-0.22, 0.22].forEach((ox) => {
            const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.05, 10), suitDark);
            bottle.position.set(ox, 2.08, 0.56);
            group.add(bottle);
        });

        // NECK COLLAR RING & WHITE HELMET WITH CURVED FRONT VISOR
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.18, 14), suitDark);
        collar.position.y = 2.78;
        group.add(collar);

        const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 16), helmetWhite);
        helmet.position.y = 3.16;
        helmet.castShadow = true;
        group.add(helmet);

        const visor = new THREE.Mesh(
            new THREE.SphereGeometry(0.47, 16, 14, Math.PI * 0.72, Math.PI * 0.56, Math.PI * 0.26, Math.PI * 0.46),
            visorDark
        );
        visor.position.y = 3.16;
        group.add(visor);

        // RED GLOWING EYES INSIDE 3D VISOR ON OVERRIDE ORBIT
        if (isOverride) {
            const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2b1f });
            [-0.12, 0.12].forEach((ex) => {
                const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
                eye.position.set(ex, 3.19, -0.42);
                group.add(eye);
            });
        }

        // ARTICULATED ARMS
        const makeLimb = (w, h, d, yOff, mat, bootMat) => {
            const pivot = new THREE.Group();
            const seg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            seg.position.y = yOff;
            seg.castShadow = true;
            pivot.add(seg);
            if (bootMat) {
                const end = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, 0.34, d * 1.25), bootMat);
                end.position.set(0, yOff - h / 2 - 0.12, -0.04);
                pivot.add(end);
            }
            return pivot;
        };

        const leftArm = makeLimb(0.28, 1.12, 0.28, -0.52, suitOrange, suitDark);
        leftArm.position.set(-0.66, 2.58, 0);
        const rightArm = makeLimb(0.28, 1.12, 0.28, -0.52, suitOrange, suitDark);
        rightArm.position.set(0.66, 2.58, 0);

        const leftLeg = makeLimb(0.36, 1.22, 0.38, -0.62, suitOrange, suitDark);
        leftLeg.position.set(-0.26, 1.42, 0);
        const rightLeg = makeLimb(0.36, 1.22, 0.38, -0.62, suitOrange, suitDark);
        rightLeg.position.set(0.26, 1.42, 0);

        group.add(leftArm, rightArm, leftLeg, rightLeg);

        // SCALE SLIGHTLY FOR HEROIC CINEMATIC PRESENCE AGAINST 40m ROCKET
        group.scale.setScalar(1.45);
        group.userData = { leftArm, rightArm, leftLeg, rightLeg, helmet };
        return group;
    }

    function triggerShutterFlash() {
        if (!shutterFlash) return;
        shutterFlash.classList.remove("snap");
        void shutterFlash.offsetWidth;
        shutterFlash.classList.add("snap");
    }

    // HIGH-CONTRAST 1970S RETRO ILLUSTRATION RENDERER FOR FULLSCREEN CAM-VISOR
    function renderVisorFrame(elapsedVisorSec) {
        const rect = visorCanvas.getBoundingClientRect();
        const w = visorCanvas.width = Math.max(640, Math.floor(rect.width));
        const h = visorCanvas.height = Math.max(400, Math.floor(rect.height));
        const ctx = visorCanvas.getContext("2d");

        const customImg = isOverride ? customAssets.nogo : customAssets.go;

        // 1. BACKGROUND ATMOSPHERE
        ctx.fillStyle = "#050706";
        ctx.fillRect(0, 0, w, h);

        const bgGrad = ctx.createRadialGradient(w * 0.48, h * 0.46, 30, w * 0.5, h * 0.5, w * 0.65);
        if (isOverride) {
            bgGrad.addColorStop(0, "rgba(115, 16, 12, 0.42)");
            bgGrad.addColorStop(0.55, "rgba(32, 6, 6, 0.65)");
            bgGrad.addColorStop(1, "rgba(4, 3, 4, 0.98)");
        } else {
            bgGrad.addColorStop(0, "rgba(255, 178, 72, 0.32)");
            bgGrad.addColorStop(0.5, "rgba(32, 54, 68, 0.48)");
            bgGrad.addColorStop(1, "rgba(5, 9, 8, 0.96)");
        }
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        // SUBTLE SLOW CAMERA PUSH-IN ZOOM ON VISOR
        const zoom = 1.0 + Math.min(0.08, elapsedVisorSec * 0.022);
        const jitterX = isOverride ? (Math.random() - 0.5) * 2.2 : 0;
        const jitterY = isOverride ? (Math.random() - 0.5) * 2.2 : 0;

        ctx.save();
        ctx.translate(w / 2 + jitterX, h / 2 + jitterY);
        ctx.scale(zoom, zoom);
        ctx.translate(-w / 2, -h / 2);

        if (customImg) {
            // DRAW USER-SUPPLIED PNG IMAGE WITH ASPECT-RATIO COVER
            const scale = Math.max(w / customImg.width, h / customImg.height);
            const dw = customImg.width * scale;
            const dh = customImg.height * scale;
            ctx.drawImage(customImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
        } else {
            drawProceduralHelmetArtwork(ctx, w, h, elapsedVisorSec);
        }

        ctx.restore();

        // 16MM FILM GRAIN, SCANLINES & VIGNETTE
        ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
        for (let y = 0; y < h; y += 3) {
            ctx.fillRect(0, y, w, 1);
        }

        const grainCount = isOverride ? 260 : 120;
        for (let i = 0; i < grainCount; i++) {
            const gx = Math.random() * w;
            const gy = Math.random() * h;
            ctx.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.22)";
            ctx.fillRect(gx, gy, 2, 2);
        }

        // OCCASIONAL HORIZONTAL TAPE GLITCH ON NO-GO
        if (isOverride && Math.random() < 0.25) {
            const gy = Math.random() * h;
            ctx.fillStyle = "rgba(255, 59, 48, 0.22)";
            ctx.fillRect(0, gy, w, 2 + Math.random() * 5);
        }

        // CAM-VISOR TELEMETRY OVERLAY
        const hudColor = isOverride ? "#ff3b30" : "#33ff66";
        ctx.strokeStyle = isOverride ? "rgba(255, 59, 48, 0.72)" : "rgba(51, 255, 102, 0.65)";
        ctx.lineWidth = 1.6;
        const p = 22;
        const cl = 24;
        [[p, p, 1, 1], [w - p, p, -1, 1], [p, h - p, 1, -1], [w - p, h - p, -1, -1]].forEach(([x, y, dx, dy]) => {
            ctx.beginPath();
            ctx.moveTo(x + dx * cl, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * cl);
            ctx.stroke();
        });

        ctx.font = "bold 13px Courier New";
        ctx.fillStyle = hudColor;
        const recDot = Math.floor(elapsedVisorSec * 4) % 2 === 0 ? "● " : "○ ";
        ctx.fillText(`${recDot}CAM-VISOR-01 // ${operatorName.toUpperCase()}`, 34, 42);

        ctx.font = "12px Courier New";
        ctx.fillStyle = isOverride ? "#ff6b60" : "#ffb000";
        const rightStamp = isOverride ? "ENVELOPE: FATAL [THEORY OVERRIDDEN]" : `VEHICLE: ${vehicleName} // NOMINAL`;
        const rtw = ctx.measureText(rightStamp).width;
        ctx.fillText(rightStamp, w - rtw - 34, 42);

        const bottomBanner = isOverride
            ? "CRITICAL WARNING: STRUCTURAL / TWR FAILURE PROBABILITY 99.8% — CREW LOCKED IN"
            : "SUIT PRESSURIZED 3.8 PSI // VISOR SEALED // CLEARED FOR IGNITION SEQUENCE";
        ctx.font = "bold 13px Courier New";
        const btw = ctx.measureText(bottomBanner).width;
        ctx.fillStyle = "rgba(4, 6, 5, 0.76)";
        ctx.fillRect((w - btw) / 2 - 14, h - 54, btw + 28, 28);
        ctx.fillStyle = hudColor;
        ctx.fillText(bottomBanner, (w - btw) / 2, h - 36);
    }

    // ARC-CURVED TEXT TO PREVENT SHEAR STRETCHING ON HELMET
    function drawCurvedText(ctx, str, cx, cy, radius, startAngle, letterSpacing) {
        ctx.save();
        ctx.font = "bold 26px 'Courier New', Courier, monospace";
        ctx.fillStyle = isOverride ? "#cc1a11" : "#cf3725";
        ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
        ctx.shadowBlur = 4;

        for (let i = 0; i < str.length; i++) {
            const angle = startAngle + i * letterSpacing;
            ctx.save();
            ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
            ctx.rotate(angle + Math.PI / 2);
            ctx.fillText(str[i], 0, 0);
            ctx.restore();
        }
        ctx.restore();
    }

    function drawProceduralHelmetArtwork(ctx, w, h, t) {
        const cx = w * 0.52;
        const cy = h * 0.45;
        const s = Math.min(w / 900, h / 620);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(s, s);

        // 1. TEXTURED PRESSURE SUIT SHOULDERS
        const suitGrad = ctx.createLinearGradient(-300, 140, 300, 340);
        suitGrad.addColorStop(0, isOverride ? "#753b10" : "#a85614");
        suitGrad.addColorStop(0.4, isOverride ? "#9c5216" : "#c76d1e");
        suitGrad.addColorStop(1, "#361a06");

        ctx.fillStyle = suitGrad;
        ctx.strokeStyle = "#080c09";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-280, 340);
        ctx.quadraticCurveTo(-230, 195, -115, 165);
        ctx.lineTo(130, 160);
        ctx.quadraticCurveTo(245, 195, 295, 340);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // DEEP QUILTED SHADING AND CROSS-HATCH PATTERN on suit
        ctx.strokeStyle = "rgba(0, 0, 0, 0.38)";
        ctx.lineWidth = 2.4;
        for (let i = -210; i <= 240; i += 45) {
            ctx.beginPath(); ctx.moveTo(i, 172); ctx.lineTo(i - 48, 340); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(i, 172); ctx.lineTo(i + 52, 340); ctx.stroke();
        }

        // DARK HEAVY UTILITY HARNESS
        ctx.fillStyle = "#161b18";
        ctx.strokeStyle = "#070a08";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(-86, 190, 38, 150, 4);
        ctx.fill(); ctx.stroke();

        // 2. VOLUMETRIC HELMET (WHITE DOME COATING WITH HEAVY SHADING)
        const domeGrad = ctx.createLinearGradient(-190, -230, 190, 190);
        domeGrad.addColorStop(0, isOverride ? "#cad1c3" : "#ebe8db");
        domeGrad.addColorStop(0.45, isOverride ? "#8d9688" : "#bab7a4");
        domeGrad.addColorStop(0.78, isOverride ? "#545b50" : "#7d7a6e");
        domeGrad.addColorStop(1, isOverride ? "#252b23" : "#3b3933");

        ctx.fillStyle = domeGrad;
        ctx.strokeStyle = "#080c09";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-185, 80);
        ctx.bezierCurveTo(-220, -150, -118, -250, 25, -248);
        ctx.bezierCurveTo(182, -245, 235, -95, 212, 65);
        ctx.bezierCurveTo(200, 165, 126, 218, 18, 220);
        ctx.bezierCurveTo(-94, 222, -165, 175, -185, 80);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // DIRT, PATINA & SCRATCHES TO THE DOME
        ctx.strokeStyle = "rgba(0,0,0,0.18)";
        ctx.lineWidth = 1.2;
        for (let idx = 0; idx < 16; idx++) {
            ctx.beginPath();
            ctx.moveTo(-150 + Math.random() * 300, -220 + Math.random() * 380);
            ctx.lineTo(-130 + Math.random() * 300, -190 + Math.random() * 380);
            ctx.stroke();
        }

        // PERFECT CURVED KSL-01 STENCIL ALONG HELMET'S TOP ARC (ANTI-STRETCH)
        drawCurvedText(ctx, "KSL-01", -15, -45, 184, -Math.PI * 0.72, 0.095);

        // 3. RIVETED METALLIC VISOR RING (DETAILED INTERFACE)
        const bezelGrad = ctx.createRadialGradient(-75, 12, 30, -75, 12, 160);
        bezelGrad.addColorStop(0, "#566159");
        bezelGrad.addColorStop(0.72, "#2b332d");
        bezelGrad.addColorStop(1, "#0d130f");

        ctx.fillStyle = bezelGrad;
        ctx.strokeStyle = "#070a08";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-178, -95);
        ctx.bezierCurveTo(-125, -148, -10, -146, 38, -98);
        ctx.bezierCurveTo(75, -45, 76, 60, 32, 118);
        ctx.bezierCurveTo(-18, 166, -128, 168, -176, 118);
        ctx.bezierCurveTo(-212, 62, -210, -40, -178, -95);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // HIGH-CONTRAST METALLIC RIVET HEADS
        for (let a = 0; a < 24; a++) {
            const ang = (a / 24) * Math.PI * 2;
            const rx = -70 + Math.cos(ang) * 116;
            const ry = 10 + Math.sin(ang) * 125;
            ctx.fillStyle = "#111713";
            ctx.beginPath(); ctx.arc(rx, ry, 5.2, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#7c8c80";
            ctx.beginPath(); ctx.arc(rx - 1.5, ry - 1.5, 1.8, 0, Math.PI * 2); ctx.fill();
        }

        // 4. INNER DARK VISOR CAVITY
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-162, -78);
        ctx.bezierCurveTo(-114, -124, -18, -122, 22, -80);
        ctx.bezierCurveTo(54, -34, 54, 52, 16, 102);
        ctx.bezierCurveTo(-26, 144, -118, 144, -160, 100);
        ctx.bezierCurveTo(-190, 52, -190, -32, -162, -78);
        ctx.closePath();
        ctx.fillStyle = "#040504";
        ctx.fill();
        ctx.clip();

        if (isOverride) {
            drawSkullInsideVisor(ctx, t);
        } else {
            drawHumanPilotInsideVisor(ctx, t);
        }

        // GLASS GRIME AND LENS SPECULAR REFLECTIONS ON TOP OF INTERIOR
        ctx.strokeStyle = isOverride ? "rgba(255, 165, 155, 0.28)" : "rgba(255, 242, 214, 0.35)";
        ctx.lineWidth = 8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-150, -32); ctx.lineTo(-110, 42);
        ctx.moveTo(-138, 48); ctx.lineTo(-124, 75);
        ctx.stroke();

        const glassGrad = ctx.createRadialGradient(-72, 10, 50, -72, 10, 150);
        glassGrad.addColorStop(0, "rgba(0,0,0,0)");
        glassGrad.addColorStop(1, "rgba(0,0,0,0.72)");
        ctx.fillStyle = glassGrad;
        ctx.fillRect(-220, -160, 320, 340);
        ctx.restore();

        // 5. BLACK CORRUGATED HOSE & CHIN INTAKE VALVE
        ctx.strokeStyle = "#101412";
        ctx.lineWidth = 25;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(85, 130);
        ctx.quadraticCurveTo(32, 222, -110, 178);
        ctx.stroke();

        ctx.strokeStyle = "#404a44";
        ctx.lineWidth = 3;
        for (let r = 0; r <= 14; r++) {
            const u = r / 14;
            const hx = (1 - u) * (1 - u) * 85 + 2 * (1 - u) * u * 32 + u * u * (-110);
            const hy = (1 - u) * (1 - u) * 130 + 2 * (1 - u) * u * 222 + u * u * 178;
            ctx.beginPath(); ctx.arc(hx, hy, 10.5, 0, Math.PI * 2); ctx.stroke();
        }

        ctx.fillStyle = "#a8aea5";
        ctx.strokeStyle = "#080b09";
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(-138, 168, 25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-153, 168); ctx.lineTo(-123, 168);
        ctx.moveTo(-138, 153); ctx.lineTo(-138, 183);
        ctx.stroke();

        ctx.restore();
    }

    function drawSkullInsideVisor(ctx, t) {
        // MULTI-POINT ANATOMIC BONE GRADIENT
        const boneGrad = ctx.createLinearGradient(-150, -100, 45, 110);
        boneGrad.addColorStop(0, "#eceee2");
        boneGrad.addColorStop(0.5, "#a6ad9f");
        boneGrad.addColorStop(1, "#363b36");

        ctx.fillStyle = boneGrad;
        ctx.strokeStyle = "#060807";
        ctx.lineWidth = 3;

        // ORGANIC BEZIER CONTOURS OF ANATOMIC CRANIUM (NOT A FLAT ROUND CIRCLE)
        ctx.beginPath();
        ctx.moveTo(-132, -32);
        ctx.bezierCurveTo(-135, -115, -42, -135, 16, -92);
        ctx.bezierCurveTo(48, -58, 48, -5, 34, 32);
        ctx.bezierCurveTo(24, 52, 14, 88, 5, 96);
        ctx.bezierCurveTo(-5, 102, -22, 115, -42, 115);
        ctx.bezierCurveTo(-82, 115, -96, 112, -108, 98);
        ctx.bezierCurveTo(-116, 88, -122, 65, -122, 45);
        ctx.bezierCurveTo(-122, 28, -145, 18, -138, -8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // DENSE NATURAL CROSS-HATCHING (SHADOW EFFECTS ON TEMPLE AND SOCKETS)
        ctx.strokeStyle = "rgba(10, 12, 10, 0.42)";
        ctx.lineWidth = 1.2;
        for (let idx = 0; idx < 12; idx++) {
            ctx.beginPath(); ctx.moveTo(-112 + idx * 4, -85); ctx.lineTo(-125 + idx * 4, -45); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-25 + idx * 5, -85); ctx.lineTo(-38 + idx * 5, -45); ctx.stroke();
        }

        // HOLLOW, MESH-SHADED EYE CAVITIES
        ctx.fillStyle = "#050405";
        ctx.beginPath(); ctx.ellipse(-116, -14, 18, 21, -0.1, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(-62, -12, 25, 23, 0.08, 0, Math.PI * 2); ctx.fill();

        // ANATOMIC DEEP NASAL CAVITY AND HOLLOWS
        ctx.beginPath();
        ctx.moveTo(-98, 8);
        ctx.quadraticCurveTo(-90, 16, -86, 32);
        ctx.quadraticCurveTo(-96, 38, -108, 28);
        ctx.quadraticCurveTo(-104, 16, -98, 8);
        ctx.fill();

        // HIGH-FIDELITY JAW AND TOOTH GRID WITH OCCLUSION AND WEAR
        ctx.fillStyle = "#d3d5c6";
        ctx.strokeStyle = "#080a08";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-110, 48, 76, 34, 4);
        ctx.fill(); ctx.stroke();

        // INDIVIDUAL DENTAL DIVISIONS (CRUDE DETAILED 70S COMIC SHADING)
        ctx.beginPath();
        ctx.moveTo(-110, 65); ctx.lineTo(-34, 65);
        for (let tx = -102; tx <= -42; tx += 10) {
            ctx.moveTo(tx, 48); ctx.lineTo(tx, 82);
        }
        ctx.stroke();

        // POWERFUL AMBIENT CRIMSON BULB BLOOM (THEORY OVERRIDDEN EYE GLOW)
        const pulse = 0.82 + 0.18 * Math.sin(t * 9.5);
        [
            { x: -115, y: -16, r: 9 },
            { x: -70, y: -15, r: 10.5 }
        ].forEach((eye) => {
            const halo = ctx.createRadialGradient(eye.x, eye.y, 1.2, eye.x, eye.y, eye.r * 4.2 * pulse);
            halo.addColorStop(0, "rgba(255, 175, 95, 0.98)");
            halo.addColorStop(0.32, "rgba(255, 32, 14, 0.88)");
            halo.addColorStop(1, "rgba(220, 0, 0, 0)");

            ctx.fillStyle = halo;
            ctx.beginPath(); ctx.arc(eye.x, eye.y, eye.r * 4.2 * pulse, 0, Math.PI * 2); ctx.fill();

            ctx.fillStyle = "#ff2f18";
            ctx.beginPath(); ctx.arc(eye.x, eye.y, eye.r * 0.72, 0, Math.PI * 2); ctx.fill();

            ctx.fillStyle = "#ffeab8";
            ctx.beginPath(); ctx.arc(eye.x - 2, eye.y - 1.8, eye.r * 0.28, 0, Math.PI * 2); ctx.fill();
        });
    }

    function drawHumanPilotInsideVisor(ctx, t) {
        // HEAVY FABRIC OVER-HELMET CAP (SNOOPY CAP)
        ctx.fillStyle = "#141917";
        ctx.beginPath(); ctx.arc(-62, -14, 106, 0, Math.PI * 2); ctx.fill();

        // COMPACT DETERMINED HUMAN HEAD
        const skinGrad = ctx.createLinearGradient(-150, -60, 25, 90);
        skinGrad.addColorStop(0, "#e0b080");
        skinGrad.addColorStop(0.6, "#aa744c");
        skinGrad.addColorStop(1, "#361c10");

        ctx.fillStyle = skinGrad;
        ctx.strokeStyle = "#140e0a";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-126, -54);
        ctx.bezierCurveTo(-100, -88, -18, -85, 12, -40);
        ctx.bezierCurveTo(28, 2, 20, 65, -14, 98);
        ctx.bezierCurveTo(-45, 120, -100, 118, -122, 88);
        ctx.lineTo(-128, 50);
        ctx.lineTo(-138, 22);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // REFINED SHADED BROWS & ANATOMIC FOCUSED EYES
        ctx.strokeStyle = "#1b110a";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-124, -26); ctx.lineTo(-98, -22);
        ctx.moveTo(-82, -22); ctx.lineTo(-44, -26);
        ctx.stroke();

        // WHITE OF THE EYE (GLINT WITH INTERNAL CONTRAST)
        [
            { x: -112, y: -12, rx: 11 },
            { x: -68, y: -12, rx: 13 }
        ].forEach((eye) => {
            ctx.fillStyle = "#eae8dc";
            ctx.beginPath(); ctx.ellipse(eye.x, eye.y, eye.rx, 5.8, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#1a2420";
            ctx.beginPath(); ctx.arc(eye.x - 2, eye.y, 4.2, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#ffffff";
            ctx.beginPath(); ctx.arc(eye.x - 3.2, eye.y - 1.2, 1.4, 0, Math.PI * 2); ctx.fill();
        });

        // SHADED NOSE PROFILE AND RESOLUTE MOUTH
        ctx.strokeStyle = "#402613";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-96, -16); ctx.lineTo(-110, 22); ctx.lineTo(-94, 25);
        ctx.stroke();

        // STRESSED PRESSED MOUTH
        ctx.strokeStyle = "#401c0c";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-110, 56);
        ctx.quadraticCurveTo(-82, 60, -58, 54);
        ctx.stroke();

        // CHIN STRAP ASSEMBLY
        ctx.strokeStyle = "#0d110f";
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(10, 10);
        ctx.quadraticCurveTo(-24, 70, -86, 64);
        ctx.stroke();

        ctx.fillStyle = "#262b28";
        ctx.beginPath(); ctx.ellipse(-92, 64, 11, 7, 0.1, 0, Math.PI * 2); ctx.fill();

        // CONDENSATION BREATH EFFECT ON VISOR CORNER
        const breathAlpha = 0.09 + 0.07 * Math.sin(t * 2.5);
        const breathGrad = ctx.createRadialGradient(-92, 85, 4, -92, 85, 60);
        breathGrad.addColorStop(0, `rgba(228, 243, 248, ${breathAlpha})`);
        breathGrad.addColorStop(1, "rgba(228, 243, 248, 0)");
        ctx.fillStyle = breathGrad;
        ctx.beginPath(); ctx.arc(-92, 85, 60, 0, Math.PI * 2); ctx.fill();
    }

    function finishWalkout(skipped = false) {
        if (!activeSession) return;
        const { scene3d, cosmonaut, sunsetLight, onComplete, visorRafId } = activeSession;
        activeSession = null;
        window.kesslerWalkoutActive = false;

        if (visorRafId) cancelAnimationFrame(visorRafId);

        if (scene3d) {
            scene3d.setCameraOverride(null);
            scene3d.camera.fov = 46;
            scene3d.camera.updateProjectionMatrix();
            if (cosmonaut) scene3d.scene.remove(cosmonaut);
            if (sunsetLight) scene3d.scene.remove(sunsetLight);
        }

        visorOverlay.classList.remove("active");
        if (walkoutBarTop) walkoutBarTop.classList.add("hidden");
        if (walkoutBarBottom) walkoutBarBottom.classList.add("hidden");

        if (skipped && window.kesslerAudio) {
            window.kesslerAudio.stopWalkoutAudio(0.35);
        }

        if (typeof onComplete === "function") {
            onComplete();
        }
    }

    // MAIN PUBLIC ENTRY POINT CALLED BY FCS-1 LAUNCH BUTTON OR REPLAY WALKOUT
    window.xs01PlayWalkout = function (options = {}) {
        const scene3d = window.xs01Scene3d;
        const onComplete = options.onComplete || null;

        if (!scene3d) {
            if (onComplete) onComplete();
            return;
        }

        if (activeSession) {
            finishWalkout(true);
        }

        window.kesslerWalkoutActive = true;
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }

        // ADD COSMONAUT & WARM TOP-GUN BACKLIGHT SUNSET RIM LIGHT
        const cosmonaut = createCosmonautModel();
        cosmonaut.position.set(0, 0.28, 108);
        scene3d.scene.add(cosmonaut);

        const sunsetLight = new THREE.DirectionalLight(isOverride ? 0xff4a33 : 0xffaa44, 1.5);
        sunsetLight.position.set(18, 28, -90);
        scene3d.scene.add(sunsetLight);

        if (walkoutBarTop) walkoutBarTop.classList.remove("hidden");
        if (walkoutBarBottom) walkoutBarBottom.classList.remove("hidden");
        if (walkoutCaption) {
            walkoutCaption.textContent = `CREW WALKOUT // ${operatorName.toUpperCase()} APPROACHING ${vehicleName}`;
        }
        if (visorFrame) {
            visorFrame.classList.toggle("override-mode", isOverride);
        }

        // START SYNCHRONIZED BRANCHING SOUNDTRACK
        if (window.kesslerAudio) {
            window.kesslerAudio.playWalkoutSequence(isOverride);
        }

        const session = {
            scene3d,
            cosmonaut,
            sunsetLight,
            onComplete,
            elapsed: 0,
            visorCutTriggered: false,
            visorClosed: false,
            visorStartTime: 0,
            visorRafId: null
        };
        activeSession = session;

        // TAKE OVER 3D CAMERA FOR TELEPHOTO TOP GUN WALKOUT + ORBIT
        scene3d.setCameraOverride((camera, dt, s3d) => {
            if (!activeSession) return;
            session.elapsed += dt;
            const t = session.elapsed;

            // PHASE 1: TOP GUN WALKOUT FROM BEHIND (0.0s - 3.6s)
            if (t < 3.6) {
                const progress = t / 3.6;
                const zPos = 108 - progress * 58; // 108 -> 50 ON CONCRETE WALKWAY
                const stride = t * 5.4;

                cosmonaut.position.set(0, 0.28 + Math.abs(Math.sin(stride)) * 0.14, zPos);
                const u = cosmonaut.userData;
                u.leftLeg.rotation.x = Math.sin(stride) * 0.55;
                u.rightLeg.rotation.x = -Math.sin(stride) * 0.55;
                u.leftArm.rotation.x = -Math.sin(stride) * 0.35;
                u.rightArm.rotation.x = Math.sin(stride) * 0.35;

                // TELEPHOTO COMPRESSION MAKES THE ROCKET TOWER MASSIVELY BEHIND THE PILOT
                camera.fov = 38;
                camera.updateProjectionMatrix();
                camera.position.set(
                    1.8 + Math.sin(t * 0.8) * 0.4,
                    3.8 + Math.sin(stride * 2) * 0.08,
                    zPos + 10.5
                );
                camera.lookAt(0, 12.5, zPos - 55);

                // AMBIENT LOX MIST DRIFTING ACROSS WALKWAY
                if (Math.random() < 0.28) {
                    s3d.spawnParticle(
                        -12, 1.8 + Math.random() * 2, zPos - 18 + (Math.random() - 0.5) * 16,
                        7.5, 0.5, 0, 2.2, 4.5, 8, isOverride ? 0xa38b8b : 0xf5e2c6
                    );
                }
                s3d.setOverlay("FLIGHT CREW APPROACH — PAD 39A WALKWAY", "#ffb000");
            }
            // PHASE 2: HALT & DRAMATIC HELMET ORBIT APPROACH (3.6s - 4.5s)
            else if (t < 4.5) {
                const p = (t - 3.6) / 0.9;
                const zPos = 50;
                cosmonaut.position.set(0, 0.28, zPos);
                const u = cosmonaut.userData;
                u.leftLeg.rotation.x *= 0.85;
                u.rightLeg.rotation.x *= 0.85;
                u.leftArm.rotation.x *= 0.85;
                u.rightArm.rotation.x *= 0.85;

                // SWEEP CAMERA AROUND THE SIDE TOWARD FRONT OF WHITE HELMET
                const ang = p * Math.PI * 0.72;
                const radius = 8.2 - p * 4.4;
                camera.position.set(
                    Math.sin(ang) * radius,
                    4.45 + p * 0.15,
                    zPos + Math.cos(ang) * radius
                );
                camera.lookAt(0, 4.55, zPos);
                s3d.setOverlay("SWITCHING TO CAM-VISOR-01...", isOverride ? "#ff3b30" : "#33ff66");
            }
            // PHASE 3: SHARP 16MM CUT TO FULLSCREEN CAM-VISOR (4.5s - 8.2s)
            else if (t < 8.2) {
                if (!session.visorCutTriggered) {
                    session.visorCutTriggered = true;
                    session.visorStartTime = performance.now();
                    triggerShutterFlash();
                    visorOverlay.classList.add("active");

                    const renderLoop = () => {
                        if (!activeSession || activeSession.visorClosed) return;
                        const visElapsed = (performance.now() - session.visorStartTime) / 1000;
                        renderVisorFrame(visElapsed);
                        session.visorRafId = requestAnimationFrame(renderLoop);
                    };
                    session.visorRafId = requestAnimationFrame(renderLoop);
                }
            }
            // PHASE 4: CUT BACK TO WIDE LAUNCH PAD BEFORE IGNITION (8.2s - 9.3s)
            else if (t < 9.3) {
                if (!session.visorClosed) {
                    session.visorClosed = true;
                    if (session.visorRafId) cancelAnimationFrame(session.visorRafId);
                    triggerShutterFlash();
                    visorOverlay.classList.remove("active");
                    cosmonaut.visible = false; // PILOT BOARDED CAPSULE
                    s3d.setOverlay(
                        isOverride ? "CREW LOCKED IN — OVERRIDE COUNTDOWN IMMINENT" : "CREW BOARDED — CLEARED FOR LAUNCH",
                        isOverride ? "#ff3b30" : "#33ff66"
                    );
                }
                const p = (t - 8.2) / 1.1;
                camera.fov = 46;
                camera.updateProjectionMatrix();
                camera.position.lerp(new THREE.Vector3(58, 22, 108), Math.min(1, p * 0.25 + 0.08));
                camera.lookAt(0, 22, 0);
            } else {
                finishWalkout(false);
            }
        });
    };

    if (btnSkipWalkout) {
        btnSkipWalkout.addEventListener("click", () => finishWalkout(true));
    }
    if (btnSkipVisor) {
        btnSkipVisor.addEventListener("click", () => finishWalkout(true));
    }

    document.addEventListener("keydown", (e) => {
        if (!window.kesslerWalkoutActive) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.code === "Escape" || e.code === "Space") {
            finishWalkout(true);
        }
    }, true);
});