package pl.edu.kessler.pioneer.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.edu.kessler.pioneer.dto.ArgusStateDto;
import pl.edu.kessler.pioneer.dto.FcsCommandDto;
import pl.edu.kessler.pioneer.model.ArgusTelemetryLog;
import pl.edu.kessler.pioneer.model.TestMission;
import pl.edu.kessler.pioneer.model.Vehicle;
import pl.edu.kessler.pioneer.model.enums.MissionStatus;
import pl.edu.kessler.pioneer.repository.ArgusTelemetryLogRepository;
import pl.edu.kessler.pioneer.repository.TestMissionRepository;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
@RequiredArgsConstructor
public class ArgusSimulationService {

    public static final double GRAVITY = 9.80665;
    public static final double TARGET_TEST_ALTITUDE_M = 2000.0;
    public static final double CATCH_MIN_ALT_M = 10.0;
    public static final double CATCH_MAX_ALT_M = 150.0;
    public static final double CATCH_MAX_DESCENT_SPEED_MPS = 40.0;
    public static final double CATCH_MAX_CLOS_DEVIATION_M = 30.0;
    public static final double RANGE_SAFETY_LIMIT_M = 380.0;
    public static final double LUNAR_DEPARTURE_ALT_M = 100_000.0;

    private final TestMissionRepository missionRepository;
    private final ArgusTelemetryLogRepository telemetryLogRepository;

    // ACTIVE FLIGHT SESSIONS HELD IN MEMORY FOR LOW-LATENCY REAL-TIME TICKS
    private final Map<Long, FlightSession> activeSessions = new ConcurrentHashMap<>();

    @Transactional
    public ArgusStateDto startFlight(Long missionId) {
        TestMission mission = loadMissionWithVehicle(missionId);
        Vehicle vehicle = mission.getVehicle();

        if (mission.getStatus() == MissionStatus.RECOVERED || mission.getStatus() == MissionStatus.LOST || mission.getStatus() == MissionStatus.LUNAR_TRANSIT) {
            return buildFinalStateFromDatabase(mission);
        }

        if (mission.getStatus() == MissionStatus.PREFLIGHT) {
            mission.setStatus(MissionStatus.IN_FLIGHT);
            missionRepository.save(mission);
        }

        double closGain = vehicle.getAvionicsUnit() != null ? vehicle.getAvionicsUnit().getClosGain() : 1.0;

        FlightSession session = new FlightSession(
                mission.getId(),
                mission.getMissionCode(),
                vehicle.getDesignation(),
                vehicle.getDryMassKg() + mission.getPayloadMassKg(),
                mission.getLoadedFuelKg(),
                vehicle.getFuelCapacityKg(),
                vehicle.getMaxThrustKn() * 1000.0,
                vehicle.getSpecificImpulseSec(),
                vehicle.getMaxQLimitKpa(),
                closGain
        );

        activeSessions.put(missionId, session);
        persistTelemetryPoint(mission, session, "IGNITION_SEQUENCE");

        return toDto(session);
    }

    @Transactional
    public ArgusStateDto stepSimulation(Long missionId, FcsCommandDto command) {
        TestMission mission = loadMissionWithVehicle(missionId);

        if (mission.getStatus() == MissionStatus.RECOVERED
                || mission.getStatus() == MissionStatus.LOST
                || mission.getStatus() == MissionStatus.LUNAR_TRANSIT) {
            activeSessions.remove(missionId); 
            return buildFinalStateFromDatabase(mission);
        }

        FlightSession session = activeSessions.get(missionId);
        if (session == null) {
            startFlight(missionId);
            session = activeSessions.get(missionId);
        }

        if (session.finished) {
            return toDto(session);
        }

        String cmdLabel = applyOperatorCommand(session, command);

        // ADAPTIVE TIME STEP: FASTER AT HIGH ALTITUDE, FINER PRECISION NEAR TOWER
        double dt = (session.targetAltitudeReached && session.altitude < 1200.0) ? 0.25 : 0.45;
        advancePhysicsStep(session, dt);

        if (Boolean.TRUE.equals(command != null ? command.getAbortMission() : null)) {
            session.finish(MissionStatus.LOST, "LOST", "MANUAL FLIGHT TERMINATION SYSTEM (FTS) TRIGGERED");
        } else if (Boolean.TRUE.equals(command != null ? command.getActivateCatchArms() : null)) {
            evaluateCatchAttempt(session);
        }

        // PERSIST SNAPSHOT PERIODICALLY, ON OPERATOR INPUT, OR UPON MISSION COMPLETION
        boolean hasOperatorInput = cmdLabel != null && !cmdLabel.isBlank() && !"HOLD".equals(cmdLabel);
        if (session.finished || hasOperatorInput || (session.flightTimeSec - session.lastLoggedTimeSec) >= 0.9) {
            persistTelemetryPoint(mission, session, hasOperatorInput ? cmdLabel : session.phase);
            session.lastLoggedTimeSec = session.flightTimeSec;
        }

        if (session.finished) {
            mission.setStatus(session.status);
            mission.setMaxAltitudeMeters(round2(session.maxAltitude));
            mission.setMaxVelocityMps(round2(session.maxVelocity));
            missionRepository.save(mission);
            activeSessions.remove(missionId);
        }

        return toDto(session);
    }

    @Transactional(readOnly = true)
    public ArgusStateDto getCurrentState(Long missionId) {
        FlightSession session = activeSessions.get(missionId);
        if (session != null) {
            return toDto(session);
        }
        TestMission mission = loadMissionWithVehicle(missionId);
        return buildFinalStateFromDatabase(mission);
    }

    @Transactional(readOnly = true)
    public List<ArgusTelemetryLog> getTelemetryHistory(Long missionId) {
        return telemetryLogRepository.findByMissionIdOrderByFlightTimeSecAsc(missionId);
    }

    // PURE PHYSICS TICK EXPOSED FOR UNIT TESTING
    public void advancePhysicsStep(FlightSession s, double dt) {
        s.flightTimeSec += dt;

        // CHECK OVERFILLED PROPELLANT TANK RUPTURE
        if (s.initialFuelKg > s.fuelCapacityKg && s.flightTimeSec >= 1.4) {
            s.finish(MissionStatus.LOST, "LOST",
                    "CATASTROPHIC PROPELLANT TANK OVERPRESSURE RUPTURE!");
            return;
        }

        double effectiveThrottle = s.fuelRemainingKg > 0.0 ? s.throttlePercent / 100.0 : 0.0;
        if (s.fuelRemainingKg <= 0.0) {
            s.throttlePercent = 0.0;
        }

        double totalMass = s.baseMassKg + s.fuelRemainingKg;
        double thrustN = s.maxThrustN * effectiveThrottle;
        double exhaustVelocity = s.specificImpulseSec * GRAVITY;
        double massFlowRate = exhaustVelocity > 0 ? thrustN / exhaustVelocity : 0.0;

        // CONSUME PROPELLANT
        double fuelBurned = Math.min(s.fuelRemainingKg, massFlowRate * dt);
        s.fuelRemainingKg = Math.max(0.0, s.fuelRemainingKg - fuelBurned);

        // EXPONENTIAL ATMOSPHERIC DENSITY & DYNAMIC PRESSURE (MAX-Q)
        double rho = 1.225 * Math.exp(-Math.max(0.0, s.altitude) / 8500.0);
        double speedSq = s.velocityY * s.velocityY + s.velocityX * s.velocityX;
        double totalSpeed = Math.sqrt(speedSq);
        s.dynamicPressureKpa = (0.5 * rho * speedSq) / 1000.0;

        // AERODYNAMIC DRAG OPPOSING MOTION
        double dragCoeffArea = 4.2;
        double dragForce = 0.5 * rho * speedSq * dragCoeffArea;
        double dragY = totalSpeed > 0.01 ? -dragForce * (s.velocityY / totalSpeed) : 0.0;
        double dragX = totalSpeed > 0.01 ? -dragForce * (s.velocityX / totalSpeed) : 0.0;

        // VERTICAL DYNAMICS
        double gimbalRad = Math.toRadians(s.gimbalAngleDeg);
        double thrustY = thrustN * Math.cos(gimbalRad);
        double accelY = (thrustY + dragY) / totalMass - GRAVITY;

        // CROSSWIND ATTENUATES WITH ATMOSPHERIC DENSITY (ZERO WIND IN VACUUM)
        double atmFactor = Math.min(1.0, rho / 1.225);
        s.windAccelX = (s.altitude > 30.0)
            ? (2.2 * Math.sin(s.flightTimeSec * 0.45) + 0.9 * Math.cos(s.flightTimeSec * 0.19)) * atmFactor : 0.0;

        double lateralControlAccel;
        if (effectiveThrottle > 0.02) {
            double thrustX = thrustN * Math.sin(gimbalRad);
            lateralControlAccel = (thrustX / totalMass) * s.closGain;
        } else {
            // PASSIVE AERODYNAMIC GRID FINS PROVIDE MINOR STEERING DURING ENGINE-OFF DESCENT
            lateralControlAccel = (s.gimbalCommand * 4.5) * s.closGain;
        }

        // UNSTABLE HIGH CLOS GAIN INDUCES CONTROL OSCILLATION
        double oscillation = (s.closGain > 3.0) ? Math.sin(s.flightTimeSec * 12.0) * 14.0 : 0.0;
        double accelX = lateralControlAccel + s.windAccelX + oscillation + (dragX / totalMass);

        // PAD CLAMPING & TWR < 1.0 FAILURE DETECTION
        if (s.altitude <= 0.0 && accelY <= 0.0 && !s.hasLiftedOff) {
            s.altitude = 0.0;
            s.velocityY = 0.0;
            s.gLoad = 1.0;
            if (effectiveThrottle >= 0.4) {
                s.padStallSeconds += dt;
            }
            if (s.padStallSeconds >= 4.0) {
                s.finish(MissionStatus.LOST, "LOST",
                        "LAUNCH PAD IGNITION FAILURE — INSUFFICIENT TWR TO CLEAR PAD!");
                return;
            }
            s.eventMessage = "WARNING: INSUFFICIENT THRUST — VEHICLE STALLED ON PAD";
            return;
        }

        s.hasLiftedOff = true;
        s.velocityY += accelY * dt;
        s.altitude += s.velocityY * dt;

        s.velocityX += accelX * dt;
        s.closDeviation += s.velocityX * dt;

        s.gLoad = Math.abs((accelY + GRAVITY) / GRAVITY);
        double updatedSpeed = Math.hypot(s.velocityX, s.velocityY);
        s.maxAltitude = Math.max(s.maxAltitude, s.altitude);
        s.maxVelocity = Math.max(s.maxVelocity, updatedSpeed);

        if (s.altitude >= TARGET_TEST_ALTITUDE_M && !s.targetAltitudeReached) {
            s.targetAltitudeReached = true;
            s.eventMessage = "TARGET ALTITUDE (2000m) REACHED — CUT THROTTLE & BEGIN RECOVERY DESCENT";
        }

        // FAILURE CHECK 1: STRUCTURAL MAX-Q BREACH
        if (s.dynamicPressureKpa > s.maxQLimitKpa * 1.15) {
            s.finish(MissionStatus.LOST, "LOST",
                    String.format("STRUCTURAL DISINTEGRATION AT MAX-Q (%.1f kPa > %.1f kPa LIMIT)!",
                            s.dynamicPressureKpa, s.maxQLimitKpa));
            return;
        }

        // FAILURE CHECK 2: EXCESSIVE G-LOAD ON VACUUM TUBE AVIONICS
        if (s.gLoad > 13.5) {
            s.finish(MissionStatus.LOST, "LOST",
                    String.format("AVIONICS STRUCTURAL FAILURE AT %.1f G!", s.gLoad));
            return;
        }

        // FAILURE CHECK 3: RANGE SAFETY CORRIDOR BREACH (ACTIVE ONLY BELOW 12km)
        if (s.altitude < 12_000.0 && Math.abs(s.closDeviation) > RANGE_SAFETY_LIMIT_M) {
            s.finish(MissionStatus.LOST, "LOST",
                    "RANGE SAFETY TERMINATION — VEHICLE EXCEEDED CLOS CORRIDOR!");
            return;
        }

        // FAILURE CHECK 4: GROUND IMPACT
        if (s.altitude <= 0.0 && s.hasLiftedOff) {
            s.altitude = 0.0;
            double impactSpeed = Math.abs(s.velocityY);
            s.finish(MissionStatus.LOST, "LOST",
                    String.format("VEHICLE IMPACT WITH TERRAIN AT %.1f m/s — BOOSTER DESTROYED", impactSpeed));
            return;
        }

        // SECRET ENDING: TRANSLUNAR INJECTION ABOVE KARMAN LINE (100 km)
        if (s.altitude >= LUNAR_DEPARTURE_ALT_M && s.velocityY > 0.0) {
            s.finish(MissionStatus.LUNAR_TRANSIT, "LUNAR_TRANSIT",
                    "EARTH DEPARTURE // TRANSLUNAR INJECTION CONFIRMED — OPERATOR IGNORED RECOVERY ORDER, VEHICLE ON LUNAR TRAJECTORY");
            return;
        }

        // UPDATE FLIGHT PHASE & CATCH WINDOW FLAG
        s.catchWindowActive = isWithinCatchEnvelope(s);
        if (s.catchWindowActive) {
            s.phase = "RECOVERY_WINDOW";
            s.eventMessage = ">> CATCH WINDOW ACTIVE — TRIGGER TOWER ARMS [SPACE] NOW! <<";
        } else if (s.velocityY < 0.0) {
            s.phase = "DESCENT";
            if (s.targetAltitudeReached && s.altitude < 700.0) {
                s.eventMessage = "FINAL APPROACH — ALIGN CLOS TO 0m AND BRAKE BELOW 40 m/s";
            }
        } else {
            s.phase = "ASCENT";
            if (s.altitude >= 50_000.0) {
                s.eventMessage = "MESOSPHERE / VACUUM TRANSITION — APPROACHING KARMAN LINE (100 km) LUNAR ESCAPE";
            } else if (s.altitude >= 12_000.0) {
                s.eventMessage = "STRATOSPHERE ENTRY — WARNING: RECOVERY ORDER IGNORED, EXOATMOSPHERIC TRAJECTORY";
            } else if (!s.targetAltitudeReached) {
                s.eventMessage = "ASCENT NOMINAL — CLIMB ABOVE 2000m AND MAINTAIN CLOS ALIGNMENT";
            }
        }
    }

    public boolean isWithinCatchEnvelope(FlightSession s) {
        return s.targetAltitudeReached
                && s.altitude >= CATCH_MIN_ALT_M
                && s.altitude <= CATCH_MAX_ALT_M
                && s.velocityY <= 5.0
                && s.velocityY >= -CATCH_MAX_DESCENT_SPEED_MPS
                && Math.abs(s.closDeviation) <= CATCH_MAX_CLOS_DEVIATION_M;
    }

    private void evaluateCatchAttempt(FlightSession s) {
        if (isWithinCatchEnvelope(s)) {
            s.finish(MissionStatus.RECOVERED, "RECOVERED",
                    String.format("TOWER CATCH CONFIRMED! ALT: %.1fm | VEL: %.1fm/s | CLOS ERR: %.1fm",
                            s.altitude, Math.abs(s.velocityY), Math.abs(s.closDeviation)));
        } else {
            s.eventMessage = "CATCH ARMS FIRED OUTSIDE RECOVERY ENVELOPE — RE-ALIGN!";
        }
    }

    private String applyOperatorCommand(FlightSession session, FcsCommandDto cmd) {
        if (cmd == null) {
            session.gimbalCommand = 0.0;
            session.gimbalAngleDeg = 0.0;
            return "HOLD";
        }

        if (cmd.getThrottlePercent() != null) {
            session.throttlePercent = Math.max(0.0, Math.min(100.0, cmd.getThrottlePercent()));
        }

        double gimbal = cmd.getGimbalCommand() != null
                ? Math.max(-1.0, Math.min(1.0, cmd.getGimbalCommand()))
                : 0.0;
        session.gimbalCommand = gimbal;
        session.gimbalAngleDeg = gimbal * 12.0;

        return cmd.getCommandLabel();
    }

    private void persistTelemetryPoint(TestMission mission, FlightSession s, String commandLabel) {
        ArgusTelemetryLog log = ArgusTelemetryLog.builder()
                .mission(mission)
                .flightTimeSec(round2(s.flightTimeSec))
                .altitudeMeters(round2(s.altitude))
                .velocityMps(round2(Math.hypot(s.velocityX, s.velocityY)))
                .fuelRemainingKg(round2(s.fuelRemainingKg))
                .closDeviationMeters(round2(s.closDeviation))
                .throttlePercent(round2(s.throttlePercent))
                .operatorCommand(commandLabel != null && commandLabel.length() > 60
                        ? commandLabel.substring(0, 60) : commandLabel)
                .build();
        telemetryLogRepository.save(log);
    }

    private TestMission loadMissionWithVehicle(Long missionId) {
        TestMission mission = missionRepository.findById(missionId)
                .orElseThrow(() -> new IllegalArgumentException("Mission not found: ID " + missionId));
        if (mission.getVehicle() != null && mission.getVehicle().getAvionicsUnit() != null) {
            mission.getVehicle().getAvionicsUnit().getClosGain();
        }
        return mission;
    }

    private ArgusStateDto buildFinalStateFromDatabase(TestMission mission) {
        List<ArgusTelemetryLog> logs = telemetryLogRepository.findByMissionIdOrderByFlightTimeSecAsc(mission.getId());
        ArgusTelemetryLog last = logs.isEmpty() ? null : logs.get(logs.size() - 1);

        double fuelRemaining = last != null ? last.getFuelRemainingKg() : mission.getLoadedFuelKg();
        double fuelPct = mission.getLoadedFuelKg() > 0 ? (fuelRemaining / mission.getLoadedFuelKg()) * 100.0 : 0.0;

        return ArgusStateDto.builder()
                .missionId(mission.getId())
                .missionCode(mission.getMissionCode())
                .vehicleDesignation(mission.getVehicle().getDesignation())
                .status(mission.getStatus())
                .phase(mission.getStatus().name())
                .flightTimeSec(last != null ? last.getFlightTimeSec() : 0.0)
                .altitudeMeters(last != null ? last.getAltitudeMeters() : 0.0)
                .totalVelocityMps(last != null ? last.getVelocityMps() : 0.0)
                .fuelRemainingKg(fuelRemaining)
                .fuelPercent(round2(fuelPct))
                .closDeviationMeters(last != null ? last.getClosDeviationMeters() : 0.0)
                .throttlePercent(last != null ? last.getThrottlePercent() : 0.0)
                .maxQLimitKpa(mission.getVehicle().getMaxQLimitKpa())
                .maxAltitudeMeters(mission.getMaxAltitudeMeters() != null ? mission.getMaxAltitudeMeters() : 0.0)
                .maxVelocityMps(mission.getMaxVelocityMps() != null ? mission.getMaxVelocityMps() : 0.0)
                .eventMessage("MISSION STATUS: " + mission.getStatus().name())
                .build();
    }

    private ArgusStateDto toDto(FlightSession s) {
        double fuelPct = s.initialFuelKg > 0 ? (s.fuelRemainingKg / s.initialFuelKg) * 100.0 : 0.0;
        return ArgusStateDto.builder()
                .missionId(s.missionId)
                .missionCode(s.missionCode)
                .vehicleDesignation(s.vehicleDesignation)
                .status(s.status)
                .phase(s.phase)
                .flightTimeSec(round2(s.flightTimeSec))
                .altitudeMeters(round2(s.altitude))
                .verticalVelocityMps(round2(s.velocityY))
                .horizontalVelocityMps(round2(s.velocityX))
                .totalVelocityMps(round2(Math.hypot(s.velocityX, s.velocityY)))
                .fuelRemainingKg(round2(s.fuelRemainingKg))
                .fuelPercent(round2(fuelPct))
                .closDeviationMeters(round2(s.closDeviation))
                .windAccelerationMps2(round2(s.windAccelX))
                .throttlePercent(round2(s.throttlePercent))
                .gimbalAngleDeg(round2(s.gimbalAngleDeg))
                .dynamicPressureKpa(round2(s.dynamicPressureKpa))
                .maxQLimitKpa(round2(s.maxQLimitKpa))
                .gLoad(round2(s.gLoad))
                .targetAltitudeReached(s.targetAltitudeReached)
                .catchWindowActive(s.catchWindowActive)
                .maxAltitudeMeters(round2(s.maxAltitude))
                .maxVelocityMps(round2(s.maxVelocity))
                .eventMessage(s.eventMessage)
                .build();
    }

    private double round2(double val) {
        return Math.round(val * 100.0) / 100.0;
    }

    // MUTABLE IN-MEMORY PHYSICS STATE FOR AN ACTIVE FLIGHT
    public static class FlightSession {
        public final Long missionId;
        public final String missionCode;
        public final String vehicleDesignation;
        public final double baseMassKg;
        public final double initialFuelKg;
        public final double fuelCapacityKg;
        public final double maxThrustN;
        public final double specificImpulseSec;
        public final double maxQLimitKpa;
        public final double closGain;

        public MissionStatus status = MissionStatus.IN_FLIGHT;
        public String phase = "ASCENT";
        public double flightTimeSec = 0.0;
        public double lastLoggedTimeSec = 0.0;
        public double altitude = 0.0;
        public double velocityY = 0.0;
        public double velocityX = 0.0;
        public double closDeviation = 0.0;
        public double windAccelX = 0.0;
        public double fuelRemainingKg;
        public double throttlePercent = 100.0;
        public double gimbalCommand = 0.0;
        public double gimbalAngleDeg = 0.0;
        public double dynamicPressureKpa = 0.0;
        public double gLoad = 1.0;

        public double maxAltitude = 0.0;
        public double maxVelocity = 0.0;
        public double padStallSeconds = 0.0;
        public boolean hasLiftedOff = false;
        public boolean targetAltitudeReached = false;
        public boolean catchWindowActive = false;
        public boolean finished = false;
        public String eventMessage = "MAIN ENGINE IGNITION CONFIRMED — LIFTOFF!";

        public FlightSession(Long missionId, String missionCode, String vehicleDesignation,
                             double baseMassKg, double initialFuelKg, double fuelCapacityKg,
                             double maxThrustN, double specificImpulseSec, double maxQLimitKpa,
                             double closGain) {
            this.missionId = missionId;
            this.missionCode = missionCode;
            this.vehicleDesignation = vehicleDesignation;
            this.baseMassKg = baseMassKg;
            this.initialFuelKg = initialFuelKg;
            this.fuelCapacityKg = fuelCapacityKg;
            this.fuelRemainingKg = initialFuelKg;
            this.maxThrustN = maxThrustN;
            this.specificImpulseSec = specificImpulseSec;
            this.maxQLimitKpa = maxQLimitKpa;
            this.closGain = closGain;
        }

        public void finish(MissionStatus finalStatus, String finalPhase, String reason) {
            this.status = finalStatus;
            this.phase = finalPhase;
            this.eventMessage = reason;
            this.finished = true;
            this.catchWindowActive = false;
            this.throttlePercent = 0.0;
        }
    }
}