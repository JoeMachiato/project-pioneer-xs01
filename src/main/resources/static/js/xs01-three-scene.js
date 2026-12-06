class Xs01ThreeScene {
    constructor(mountEl, hudCanvas, options = {}) {
        this.mountEl = mountEl;
        this.hudCanvas = hudCanvas;
        this.hudCtx = hudCanvas.getContext("2d");

        this.isOverride = Boolean(options.override);
        this.maxThrustKn = Number(options.maxThrustKn) || 340;
        this.onLunarFinaleComplete = options.onLunarFinaleComplete || null;
        this.padTopY = 6.2;

        this.cameraModes = ["OPTICAL_TRACKER", "CHASE_CAM", "TOWER_CATCH"];
        this.cameraModeIndex = 0;
        this.cameraOverrideFn = null;

        this.state = null;
        this.trail = [];
        this.overlayText = "OPTICAL TRACKER READY — AWAITING IGNITION";
        this.overlayColor = "#ffb000";

        this.simAlt = 0;
        this.simClos = 0;
        this.simGimbal = 0;
        this.simVelY = 0;
        this.simVelX = 0;
        this.catchArmClosure = 0;
        this.umbilicalRetract = 0;

        this.failureTriggered = false;
        this.crashPhase = "NONE";
        this.tipAngle = 0;
        this.tipAngularVel = 0;
        this.tipDirection = 1;
        this.stallTilt = 0;
        this.flashIntensity = 0;
        this.staticNoiseTime = 0;

        // LUNAR DEPARTURE ORBITAL FINALE STATE
        this.lunarFinaleTriggered = false;
        this.lunarFinaleElapsed = 0;
        this.lunarOverlayFired = false;

        this.particles = [];
        this.debrisList = [];
        this.umbilicalArms = [];
        this.beaconLights = [];
        this.lastFrameTime = performance.now();
        this.lastTickTime = performance.now();
        this.camLookTarget = new THREE.Vector3(0, 22, 0);
        this.clockTime = 0;

        this.initThree();
        this.buildSkyAndSpace();
        this.buildEnvironment();
        this.buildLaunchComplex();
        this.buildRocket();
        this.buildParticlePool();

        this.resize();
        window.addEventListener("resize", () => this.resize());
        this.animate();
    }

    initThree() {
        this.scene = new THREE.Scene();

        this.lowSkyColor = new THREE.Color(this.isOverride ? 0x5c5358 : 0x6b9ac4);
        this.scene.background = this.lowSkyColor.clone();
        this.scene.fog = new THREE.FogExp2(this.lowSkyColor.getHex(), 0.00038);

        const rect = this.mountEl.getBoundingClientRect();
        const w = Math.max(320, Math.floor(rect.width));
        const h = Math.max(360, Math.floor(rect.height));

        this.camera = new THREE.PerspectiveCamera(46, w / h, 0.5, 65000);
        this.camera.position.set(54, 24, 96);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(w, h);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.mountEl.innerHTML = "";
        this.mountEl.appendChild(this.renderer.domElement);

        const hemi = new THREE.HemisphereLight(
            this.isOverride ? 0x997c82 : 0xcce2f5,
            0x363d2d,
            this.isOverride ? 0.65 : 0.85
        );
        this.scene.add(hemi);

        this.sunLight = new THREE.DirectionalLight(this.isOverride ? 0xffa88a : 0xffe8c2, this.isOverride ? 0.95 : 1.5);
        this.sunLight.position.set(-140, 145, -160);
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.width = 1024;
        this.sunLight.shadow.mapSize.height = 1024;
        this.sunLight.shadow.camera.near = 20;
        this.sunLight.shadow.camera.far = 600;
        const d = 160;
        this.sunLight.shadow.camera.left = -d;
        this.sunLight.shadow.camera.right = d;
        this.sunLight.shadow.camera.top = d;
        this.sunLight.shadow.camera.bottom = -d;
        this.scene.add(this.sunLight);

        this.explosionLight = new THREE.PointLight(0xff7b1a, 0, 260);
        this.scene.add(this.explosionLight);
    }

    // PROCEDURAL ATMOSPHERE SHADER SKY DOME + STARFIELD + 3D CRATERED MOON
    buildSkyAndSpace() {
        this.skyUniforms = {
            uZenithColor: { value: new THREE.Color(this.isOverride ? 0x3b333a : 0x2b6299) },
            uHorizonColor: { value: new THREE.Color(this.isOverride ? 0x706368 : 0xa5c8e4) },
            uGroundColor: { value: new THREE.Color(this.isOverride ? 0x262925 : 0x35493a) },
            uLimbColor: { value: new THREE.Color(0x38b6ff) },
            uSpaceFactor: { value: 0.0 }
        };

        const skyMat = new THREE.ShaderMaterial({
            uniforms: this.skyUniforms,
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
            vertexShader: `
                varying vec3 vLocalDir;
                void main() {
                    vLocalDir = normalize(position);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform vec3 uZenithColor;
                uniform vec3 uHorizonColor;
                uniform vec3 uGroundColor;
                uniform vec3 uLimbColor;
                uniform float uSpaceFactor;
                varying vec3 vLocalDir;

                void main() {
                    float h = vLocalDir.y;
                    vec3 col;
                    if (h >= 0.0) {
                        float t = pow(clamp(h, 0.0, 1.0), mix(0.55, 0.28, uSpaceFactor));
                        col = mix(uHorizonColor, uZenithColor, t);
                    } else {
                        float t = pow(clamp(-h, 0.0, 1.0), 0.45);
                        col = mix(uHorizonColor, uGroundColor, t);
                    }

                    // LUMINOUS THIN BLUE ATMOSPHERIC LIMB BAND VISIBLE IN STRATOSPHERE / SPACE
                    float limbCenter = mix(0.02, -0.06, uSpaceFactor);
                    float limbBand = exp(-pow((h - limbCenter) * 14.0, 2.0));
                    col += uLimbColor * limbBand * uSpaceFactor * 0.95;

                    gl_FragColor = vec4(col, 1.0);
                }
            `
        });

        this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(34000, 32, 24), skyMat);
        this.scene.add(this.skyDome);

        // FULL-SPHERE STARFIELD THAT FOLLOWS CAMERA SO IT NEVER CLIPS AT 100km+
        const starCount = 1600;
        const starPos = new Float32Array(starCount * 3);
        for (let i = 0; i < starCount; i++) {
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const radius = 26000;
            starPos[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
            starPos[i * 3 + 1] = radius * Math.cos(phi);
            starPos[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
        }
        const starGeo = new THREE.BufferGeometry();
        starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
        this.starMat = new THREE.PointsMaterial({
            color: 0xeaf4ff,
            size: 38,
            sizeAttenuation: true,
            transparent: true,
            opacity: 0.0,
            fog: false,
            depthWrite: false
        });
        this.stars = new THREE.Points(starGeo, this.starMat);
        this.scene.add(this.stars);

        // PROCEDURAL 3D CRATERED MOON IN UPPER SKY (TARGET FOR LUNAR DEPARTURE)
        const moonCanvas = document.createElement("canvas");
        moonCanvas.width = 512;
        moonCanvas.height = 256;
        const mctx = moonCanvas.getContext("2d");
        mctx.fillStyle = "#c8ccd0";
        mctx.fillRect(0, 0, 512, 256);

        // LUNAR MARIA (DARK BASALT PLAINS)
        mctx.fillStyle = "rgba(82, 88, 96, 0.55)";
        [[140, 110, 62], [235, 95, 48], [320, 130, 55], [190, 165, 36]].forEach(([mx, my, mr]) => {
            mctx.beginPath();
            mctx.arc(mx, my, mr, 0, Math.PI * 2);
            mctx.fill();
        });
        // CRATERS
        for (let i = 0; i < 95; i++) {
            const cx = Math.random() * 512;
            const cy = 20 + Math.random() * 216;
            const cr = 2 + Math.random() * 14;
            mctx.fillStyle = "rgba(65, 70, 76, 0.45)";
            mctx.beginPath(); mctx.arc(cx, cy, cr, 0, Math.PI * 2); mctx.fill();
            mctx.strokeStyle = "rgba(235, 238, 242, 0.35)";
            mctx.lineWidth = 1;
            mctx.stroke();
        }
        const moonTex = new THREE.CanvasTexture(moonCanvas);
        const moonMat = new THREE.MeshStandardMaterial({
            map: moonTex,
            roughness: 0.92,
            metalness: 0.05,
            emissive: new THREE.Color(0x202832),
            emissiveIntensity: 0.45,
            fog: false,
            transparent: true,
            opacity: 0.25
        });
        this.moonMat = moonMat;
        this.moonDir = new THREE.Vector3(-0.34, 0.44, -0.83).normalize();
        this.moonMesh = new THREE.Mesh(new THREE.SphereGeometry(1250, 28, 20), moonMat);
        this.scene.add(this.moonMesh);
    }

    buildEnvironment() {
        const groundGeo = new THREE.PlaneGeometry(16000, 16000, 32, 32);
        const groundMat = new THREE.MeshLambertMaterial({ color: this.isOverride ? 0x33362f : 0x415237 });
        const ground = new THREE.Mesh(groundGeo, groundMat);
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        this.scene.add(ground);

        const apron = new THREE.Mesh(
            new THREE.PlaneGeometry(250, 270),
            new THREE.MeshLambertMaterial({ color: 0x61625c })
        );
        apron.rotation.x = -Math.PI / 2;
        apron.position.set(0, 0.08, 20);
        apron.receiveShadow = true;
        this.scene.add(apron);

        const walkway = new THREE.Mesh(
            new THREE.BoxGeometry(10, 0.25, 130),
            new THREE.MeshLambertMaterial({ color: 0x737269 })
        );
        walkway.position.set(0, 0.16, 82);
        walkway.receiveShadow = true;
        this.scene.add(walkway);

        const stripeMat = new THREE.MeshBasicMaterial({ color: 0xc9962b });
        [-4.4, 4.4].forEach((x) => {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.28, 128), stripeMat);
            stripe.position.set(x, 0.17, 82);
            this.scene.add(stripe);
        });

        const hillMat = new THREE.MeshLambertMaterial({ color: this.isOverride ? 0x2a2d29 : 0x324531 });
        [
            { x: -380, z: -480, r: 190, h: 72 },
            { x: 140, z: -560, r: 240, h: 92 },
            { x: 460, z: -390, r: 210, h: 68 },
            { x: -520, z: -120, r: 170, h: 56 }
        ].forEach((hs) => {
            const hill = new THREE.Mesh(new THREE.ConeGeometry(hs.r, hs.h, 14), hillMat);
            hill.position.set(hs.x, hs.h * 0.45, hs.z);
            this.scene.add(hill);
        });

        // REALISTIC TROPOSPHERE CLOUD DECK (2.4km - 4.4km) YOU PUNCH THROUGH ON HIGH ASCENTS
        const cloudTex = this.createSmokeTexture();
        for (let i = 0; i < 42; i++) {
            const cMat = new THREE.SpriteMaterial({
                map: cloudTex,
                color: this.isOverride ? 0x998e92 : 0xf2f6fa,
                transparent: true,
                opacity: 0.42,
                depthWrite: false
            });
            const cloud = new THREE.Sprite(cMat);
            const ang = (i / 42) * Math.PI * 2 + Math.random() * 0.3;
            const dist = 160 + Math.random() * 2400;
            cloud.position.set(Math.cos(ang) * dist, 2400 + Math.random() * 2000, Math.sin(ang) * dist);
            const scale = 320 + Math.random() * 480;
            cloud.scale.set(scale * 2.1, scale * 0.55, 1);
            this.scene.add(cloud);
        }
    }

    buildLaunchComplex() {
        const concreteMat = new THREE.MeshLambertMaterial({ color: 0x7e7c73 });
        const darkConcreteMat = new THREE.MeshLambertMaterial({ color: 0x2c2d2a });
        const steelMat = new THREE.MeshStandardMaterial({ color: 0x5c554a, roughness: 0.7, metalness: 0.5 });
        const hazardMat = new THREE.MeshLambertMaterial({ color: 0xc27b22 });

        [-13.5, 13.5].forEach((zOffset) => {
            const slab = new THREE.Mesh(new THREE.BoxGeometry(44, 5.2, 16), concreteMat);
            slab.position.set(0, 2.6, zOffset);
            slab.receiveShadow = true;
            slab.castShadow = true;
            this.scene.add(slab);
        });

        const rampMat = new THREE.MeshLambertMaterial({ color: 0x6f6e66 });
        [-25, 25].forEach((zPos) => {
            const ramp = new THREE.Mesh(new THREE.BoxGeometry(44, 2.6, 8), rampMat);
            ramp.position.set(0, 1.3, zPos);
            ramp.receiveShadow = true;
            this.scene.add(ramp);
        });

        const trenchFloor = new THREE.Mesh(new THREE.BoxGeometry(50, 0.6, 11.4), darkConcreteMat);
        trenchFloor.position.set(0, 0.35, 0);
        this.scene.add(trenchFloor);

        const deflector = new THREE.Mesh(new THREE.ConeGeometry(5.6, 3.6, 4), steelMat);
        deflector.position.set(0, 2.0, 0);
        deflector.rotation.y = Math.PI / 4;
        this.scene.add(deflector);

        const tableDeck = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 1.0, 16), steelMat);
        tableDeck.position.set(0, this.padTopY - 0.5, 0);
        tableDeck.castShadow = true;
        tableDeck.receiveShadow = true;
        this.scene.add(tableDeck);

        const blastHole = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 1.08, 16), darkConcreteMat);
        blastHole.position.set(0, this.padTopY - 0.5, 0);
        this.scene.add(blastHole);

        [[-5.5, -5.5], [5.5, -5.5], [-5.5, 5.5], [5.5, 5.5]].forEach(([lx, lz]) => {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, this.padTopY, 1.4), steelMat);
            leg.position.set(lx, this.padTopY / 2, lz);
            this.scene.add(leg);

            const clamp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 1.1), hazardMat);
            clamp.position.set(lx * 0.62, this.padTopY + 1.0, lz * 0.62);
            this.scene.add(clamp);
        });

        // STEEL LATTICE RECOVERY TOWER (192m TO COVER FULL 150m CATCH WINDOW)
        this.towerGroup = new THREE.Group();
        const towerX = -20;
        const towerH = 192;
        const towerW = 10;

        const colGeo = new THREE.BoxGeometry(1.1, towerH, 1.1);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
            const col = new THREE.Mesh(colGeo, steelMat);
            col.position.set(towerX + sx * (towerW / 2), towerH / 2, sz * (towerW / 2));
            col.castShadow = true;
            this.towerGroup.add(col);
        });

        const beamXGeo = new THREE.BoxGeometry(towerW + 1, 0.7, 0.7);
        const beamZGeo = new THREE.BoxGeometry(0.7, 0.7, towerW + 1);
        for (let y = 12; y <= towerH; y += 12) {
            [-1, 1].forEach((side) => {
                const bx = new THREE.Mesh(beamXGeo, y % 24 === 0 ? hazardMat : steelMat);
                bx.position.set(towerX, y, side * (towerW / 2));
                this.towerGroup.add(bx);

                const bz = new THREE.Mesh(beamZGeo, steelMat);
                bz.position.set(towerX + side * (towerW / 2), y, 0);
                this.towerGroup.add(bz);
            });
        }

        [18, 30].forEach((armY) => {
            const pivot = new THREE.Group();
            pivot.position.set(towerX + towerW / 2, armY, 0);
            const arm = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.9, 1.0), hazardMat);
            arm.position.set(6.6, 0, 0);
            pivot.add(arm);
            this.towerGroup.add(pivot);
            this.umbilicalArms.push(pivot);
        });

        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.5, 18, 6), steelMat);
        mast.position.set(towerX, towerH + 9, 0);
        this.towerGroup.add(mast);

        const beaconMesh = new THREE.Mesh(
            new THREE.SphereGeometry(1.2, 10, 10),
            new THREE.MeshBasicMaterial({ color: 0xff3b30 })
        );
        beaconMesh.position.set(towerX, towerH + 18, 0);
        this.towerGroup.add(beaconMesh);
        this.beaconLights.push(beaconMesh);

        this.catchCarriage = new THREE.Group();
        this.catchCarriage.position.set(towerX + towerW / 2, 48, 0);

        const carriageCore = new THREE.Mesh(new THREE.BoxGeometry(3.2, 7.5, 11.5), hazardMat);
        this.catchCarriage.add(carriageCore);

        this.leftCatchArm = new THREE.Group();
        this.leftCatchArm.position.set(1.2, 0, -4.2);
        const armMeshL = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 1.8), hazardMat);
        armMeshL.position.set(11, 0, 0);
        this.leftCatchArm.add(armMeshL);

        this.rightCatchArm = new THREE.Group();
        this.rightCatchArm.position.set(1.2, 0, 4.2);
        const armMeshR = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 1.8), hazardMat);
        armMeshR.position.set(11, 0, 0);
        this.rightCatchArm.add(armMeshR);

        this.catchCarriage.add(this.leftCatchArm);
        this.catchCarriage.add(this.rightCatchArm);
        this.towerGroup.add(this.catchCarriage);

        this.scene.add(this.towerGroup);

        const tankMat = new THREE.MeshStandardMaterial({ color: 0xd4d4ca, roughness: 0.45, metalness: 0.2 });
        const loxSphere = new THREE.Mesh(new THREE.SphereGeometry(12, 18, 14), tankMat);
        loxSphere.position.set(-88, 16, -68);
        loxSphere.castShadow = true;
        this.scene.add(loxSphere);

        for (let a = 0; a < 4; a++) {
            const ang = (a * Math.PI) / 2 + Math.PI / 4;
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 14, 6), steelMat);
            leg.position.set(-88 + Math.cos(ang) * 9, 7, -68 + Math.sin(ang) * 9);
            this.scene.add(leg);
        }

        const wtShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 46, 8), steelMat);
        wtShaft.position.set(92, 23, -55);
        this.scene.add(wtShaft);
        const wtTank = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 6.2, 14, 12), tankMat);
        wtTank.position.set(92, 49, -55);
        this.scene.add(wtTank);
    }

    createCheckerTexture() {
        const c = document.createElement("canvas");
        c.width = 256;
        c.height = 128;
        const ctx = c.getContext("2d");
        const cols = 8;
        const rows = 4;
        const cw = c.width / cols;
        const ch = c.height / rows;
        for (let r = 0; r < rows; r++) {
            for (let col = 0; col < cols; col++) {
                ctx.fillStyle = (r + col) % 2 === 0 ? "#e6e4dc" : "#181c1a";
                ctx.fillRect(col * cw, r * ch, cw, ch);
            }
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        return tex;
    }

    buildRocket() {
        this.rocketGroup = new THREE.Group();
        this.rocketGroup.position.set(0, this.padTopY, 0);

        const hullWhite = new THREE.MeshStandardMaterial({ color: 0xe6e4da, roughness: 0.4, metalness: 0.15 });
        const hullDark = new THREE.MeshStandardMaterial({ color: 0x262a28, roughness: 0.5, metalness: 0.45 });
        const checkerMat = new THREE.MeshStandardMaterial({ map: this.createCheckerTexture(), roughness: 0.45 });
        const metalNozzle = new THREE.MeshStandardMaterial({ color: 0x3b3e40, roughness: 0.35, metalness: 0.75 });

        const lowerStage = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 15, 20), hullWhite);
        lowerStage.position.y = 10.5;
        lowerStage.castShadow = true;
        this.rocketGroup.add(lowerStage);

        const rollBand = new THREE.Mesh(new THREE.CylinderGeometry(2.18, 2.18, 4.2, 20), checkerMat);
        rollBand.position.y = 20.1;
        this.rocketGroup.add(rollBand);

        const upperStage = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.15, 7.5, 20), hullWhite);
        upperStage.position.y = 25.9;
        upperStage.castShadow = true;
        this.rocketGroup.add(upperStage);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 1.98, 1.4, 20), hullDark);
        collar.position.y = 29.8;
        this.rocketGroup.add(collar);

        const noseCone = new THREE.Mesh(new THREE.ConeGeometry(1.95, 7.2, 20), hullWhite);
        noseCone.position.y = 34.1;
        noseCone.castShadow = true;
        this.rocketGroup.add(noseCone);

        const noseTip = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.32, 3.0, 8), hullDark);
        noseTip.position.y = 38.6;
        this.rocketGroup.add(noseTip);

        // MAX-Q PRANDTL-GLAUERT TRANSONIC VAPOR CONE
        this.vaporConeMat = new THREE.MeshBasicMaterial({
            color: 0xeef7ff,
            transparent: true,
            opacity: 0.0,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.vaporCone = new THREE.Mesh(new THREE.ConeGeometry(8.5, 11.5, 24, 1, true), this.vaporConeMat);
        this.vaporCone.position.y = 29.5;
        this.vaporCone.visible = false;
        this.rocketGroup.add(this.vaporCone);

        const finGeo = new THREE.BoxGeometry(0.32, 5.4, 3.2);
        for (let i = 0; i < 4; i++) {
            const angle = (i * Math.PI) / 2;
            const fin = new THREE.Mesh(finGeo, hullDark);
            fin.position.set(Math.sin(angle) * 3.1, 5.8, Math.cos(angle) * 3.1);
            fin.rotation.y = angle;
            fin.castShadow = true;
            this.rocketGroup.add(fin);
        }

        if (this.maxThrustKn >= 280) {
            [-3.2, 3.2].forEach((bx) => {
                const booster = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.0, 12.5, 14), hullWhite);
                booster.position.set(bx, 9.2, 0);
                booster.castShadow = true;
                this.rocketGroup.add(booster);

                const bNose = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.8, 14), hullDark);
                bNose.position.set(bx, 16.8, 0);
                this.rocketGroup.add(bNose);
            });
        }

        this.nozzlePivot = new THREE.Group();
        this.nozzlePivot.position.y = 3.0;

        const nozzleBell = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.75, 3.0, 16, 1, true), metalNozzle);
        nozzleBell.position.y = -1.5;
        this.nozzlePivot.add(nozzleBell);

        this.flameOuterMat = new THREE.MeshBasicMaterial({
            color: 0xffb338,
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.flameOuter = new THREE.Mesh(new THREE.ConeGeometry(1.75, 14, 14), this.flameOuterMat);
        this.flameOuter.rotation.x = Math.PI;
        this.flameOuter.position.y = -9.5;
        this.flameOuter.visible = false;
        this.nozzlePivot.add(this.flameOuter);

        const coreMat = new THREE.MeshBasicMaterial({
            color: 0xfff5d6,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.95, 9, 12), coreMat);
        this.flameCore.rotation.x = Math.PI;
        this.flameCore.position.y = -7.0;
        this.flameCore.visible = false;
        this.nozzlePivot.add(this.flameCore);

        this.engineLight = new THREE.PointLight(0xff9b30, 0, 160);
        this.engineLight.position.set(0, -5, 0);
        this.nozzlePivot.add(this.engineLight);

        this.rocketGroup.add(this.nozzlePivot);
        this.scene.add(this.rocketGroup);
    }

    createSmokeTexture() {
        const c = document.createElement("canvas");
        c.width = 64;
        c.height = 64;
        const ctx = c.getContext("2d");
        const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
        grad.addColorStop(0, "rgba(245, 244, 236, 0.9)");
        grad.addColorStop(0.55, "rgba(210, 212, 206, 0.45)");
        grad.addColorStop(1, "rgba(180, 184, 180, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
    }

    buildParticlePool() {
        const smokeTex = this.createSmokeTexture();
        for (let i = 0; i < 140; i++) {
            const mat = new THREE.SpriteMaterial({
                map: smokeTex,
                color: 0xe6e6dc,
                transparent: true,
                opacity: 0,
                depthWrite: false
            });
            const sprite = new THREE.Sprite(mat);
            sprite.visible = false;
            this.scene.add(sprite);
            this.particles.push({
                sprite,
                vx: 0, vy: 0, vz: 0,
                life: 0, maxLife: 1,
                baseScale: 4, growRate: 8
            });
        }
    }

    spawnParticle(x, y, z, vx, vy, vz, maxLife, baseScale, growRate, colorHex = 0xe6e6dc) {
        const p = this.particles.find((item) => item.life <= 0);
        if (!p) return;
        p.sprite.position.set(x, y, z);
        p.sprite.material.color.setHex(colorHex);
        p.sprite.scale.set(baseScale, baseScale, 1);
        p.sprite.visible = true;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.life = maxLife;
        p.maxLife = maxLife;
        p.baseScale = baseScale;
        p.growRate = growRate;
    }

    clearDebris() {
        this.debrisList.forEach((d) => this.scene.remove(d.mesh));
        this.debrisList = [];
    }

    detonateRocket(originX, originY, originZ) {
        this.crashPhase = "DETONATED";
        this.rocketGroup.visible = false;
        this.staticNoiseTime = 1.6;
        this.flashIntensity = 18.0;
        this.explosionLight.position.set(originX, originY + 4, originZ);

        for (let i = 0; i < 65; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 6 + Math.random() * 34;
            const isFire = i < 36;
            const color = isFire
                ? (i % 2 === 0 ? 0xff4d00 : 0xffbe2e)
                : (i % 2 === 0 ? 0x262624 : 0x4a4844);
            this.spawnParticle(
                originX + (Math.random() - 0.5) * 10,
                Math.max(2, originY + (Math.random() - 0.3) * 10),
                originZ + (Math.random() - 0.5) * 10,
                Math.cos(ang) * spd,
                (isFire ? 6 : 12) + Math.random() * 24,
                Math.sin(ang) * spd,
                (isFire ? 1.2 : 2.6) + Math.random() * 1.4,
                isFire ? 9 + Math.random() * 9 : 11 + Math.random() * 10,
                isFire ? 18 : 22,
                color
            );
        }

        const debrisColors = [0xd8d6cc, 0x262a28, 0x454542, 0xc27b22];
        for (let i = 0; i < 18; i++) {
            const mat = new THREE.MeshStandardMaterial({
                color: debrisColors[i % debrisColors.length],
                roughness: 0.7,
                metalness: 0.3
            });
            const geo = i === 0
                ? new THREE.ConeGeometry(1.8, 5.2, 10)
                : (i % 3 === 0 ? new THREE.CylinderGeometry(1.4, 1.4, 3.6, 8) : new THREE.BoxGeometry(2.8, 0.5, 2.2));

            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(
                originX + (Math.random() - 0.5) * 6,
                Math.max(4, originY + (Math.random() - 0.5) * 8),
                originZ + (Math.random() - 0.5) * 6
            );
            mesh.castShadow = true;
            this.scene.add(mesh);

            const ang = Math.random() * Math.PI * 2;
            const horiz = 10 + Math.random() * 26;
            this.debrisList.push({
                mesh,
                vx: Math.cos(ang) * horiz,
                vy: 14 + Math.random() * 24,
                vz: Math.sin(ang) * horiz,
                rx: (Math.random() - 0.5) * 7,
                ry: (Math.random() - 0.5) * 7,
                rz: (Math.random() - 0.5) * 7,
                smokeTimer: 0
            });
        }
    }

    triggerFailureSequence(isArchiveLoad = false) {
        if (this.failureTriggered) return;
        this.failureTriggered = true;

        if (isArchiveLoad) {
            this.crashPhase = "DETONATED";
            this.rocketGroup.visible = false;
            return;
        }

        if (this.simAlt < 25) {
            this.crashPhase = "TIPPING";
            this.tipDirection = 1;
            this.tipAngle = this.stallTilt || -0.08;
            this.tipAngularVel = -0.35;
            return;
        }

        this.detonateRocket(this.rocketGroup.position.x, this.rocketGroup.position.y + 14, this.rocketGroup.position.z);
    }

    setCameraOverride(fn) {
        this.cameraOverrideFn = fn;
    }

    cycleCameraMode() {
        this.cameraModeIndex = (this.cameraModeIndex + 1) % this.cameraModes.length;
        return this.cameraModes[this.cameraModeIndex];
    }

    getCameraModeLabel() {
        if (this.lunarFinaleTriggered) return "ORBITAL TLI CAM";
        return this.cameraModes[this.cameraModeIndex].replace("_", " ");
    }

    getAtmosphereLayerLabel() {
        if (this.simAlt >= 100000) return "KARMAN LINE // SPACE";
        if (this.simAlt >= 50000) return "MESOSPHERE";
        if (this.simAlt >= 12000) return "STRATOSPHERE";
        return "TROPOSPHERE";
    }

    setOverlay(text, color = "#33ff66") {
        this.overlayText = text;
        this.overlayColor = color;
    }

    resetTrail() {
        this.trail = [];
        this.failureTriggered = false;
        this.crashPhase = "NONE";
        this.tipAngle = 0;
        this.tipAngularVel = 0;
        this.stallTilt = 0;
        this.umbilicalRetract = 0;
        this.lunarFinaleTriggered = false;
        this.lunarFinaleElapsed = 0;
        this.lunarOverlayFired = false;
        this.clearDebris();
        this.rocketGroup.visible = true;
        this.rocketGroup.rotation.set(0, 0, 0);
        this.simAlt = 0;
        this.simClos = 0;
        this.simGimbal = 0;
        this.catchArmClosure = 0;
    }

    setTrailFromLogs(logs) {
        this.trail = logs.map((pt) => ({
            x: Number(pt.closDeviationMeters) || 0,
            y: Number(pt.altitudeMeters) || 0
        }));
    }

    updateTelemetry(state) {
        this.state = state;
        if (!state) return;
        this.lastTickTime = performance.now();

        const alt = Number(state.altitudeMeters) || 0;
        const clos = Number(state.closDeviationMeters) || 0;
        this.trail.push({ x: clos, y: alt });
        if (this.trail.length > 350) this.trail.shift();

        if (state.status === "LOST") {
            const isArchive = Boolean(state.eventMessage && state.eventMessage.startsWith("MISSION STATUS:"));
            this.triggerFailureSequence(isArchive);
        } else if (state.status === "LUNAR_TRANSIT" && !this.lunarFinaleTriggered) {
            const isArchive = Boolean(state.eventMessage && state.eventMessage.startsWith("MISSION STATUS:"));
            this.lunarFinaleTriggered = true;
            this.lunarFinaleElapsed = 0;
            this.lunarOverlayFired = isArchive;
            this.simAlt = Math.max(alt, 100000);
        }
    }

    resize() {
        if (!this.mountEl || !this.renderer) return;
        const rect = this.mountEl.getBoundingClientRect();
        const w = Math.max(320, Math.floor(rect.width));
        const h = Math.max(360, Math.floor(rect.height));

        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);

        this.hudCanvas.width = w;
        this.hudCanvas.height = h;
    }

    updateAtmosphereVisuals() {
        const alt = this.simAlt;
        // REALISTIC TRANSITION: 0-12km TROPOSPHERE, 12-50km STRATOSPHERE, 50-100km SPACE
        const tropo = THREE.MathUtils.clamp(alt / 12000, 0, 1);
        const strato = THREE.MathUtils.clamp((alt - 12000) / 38000, 0, 1);
        const space = THREE.MathUtils.clamp((alt - 18000) / 62000, 0, 1);

        const zenithDay = new THREE.Color(this.isOverride ? 0x3b333a : 0x2b6299);
        const zenithStrato = new THREE.Color(0x0b1c3d);
        const zenithSpace = new THREE.Color(0x02040a);

        const horizonDay = new THREE.Color(this.isOverride ? 0x706368 : 0xa5c8e4);
        const horizonStrato = new THREE.Color(0x3a6fa8);
        const horizonSpace = new THREE.Color(0x06101f);

        const groundDay = new THREE.Color(this.isOverride ? 0x262925 : 0x35493a);
        const groundSpace = new THREE.Color(0x091626);

        const curZenith = zenithDay.clone().lerp(zenithStrato, tropo).lerp(zenithSpace, strato);
        const curHorizon = horizonDay.clone().lerp(horizonStrato, tropo).lerp(horizonSpace, space);
        const curGround = groundDay.clone().lerp(groundSpace, space);

        this.skyUniforms.uZenithColor.value.copy(curZenith);
        this.skyUniforms.uHorizonColor.value.copy(curHorizon);
        this.skyUniforms.uGroundColor.value.copy(curGround);
        this.skyUniforms.uSpaceFactor.value = space;

        this.scene.fog.color.copy(curHorizon);
        this.scene.fog.density = 0.00038 * Math.exp(-alt / 9000);

        // STARS APPEAR IN UPPER STRATOSPHERE (20km+) AND SHINE FULL IN SPACE
        this.starMat.opacity = THREE.MathUtils.clamp((alt - 18000) / 42000, 0, 0.96);

        // MOON BECOMES CRISP & LUMINOUS ABOVE 15km
        this.moonMat.opacity = THREE.MathUtils.clamp(0.18 + (alt - 8000) / 35000, 0.18, 1.0);
        this.moonMat.emissiveIntensity = THREE.MathUtils.clamp(0.35 + space * 0.45, 0.35, 0.8);
    }

    updateSimulationVisuals(dt) {
        this.clockTime += dt;
        const st = this.state;

        const targetAlt = st ? (Number(st.altitudeMeters) || 0) : 0;
        const targetClos = st ? (Number(st.closDeviationMeters) || 0) : 0;
        const targetGimbal = st ? (Number(st.gimbalAngleDeg) || 0) : 0;
        const throttle = st ? (Number(st.throttlePercent) || 0) : 0;
        const fuel = st ? (Number(st.fuelRemainingKg) || 0) : 1;
        const isLost = st && st.status === "LOST";
        const isRecovered = st && st.status === "RECOVERED";
        const isLunar = st && st.status === "LUNAR_TRANSIT";
        const isInFlight = st && st.status === "IN_FLIGHT";

        this.simVelY = st ? (Number(st.verticalVelocityMps) || 0) : 0;
        this.simVelX = st ? (Number(st.horizontalVelocityMps) || 0) : 0;

        const secsSinceTick = this.lastTickTime
            ? Math.min(0.22, (performance.now() - this.lastTickTime) / 1000)
            : 0;
        const predictedAlt = isInFlight ? Math.max(0, targetAlt + this.simVelY * secsSinceTick) : targetAlt;
        const predictedClos = isInFlight ? targetClos + this.simVelX * secsSinceTick : targetClos;

        const smoothAlpha = 1 - Math.exp(-10 * dt);
        if (!isLunar) {
            this.simAlt += (predictedAlt - this.simAlt) * smoothAlpha;
            const visualClosTarget = isRecovered ? THREE.MathUtils.clamp(targetClos, -4, 4) : predictedClos;
            this.simClos += (visualClosTarget - this.simClos) * smoothAlpha;
            this.simGimbal += (targetGimbal - this.simGimbal) * smoothAlpha;
        }

        // RETRACT UMBILICAL SWING ARMS ONCE ENGINE IGNITES
        const shouldRetractUmbilicals = isInFlight || isLost || isLunar || this.simAlt > 0.5;
        this.umbilicalRetract += ((shouldRetractUmbilicals ? 1 : 0) - this.umbilicalRetract) * Math.min(1, dt * 3.5);
        this.umbilicalArms.forEach((pivot) => {
            pivot.rotation.y = this.umbilicalRetract * 1.15;
        });

        const isPadStalling = isInFlight && this.simAlt < 0.8 && throttle > 20 && (Number(st.flightTimeSec) || 0) > 0.35;

        // LUNAR DEPARTURE ORBITAL MANEUVER ANIMATION
        if (this.lunarFinaleTriggered) {
            this.lunarFinaleElapsed += dt;
            const t = this.lunarFinaleElapsed;

            // PITCH ROCKET TOWARD THE MOON & ACCELERATE ALONG TRANSLUNAR VECTOR
            const pitchProgress = Math.min(1, t / 2.2);
            this.rocketGroup.position.set(
                this.simClos + this.moonDir.x * Math.max(0, t - 0.8) * 18,
                this.padTopY + this.simAlt + this.moonDir.y * Math.max(0, t - 0.8) * 18,
                this.moonDir.z * Math.max(0, t - 0.8) * 18
            );
            this.rocketGroup.rotation.set(
                -0.68 * pitchProgress,
                0,
                0.42 * pitchProgress
            );

            // WIDE VACUUM TLI BURN PLUME
            this.flameOuter.visible = true;
            this.flameCore.visible = true;
            const vacFlicker = 0.92 + Math.random() * 0.16;
            this.flameOuterMat.color.setHex(0x88b8ff);
            this.flameOuterMat.opacity = 0.52;
            this.flameOuter.scale.set(3.2 * vacFlicker, 2.2 * vacFlicker, 3.2 * vacFlicker);
            this.flameOuter.position.y = -17.5;
            this.flameCore.scale.set(1.3, 1.4, 1.3);
            this.flameCore.position.y = -10.0;
            this.engineLight.intensity = 4.5;
            this.vaporCone.visible = false;

            if (!this.lunarOverlayFired && t >= 3.8) {
                this.lunarOverlayFired = true;
                if (typeof this.onLunarFinaleComplete === "function") {
                    this.onLunarFinaleComplete();
                }
            }
        } else if (this.crashPhase === "TIPPING") {
            this.tipAngularVel -= dt * 2.15 * this.tipDirection;
            this.tipAngle += this.tipAngularVel * dt;

            this.rocketGroup.position.set(
                this.simClos + Math.sin(-this.tipAngle) * 3.0,
                this.padTopY,
                0
            );
            this.rocketGroup.rotation.z = this.tipAngle;
            this.flameOuter.visible = true;
            this.flameCore.visible = true;
            this.flameOuter.scale.set(1.1, 0.7 + Math.random() * 0.5, 1.1);
            this.engineLight.intensity = 4.0 + Math.random() * 3.0;

            if (Math.random() < 0.9) {
                const midX = this.rocketGroup.position.x - Math.sin(this.tipAngle) * 14;
                const midY = this.padTopY + Math.cos(this.tipAngle) * 14;
                this.spawnParticle(
                    midX + (Math.random() - 0.5) * 4,
                    midY + (Math.random() - 0.5) * 4,
                    (Math.random() - 0.5) * 4,
                    (Math.random() - 0.5) * 12,
                    6 + Math.random() * 10,
                    (Math.random() - 0.5) * 12,
                    1.2, 5, 12,
                    Math.random() < 0.5 ? 0xff621a : 0x383836
                );
            }

            if (Math.abs(this.tipAngle) >= 1.28) {
                const impactX = this.rocketGroup.position.x - Math.sin(this.tipAngle) * 20;
                this.detonateRocket(impactX, this.padTopY + 3.5, 0);
            }
        } else if (this.crashPhase === "NONE") {
            let jitterX = 0;
            if (isPadStalling) {
                this.stallTilt = Math.max(-0.22, this.stallTilt - dt * 0.048);
                jitterX = (Math.random() - 0.5) * 0.65;
            } else {
                this.stallTilt *= 0.9;
            }

            this.rocketGroup.position.set(this.simClos + jitterX, this.padTopY + this.simAlt, 0);
            const tiltRad = isRecovered
                ? 0
                : (isPadStalling
                    ? this.stallTilt + Math.sin(this.clockTime * 26) * 0.025
                    : THREE.MathUtils.clamp((-this.simGimbal * 0.65 - this.simVelX * 0.25) * (Math.PI / 180), -0.36, 0.36));

            this.rocketGroup.rotation.set(0, 0, tiltRad);
            this.nozzlePivot.rotation.z = THREE.MathUtils.degToRad(this.simGimbal * 1.1);
        }

        // MAX-Q PRANDTL-GLAUERT VAPOR CONE
        if (!this.lunarFinaleTriggered && isInFlight && st && this.simAlt < 22000) {
            const qRatio = (Number(st.dynamicPressureKpa) || 0) / Math.max(1, Number(st.maxQLimitKpa) || 48);
            if (qRatio > 0.52) {
                this.vaporCone.visible = true;
                const intensity = THREE.MathUtils.clamp((qRatio - 0.52) / 0.55, 0, 1);
                this.vaporConeMat.opacity = intensity * (0.32 + Math.random() * 0.14);
                const s = 0.85 + intensity * 0.4 + Math.random() * 0.08;
                this.vaporCone.scale.set(s, 0.9 + intensity * 0.3, s);
            } else {
                this.vaporCone.visible = false;
            }
        } else if (!this.lunarFinaleTriggered) {
            this.vaporCone.visible = false;
        }

        // ENGINE EXHAUST PLUME WITH REALISTIC VACUUM EXPANSION AT HIGH ALTITUDE
        const engineFiring = !this.lunarFinaleTriggered && this.crashPhase === "NONE"
            && !isLost && !isRecovered && throttle > 1 && fuel > 0 && isInFlight;
        if (!this.lunarFinaleTriggered && this.crashPhase !== "TIPPING") {
            this.flameOuter.visible = engineFiring;
            this.flameCore.visible = engineFiring;
        }

        if (engineFiring) {
            const tFactor = throttle / 100;
            const vacExpand = THREE.MathUtils.clamp((this.simAlt - 12000) / 48000, 0, 1);
            const flicker = 0.88 + Math.random() * 0.26;
            const plumeWidth = (0.8 + tFactor * 0.4) * (1.0 + vacExpand * 2.1);
            const plumeLen = (0.55 + tFactor * 1.25) * (1.0 + vacExpand * 0.75) * flicker;

            this.flameOuterMat.color.setHex(0xffb338).lerp(new THREE.Color(0xd68aff), vacExpand * 0.55);
            this.flameOuterMat.opacity = 0.9 - vacExpand * 0.42;

            this.flameOuter.scale.set(plumeWidth, plumeLen, plumeWidth);
            this.flameOuter.position.y = -3.0 - plumeLen * 6.5;
            this.flameCore.scale.set(0.7 + tFactor * 0.35, plumeLen * 0.85, 0.7 + tFactor * 0.35);
            this.flameCore.position.y = -3.0 - plumeLen * 4.5;
            this.engineLight.intensity = 2.8 + tFactor * 5.2 * flicker;

            if (this.simAlt < 130 && Math.random() < 0.92) {
                const side = Math.random() < 0.5 ? -1 : 1;
                const smokeColor = isPadStalling && Math.random() < 0.35 ? 0x554d46 : 0xeae8df;
                this.spawnParticle(
                    this.simClos + side * (5 + Math.random() * 6),
                    2.6 + Math.random() * 2,
                    (Math.random() - 0.5) * 6,
                    side * (20 + Math.random() * 22),
                    3.0 + Math.random() * 6,
                    (Math.random() - 0.5) * 14,
                    2.2 + Math.random() * 1.4,
                    7 + Math.random() * 5,
                    16,
                    smokeColor
                );
            } else if (this.simAlt < 32000 && Math.random() < 0.65 * (1 - vacExpand * 0.8)) {
                this.spawnParticle(
                    this.simClos + (Math.random() - 0.5) * 2,
                    this.padTopY + this.simAlt - 2,
                    (Math.random() - 0.5) * 2,
                    (Math.random() - 0.5) * 3,
                    -10 - Math.random() * 8,
                    (Math.random() - 0.5) * 3,
                    1.1 + Math.random() * 0.7,
                    3.5 + vacExpand * 4,
                    9,
                    0xdadcd6
                );
            }
        } else if (!this.lunarFinaleTriggered && this.crashPhase === "NONE") {
            this.engineLight.intensity = 0;
            if (!isLost && this.simAlt < 5 && Math.random() < 0.16) {
                this.spawnParticle(
                    (Math.random() - 0.5) * 4,
                    this.padTopY + 14 + Math.random() * 6,
                    (Math.random() - 0.5) * 3,
                    2.8 + Math.random() * 2.5,
                    0.8,
                    (Math.random() - 0.5) * 2,
                    2.6, 3.0, 4.5,
                    0xdde6ea
                );
            }
        } else if (this.crashPhase === "DETONATED" && this.simAlt < 30 && Math.random() < 0.28) {
            this.spawnParticle(
                14 + (Math.random() - 0.5) * 12,
                this.padTopY + 1,
                (Math.random() - 0.5) * 10,
                2.5 + (Math.random() - 0.5) * 4,
                7 + Math.random() * 6,
                (Math.random() - 0.5) * 4,
                2.8, 5, 14,
                Math.random() < 0.25 ? 0xff5a14 : 0x2e2d2b
            );
        }

        if (this.flashIntensity > 0) {
            this.flashIntensity = Math.max(0, this.flashIntensity - dt * 22);
            this.explosionLight.intensity = this.flashIntensity;
        }

        for (let i = 0; i < this.debrisList.length; i++) {
            const d = this.debrisList[i];
            d.vy -= 24.0 * dt;
            d.mesh.position.x += d.vx * dt;
            d.mesh.position.y += d.vy * dt;
            d.mesh.position.z += d.vz * dt;
            d.mesh.rotation.x += d.rx * dt;
            d.mesh.rotation.y += d.ry * dt;
            d.mesh.rotation.z += d.rz * dt;

            if (d.mesh.position.y < 1.2) {
                d.mesh.position.y = 1.2;
                d.vy = -d.vy * 0.34;
                d.vx *= 0.68;
                d.vz *= 0.68;
                d.rx *= 0.65;
                d.ry *= 0.65;
                d.rz *= 0.65;
            } else {
                d.smokeTimer += dt;
                if (d.smokeTimer > 0.12) {
                    d.smokeTimer = 0;
                    this.spawnParticle(d.mesh.position.x, d.mesh.position.y, d.mesh.position.z, 0, 2, 0, 0.7, 2.2, 5, 0x3b3a38);
                }
            }
        }

        // SLIDING TOWER CATCH ARMS ALIGNED TO ROCKET UPPER COLLAR (+28m) UP TO 150m WINDOW
        const collarY = this.padTopY + this.simAlt + 28;
        const shouldTrackCatch = isRecovered || (st && st.targetAltitudeReached && this.simAlt < 175);
        const targetCarriageY = shouldTrackCatch ? THREE.MathUtils.clamp(collarY, 28, 184) : 48;
        const carriageRate = isRecovered ? 18 : 12;
        this.catchCarriage.position.y += (targetCarriageY - this.catchCarriage.position.y) * (1 - Math.exp(-carriageRate * dt));

        const targetArmClose = isRecovered ? 1.0 : (st && st.catchWindowActive ? 0.35 : 0.0);
        this.catchArmClosure += (targetArmClose - this.catchArmClosure) * (1 - Math.exp(-9 * dt));
        const armAngle = THREE.MathUtils.lerp(0.42, -0.14, this.catchArmClosure);
        this.leftCatchArm.rotation.y = armAngle;
        this.rightCatchArm.rotation.y = -armAngle;

        this.updateAtmosphereVisuals();

        const pulse = 0.5 + 0.5 * Math.sin(this.clockTime * (this.isOverride ? 9.0 : 3.2));
        this.beaconLights.forEach((b) => b.scale.setScalar(0.85 + pulse * 0.55));

        for (let i = 0; i < this.particles.length; i++) {
            const p = this.particles[i];
            if (p.life <= 0) continue;
            p.life -= dt;
            if (p.life <= 0) {
                p.sprite.visible = false;
                continue;
            }
            p.sprite.position.x += p.vx * dt;
            p.sprite.position.y += p.vy * dt;
            p.sprite.position.z += p.vz * dt;
            p.vx *= 0.985;
            p.vz *= 0.985;
            const ageRatio = 1 - p.life / p.maxLife;
            const s = p.baseScale + ageRatio * p.growRate;
            p.sprite.scale.set(s, s, 1);
            p.sprite.material.opacity = (1 - ageRatio) * 0.64;
        }

        if (this.staticNoiseTime > 0) {
            this.staticNoiseTime = Math.max(0, this.staticNoiseTime - dt);
        }

        this.updateCamera(dt, engineFiring || this.crashPhase === "TIPPING");

        // KEEP SKY DOME, STARFIELD & MOON ANCHORED AROUND CAMERA AT ANY ALTITUDE (UP TO 100km+)
        this.skyDome.position.copy(this.camera.position);
        this.stars.position.copy(this.camera.position);
        this.moonMesh.position.copy(this.camera.position).addScaledVector(this.moonDir, 22000);
        this.moonMesh.lookAt(this.camera.position);
    }

    updateCamera(dt, highVibration) {
        if (this.cameraOverrideFn) {
            this.cameraOverrideFn(this.camera, dt, this);
            return;
        }

        // WIDE ORBITAL SWEEP CAMERA FRAMING ROCKET DEPARTING TOWARD THE MOON
        if (this.lunarFinaleTriggered) {
            const rPos = this.rocketGroup.position;
            const desiredPos = new THREE.Vector3(rPos.x + 48, rPos.y - 16, rPos.z + 82);
            this.camera.fov += (54 - this.camera.fov) * (1 - Math.exp(-3 * dt));
            this.camera.updateProjectionMatrix();
            this.camera.position.lerp(desiredPos, 1 - Math.exp(-3.5 * dt));

            const lookBetween = rPos.clone().add(new THREE.Vector3(-18, 26, -45));
            this.camera.lookAt(lookBetween);
            return;
        }

        const rocketCenter = new THREE.Vector3(this.simClos, this.padTopY + this.simAlt + 18, 0);
        const mode = this.cameraModes[this.cameraModeIndex];
        const desiredPos = new THREE.Vector3();
        let targetFov = 46;

        if (mode === "OPTICAL_TRACKER") {
            desiredPos.set(58 + this.simClos * 0.15, 22 + Math.min(28, this.simAlt * 0.04), 108);
            const dist = desiredPos.distanceTo(rocketCenter);
            targetFov = THREE.MathUtils.clamp(48 - Math.log10(Math.max(100, dist) / 100) * 24, 14, 48);
            this.camera.position.lerp(desiredPos, 1 - Math.exp(-7 * dt));
        } else if (mode === "CHASE_CAM") {
            desiredPos.set(this.simClos + 30, this.padTopY + this.simAlt + 20, 86);
            targetFov = 50;
            this.camera.position.copy(desiredPos);
        } else {
            desiredPos.set(-14, Math.max(40, this.padTopY + this.simAlt + 42), 86);
            targetFov = 46;
            this.camera.position.copy(desiredPos);
        }

        const nextFov = this.camera.fov + (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
        if (Math.abs(nextFov - this.camera.fov) > 0.01) {
            this.camera.fov = nextFov;
            this.camera.updateProjectionMatrix();
        }

        let shakeAmp = 0;
        if (highVibration && this.simAlt < 160) shakeAmp = 0.18;
        if (this.state && this.state.dynamicPressureKpa > 26 && this.simAlt < 25000) shakeAmp = Math.max(shakeAmp, 0.14);
        if (this.staticNoiseTime > 0) shakeAmp = 0.85;

        const lookTarget = rocketCenter.clone();
        if (shakeAmp > 0) {
            const t = this.clockTime;
            lookTarget.x += Math.sin(t * 47.0) * shakeAmp;
            lookTarget.y += Math.cos(t * 53.0) * shakeAmp;
        }

        this.camera.lookAt(lookTarget);
    }

    renderHudOverlay() {
        const ctx = this.hudCtx;
        const w = this.hudCanvas.width;
        const h = this.hudCanvas.height;
        ctx.clearRect(0, 0, w, h);

        if (this.staticNoiseTime > 0) {
            ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.28, this.staticNoiseTime * 0.2)})`;
            for (let i = 0; i < 160; i++) {
                ctx.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 24, 2);
            }
        }

        const hudAccent = this.lunarFinaleTriggered ? "#38b6ff" : "#33ff66";
        ctx.strokeStyle = this.lunarFinaleTriggered ? "rgba(56, 182, 255, 0.72)" : "rgba(51, 255, 102, 0.55)";
        ctx.lineWidth = 1.4;
        const pad = 16;
        const len = 18;
        [[pad, pad, 1, 1], [w - pad, pad, -1, 1], [pad, h - pad, 1, -1], [w - pad, h - pad, -1, -1]].forEach(([x, y, dx, dy]) => {
            ctx.beginPath();
            ctx.moveTo(x + dx * len, y);
            ctx.lineTo(x, y);
            ctx.lineTo(x, y + dy * len);
            ctx.stroke();
        });

        ctx.strokeStyle = this.lunarFinaleTriggered ? "rgba(56, 182, 255, 0.4)" : "rgba(255, 176, 0, 0.35)";
        ctx.beginPath();
        ctx.moveTo(w / 2 - 14, h / 2); ctx.lineTo(w / 2 - 5, h / 2);
        ctx.moveTo(w / 2 + 5, h / 2); ctx.lineTo(w / 2 + 14, h / 2);
        ctx.moveTo(w / 2, h / 2 - 14); ctx.lineTo(w / 2, h / 2 - 5);
        ctx.moveTo(w / 2, h / 2 + 5); ctx.lineTo(w / 2, h / 2 + 14);
        ctx.stroke();

        ctx.font = "12px Courier New";
        ctx.fillStyle = hudAccent;
        ctx.fillText(`OPTICAL TRACKER // ${this.getCameraModeLabel()} // ${this.getAtmosphereLayerLabel()}`, 24, 30);

        const wind = this.state ? (Number(this.state.windAccelerationMps2) || 0) : 0;
        const windLabel = this.simAlt > 35000
            ? "ATM: VACUUM"
            : `WIND: ${wind.toFixed(2)} m/s^2 ${wind > 0.1 ? ">>>" : (wind < -0.1 ? "<<<" : "---")}`;
        ctx.fillStyle = this.lunarFinaleTriggered ? "#38b6ff" : "#ffb000";
        const wtw = ctx.measureText(windLabel).width;
        ctx.fillText(windLabel, w - wtw - 24, 30);

        if (this.overlayText) {
            ctx.font = "bold 13px Courier New";
            const tw = ctx.measureText(this.overlayText).width;
            ctx.fillStyle = "rgba(4, 8, 5, 0.78)";
            ctx.fillRect((w - tw) / 2 - 12, 48, tw + 24, 24);
            ctx.fillStyle = this.overlayColor;
            ctx.fillText(this.overlayText, (w - tw) / 2, 64);
        }

        if (!this.cameraOverrideFn && !this.lunarFinaleTriggered) {
            this.drawNavball(ctx, 76, h - 78, 50);
            this.drawMiniRadar(ctx, w - 154, h - 140, 132, 118);
        }
    }

    drawNavball(ctx, cx, cy, r) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();

        ctx.translate(cx, cy);
        const tilt = this.rocketGroup ? -this.rocketGroup.rotation.z : 0;
        ctx.rotate(tilt);

        ctx.fillStyle = "#194366";
        ctx.fillRect(-r - 4, -r - 4, (r + 4) * 2, r + 4);
        ctx.fillStyle = "#694123";
        ctx.fillRect(-r - 4, 0, (r + 4) * 2, r + 4);

        ctx.strokeStyle = "#e8f0e8";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-r, 0); ctx.lineTo(r, 0);
        ctx.stroke();

        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 1;
        [-22, -11, 11, 22].forEach((py) => {
            ctx.beginPath();
            ctx.moveTo(-14, py); ctx.lineTo(14, py);
            ctx.stroke();
        });

        const spd = Math.hypot(this.simVelX, this.simVelY);
        if (spd > 2) {
            const vxNorm = THREE.MathUtils.clamp(this.simVelX / Math.max(25, spd), -0.8, 0.8);
            const vyNorm = THREE.MathUtils.clamp(-this.simVelY / Math.max(25, spd), -0.8, 0.8);
            const mx = vxNorm * (r * 0.72);
            const my = vyNorm * (r * 0.72);
            ctx.strokeStyle = this.simVelY >= 0 ? "#33ff66" : "#ffb000";
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(mx, my, 5, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = "#ffb000";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 16, cy); ctx.lineTo(cx - 5, cy);
        ctx.lineTo(cx, cy + 5); ctx.lineTo(cx + 5, cy);
        ctx.lineTo(cx + 16, cy);
        ctx.stroke();

        ctx.strokeStyle = "#33ff66";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = "9px Courier New";
        ctx.fillStyle = "#33ff66";
        ctx.fillText("NAVBALL", cx - 20, cy + r + 12);
        ctx.restore();
    }

    drawMiniRadar(ctx, x, y, w, h) {
        ctx.save();
        ctx.fillStyle = "rgba(4, 10, 6, 0.82)";
        ctx.strokeStyle = this.simAlt >= 12000 ? "rgba(56, 182, 255, 0.65)" : "rgba(51, 255, 102, 0.55)";
        ctx.lineWidth = 1;
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);

        const isDeepSpace = this.simAlt > 5000;
        const maxAlt = isDeepSpace ? Math.max(100000, this.simAlt + 5000) : Math.max(2300, this.simAlt + 300);
        const mx = (clos) => x + w * 0.5 + THREE.MathUtils.clamp(clos / (isDeepSpace ? 2500 : 400), -0.48, 0.48) * w;
        const my = (alt) => y + h - 8 - THREE.MathUtils.clamp(alt / maxAlt, 0, 1) * (h - 20);

        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = "rgba(51, 255, 102, 0.35)";
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y + 12); ctx.lineTo(x + w / 2, y + h - 8);
        ctx.stroke();

        const gateAlt = isDeepSpace ? 100000 : 2000;
        const targetY = my(gateAlt);
        ctx.strokeStyle = isDeepSpace ? "#38b6ff" : (this.state && this.state.targetAltitudeReached ? "#33ff66" : "#ffb000");
        ctx.beginPath();
        ctx.moveTo(x + 4, targetY); ctx.lineTo(x + w - 4, targetY);
        ctx.stroke();
        ctx.setLineDash([]);

        if (this.trail.length > 1) {
            ctx.strokeStyle = isDeepSpace ? "#38b6ff" : "#33ff66";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            this.trail.forEach((pt, idx) => {
                const px = mx(pt.x);
                const py = my(pt.y);
                if (idx === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            });
            ctx.stroke();
        }

        ctx.fillStyle = this.state && this.state.status === "LOST" ? "#ff3b30" : (isDeepSpace ? "#38b6ff" : "#ffb000");
        ctx.beginPath();
        ctx.arc(mx(this.simClos), my(this.simAlt), 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = "9px Courier New";
        ctx.fillStyle = isDeepSpace ? "#38b6ff" : "#789182";
        ctx.fillText(isDeepSpace ? "KARMAN 100km" : "RADAR 2000m", x + 6, y + 10);
        ctx.restore();
    }

    animate() {
        requestAnimationFrame(() => this.animate());
        const now = performance.now();
        const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
        this.lastFrameTime = now;

        this.updateSimulationVisuals(dt);
        this.renderer.render(this.scene, this.camera);
        this.renderHudOverlay();
    }
}