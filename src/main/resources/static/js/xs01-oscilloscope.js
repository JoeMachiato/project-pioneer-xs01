class Xs01Oscilloscope {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext("2d");
        this.trail = [];
        this.overlayText = "SYSTEM STANDBY — AWAITING IGNITION";
        this.overlayColor = "#ffb000";
        this.resize();
        window.addEventListener("resize", () => this.resize());
    }

    resize() {
        const rect = this.canvas.getBoundingClientRect();
        this.canvas.width = Math.max(320, Math.floor(rect.width));
        this.canvas.height = Math.max(360, Math.floor(rect.height));
    }

    resetTrail() {
        this.trail = [];
    }

    setTrailFromLogs(logs) {
        this.trail = logs.map((pt) => ({
            x: Number(pt.closDeviationMeters) || 0,
            y: Number(pt.altitudeMeters) || 0
        }));
    }

    setOverlay(text, color = "#33ff66") {
        this.overlayText = text;
        this.overlayColor = color;
    }

    pushPoint(closMeters, altitudeMeters) {
        this.trail.push({ x: closMeters, y: altitudeMeters });
        if (this.trail.length > 350) {
            this.trail.shift();
        }
    }

    render(state) {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        // CLEAR CRT PHOSPHOR BACKGROUND
        ctx.fillStyle = "#040805";
        ctx.fillRect(0, 0, w, h);

        const alt = state ? (Number(state.altitudeMeters) || 0) : 0;
        const clos = state ? (Number(state.closDeviationMeters) || 0) : 0;
        const maxAltSeen = state ? Math.max(alt, Number(state.maxAltitudeMeters) || 0) : 0;

        // DYNAMIC VERTICAL SCALE: ZOOM IN NEAR TOWER FOR PRECISION CATCH
        let viewMaxAlt;
        if (state && state.targetAltitudeReached && alt < 650) {
            viewMaxAlt = Math.max(350, alt * 1.45 + 120);
        } else {
            viewMaxAlt = Math.max(2400, Math.ceil((maxAltSeen + 400) / 500) * 500);
        }

        const padTop = 36;
        const padBottom = 42;
        const padSide = 44;
        const plotW = w - padSide * 2;
        const plotH = h - padTop - padBottom;

        const mapX = (meters) => padSide + plotW * 0.5 + (meters / 420.0) * (plotW * 0.5);
        const mapY = (meters) => padTop + plotH - (Math.max(0, meters) / viewMaxAlt) * plotH;

        this.drawGrid(ctx, w, h, padTop, padBottom, padSide, plotW, plotH, viewMaxAlt, mapX, mapY);
        this.drawCorridorsAndTower(ctx, state, padTop, padBottom, plotH, viewMaxAlt, mapX, mapY);
        this.drawTrail(ctx, mapX, mapY);
        this.drawVehicle(ctx, state, mapX(clos), mapY(alt));
        this.drawHudAnnotations(ctx, w, h, state);
    }

    drawGrid(ctx, w, h, padTop, padBottom, padSide, plotW, plotH, viewMaxAlt, mapX, mapY) {
        ctx.strokeStyle = "rgba(51, 255, 102, 0.12)";
        ctx.lineWidth = 1;
        ctx.font = "11px Courier New";
        ctx.fillStyle = "#5c7a67";

        // HORIZONTAL ALTITUDE LINES
        const stepCount = 6;
        for (let i = 0; i <= stepCount; i++) {
            const altVal = (viewMaxAlt / stepCount) * i;
            const y = mapY(altVal);
            ctx.beginPath();
            ctx.moveTo(padSide, y);
            ctx.lineTo(w - padSide, y);
            ctx.stroke();
            ctx.fillText(Math.round(altVal) + "m", 4, y + 3);
        }

        // VERTICAL CLOS OFFSET LINES
        [-300, -150, 0, 150, 300].forEach((offset) => {
            const x = mapX(offset);
            ctx.beginPath();
            ctx.moveTo(x, padTop);
            ctx.lineTo(x, h - padBottom);
            ctx.stroke();
            ctx.fillText((offset > 0 ? "+" : "") + offset + "m", x - 16, h - 18);
        });

        // GROUND LINE
        const groundY = mapY(0);
        ctx.strokeStyle = "#33ff66";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(padSide, groundY);
        ctx.lineTo(w - padSide, groundY);
        ctx.stroke();
    }

    drawCorridorsAndTower(ctx, state, padTop, padBottom, plotH, viewMaxAlt, mapX, mapY) {
        const groundY = mapY(0);
        const centerX = mapX(0);

        // CLOS IDEAL BEAM (X = 0)
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = "rgba(51, 255, 102, 0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(centerX, padTop);
        ctx.lineTo(centerX, groundY);
        ctx.stroke();

        // RANGE SAFETY CORRIDOR BOUNDARIES (+/- 380m)
        ctx.strokeStyle = "rgba(255, 59, 48, 0.45)";
        [-380, 380].forEach((limit) => {
            const lx = mapX(limit);
            ctx.beginPath();
            ctx.moveTo(lx, padTop);
            ctx.lineTo(lx, groundY);
            ctx.stroke();
        });

        // TARGET TEST ALTITUDE LINE (2000m)
        if (viewMaxAlt >= 2000) {
            const targetY = mapY(2000);
            ctx.strokeStyle = state && state.targetAltitudeReached ? "#33ff66" : "#ffb000";
            ctx.beginPath();
            ctx.moveTo(mapX(-380), targetY);
            ctx.lineTo(mapX(380), targetY);
            ctx.stroke();
            ctx.fillStyle = state && state.targetAltitudeReached ? "#33ff66" : "#ffb000";
            ctx.font = "11px Courier New";
            ctx.fillText(
                state && state.targetAltitudeReached ? "TARGET 2000m [CLEARED]" : "TARGET GATE: 2000m",
                mapX(-370),
                targetY - 5
            );
        }
        ctx.restore();

        // TOWER RECOVERY CATCH BOX (10m..150m, +/-30m)
        const catchTopY = mapY(150);
        const catchBotY = mapY(10);
        const catchLeftX = mapX(-30);
        const catchRightX = mapX(30);
        const isCatchActive = state && state.catchWindowActive;

        ctx.save();
        ctx.fillStyle = isCatchActive ? "rgba(51, 255, 102, 0.25)" : "rgba(255, 176, 0, 0.10)";
        ctx.strokeStyle = isCatchActive ? "#33ff66" : "#ffb000";
        ctx.lineWidth = isCatchActive ? 2 : 1;
        ctx.fillRect(catchLeftX, catchTopY, catchRightX - catchLeftX, Math.max(8, catchBotY - catchTopY));
        ctx.strokeRect(catchLeftX, catchTopY, catchRightX - catchLeftX, Math.max(8, catchBotY - catchTopY));

        // RECOVERY TOWER STRUCTURE
        ctx.strokeStyle = "#ffb000";
        ctx.lineWidth = 2;
        const towerX = mapX(-38);
        ctx.beginPath();
        ctx.moveTo(towerX, groundY);
        ctx.lineTo(towerX, catchTopY);
        ctx.lineTo(mapX(-18), catchTopY + 6);
        ctx.stroke();
        ctx.restore();
    }

    drawTrail(ctx, mapX, mapY) {
        if (this.trail.length < 2) {
            return;
        }
        ctx.save();
        ctx.strokeStyle = "rgba(51, 255, 102, 0.65)";
        ctx.lineWidth = 1.6;
        ctx.shadowColor = "#33ff66";
        ctx.shadowBlur = 6;
        ctx.beginPath();
        this.trail.forEach((pt, idx) => {
            const x = mapX(pt.x);
            const y = mapY(pt.y);
            if (idx === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        });
        ctx.stroke();
        ctx.restore();
    }

    drawVehicle(ctx, state, x, y) {
        const gimbalDeg = state ? (Number(state.gimbalAngleDeg) || 0) : 0;
        const throttle = state ? (Number(state.throttlePercent) || 0) : 0;
        const fuel = state ? (Number(state.fuelRemainingKg) || 0) : 1;
        const isLost = state && state.status === "LOST";

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((gimbalDeg * Math.PI) / 180);

        if (isLost) {
            // SIGNAL LOST VECTOR BURST
            ctx.strokeStyle = "#ff3b30";
            ctx.lineWidth = 2;
            for (let a = 0; a < 8; a++) {
                const ang = (a * Math.PI) / 4;
                ctx.beginPath();
                ctx.moveTo(Math.cos(ang) * 4, Math.sin(ang) * 4);
                ctx.lineTo(Math.cos(ang) * 16, Math.sin(ang) * 16);
                ctx.stroke();
            }
            ctx.restore();
            return;
        }

        // ENGINE EXHAUST PLUME
        if (throttle > 0 && fuel > 0) {
            const flameLen = 8 + (throttle / 100) * 22 + Math.random() * 5;
            ctx.strokeStyle = "#ffb000";
            ctx.fillStyle = "rgba(255, 176, 0, 0.7)";
            ctx.beginPath();
            ctx.moveTo(-4, 10);
            ctx.lineTo(0, 10 + flameLen);
            ctx.lineTo(4, 10);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }

        // RETRO VECTOR ROCKET SILHOUETTE
        ctx.strokeStyle = "#33ff66";
        ctx.fillStyle = "#08140c";
        ctx.lineWidth = 2;
        ctx.shadowColor = "#33ff66";
        ctx.shadowBlur = 8;

        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(5, -4);
        ctx.lineTo(5, 10);
        ctx.lineTo(-5, 10);
        ctx.lineTo(-5, -4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // FINS
        ctx.beginPath();
        ctx.moveTo(-5, 5);
        ctx.lineTo(-9, 12);
        ctx.lineTo(-5, 10);
        ctx.moveTo(5, 5);
        ctx.lineTo(9, 12);
        ctx.lineTo(5, 10);
        ctx.stroke();

        ctx.restore();
    }

    drawHudAnnotations(ctx, w, h, state) {
        ctx.save();
        ctx.font = "12px Courier New";

        // TOP-LEFT SCOPE LABEL
        ctx.fillStyle = "#33ff66";
        ctx.fillText("XS-01 VECTOR OSCILLOSCOPE // CH-1: ALT vs CLOS", 12, 20);

        // TOP-RIGHT WIND VECTOR
        const wind = state ? (Number(state.windAccelerationMps2) || 0) : 0;
        const windDir = wind > 0.1 ? ">>>" : (wind < -0.1 ? "<<<" : "---");
        ctx.fillStyle = "#ffb000";
        ctx.fillText(`CROSSWIND: ${wind.toFixed(2)} m/s^2 ${windDir}`, w - 240, 20);

        // OVERLAY BANNER IF PRESENT
        if (this.overlayText) {
            ctx.font = "bold 14px Courier New";
            ctx.fillStyle = this.overlayColor;
            const textW = ctx.measureText(this.overlayText).width;
            ctx.fillText(this.overlayText, (w - textW) / 2, 46);
        }

        ctx.restore();
    }
}