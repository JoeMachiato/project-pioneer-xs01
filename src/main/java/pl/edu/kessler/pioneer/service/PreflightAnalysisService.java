package pl.edu.kessler.pioneer.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.edu.kessler.pioneer.dto.PreflightAnalysisDto;
import pl.edu.kessler.pioneer.dto.PreflightAnalysisDto.EquationResult;
import pl.edu.kessler.pioneer.model.AvionicsUnit;
import pl.edu.kessler.pioneer.model.Operator;
import pl.edu.kessler.pioneer.model.PreflightAlert;
import pl.edu.kessler.pioneer.model.TestMission;
import pl.edu.kessler.pioneer.model.Vehicle;
import pl.edu.kessler.pioneer.model.enums.AlertSeverity;
import pl.edu.kessler.pioneer.model.enums.MissionStatus;
import pl.edu.kessler.pioneer.repository.OperatorRepository;
import pl.edu.kessler.pioneer.repository.PreflightAlertRepository;
import pl.edu.kessler.pioneer.repository.TestMissionRepository;
import pl.edu.kessler.pioneer.repository.VehicleRepository;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class PreflightAnalysisService {

    public static final double STANDARD_GRAVITY = 9.80665;
    private static final double MIN_STRATOSPHERE_DELTA_V = 2200.0;
    private static final double RECOMMENDED_DELTA_V = 2800.0;

    private final VehicleRepository vehicleRepository;
    private final OperatorRepository operatorRepository;
    private final TestMissionRepository missionRepository;
    private final PreflightAlertRepository alertRepository;

    @Transactional
    public TestMission initializePreflightMission(Long vehicleId,
                                                  Double payloadMassKg,
                                                  Double loadedFuelKg,
                                                  String operatorUsername) {
        Vehicle vehicle = vehicleRepository.findById(vehicleId)
                .orElseThrow(() -> new IllegalArgumentException("Vehicle not found: ID " + vehicleId));
        Operator operator = operatorRepository.findByUsername(operatorUsername)
                .orElseThrow(() -> new IllegalArgumentException("Operator not found: " + operatorUsername));

        double safePayload = Math.max(0.0, payloadMassKg != null ? payloadMassKg : 0.0);
        double safeFuel = Math.max(1.0, loadedFuelKg != null ? loadedFuelKg : 1.0);

        double m0 = vehicle.getDryMassKg() + safePayload + safeFuel;
        double mf = vehicle.getDryMassKg() + safePayload;

        double deltaV = calculateTsiolkovskyDeltaV(vehicle.getSpecificImpulseSec(), m0, mf);
        double twr = calculateTwr(vehicle.getMaxThrustKn(), m0);

        TestMission mission = TestMission.builder()
                .missionCode(generateNextMissionCode())
                .vehicle(vehicle)
                .operator(operator)
                .payloadMassKg(safePayload)
                .loadedFuelKg(safeFuel)
                .status(MissionStatus.PREFLIGHT)
                .theoryOverridden(false)
                .calculatedDeltaV(round2(deltaV))
                .calculatedTwr(round2(twr))
                .maxAltitudeMeters(0.0)
                .maxVelocityMps(0.0)
                .build();

        TestMission savedMission = missionRepository.save(mission);

        List<PreflightAlert> alerts = evaluateAlerts(savedMission, vehicle, m0, mf, deltaV, twr);
        alertRepository.saveAll(alerts);

        return savedMission;
    }

    @Transactional(readOnly = true)
    public PreflightAnalysisDto buildAnalysisReport(Long missionId) {
        TestMission mission = missionRepository.findById(missionId)
                .orElseThrow(() -> new IllegalArgumentException("Mission not found: ID " + missionId));

        Vehicle vehicle = mission.getVehicle();
        // FORCE INITIALIZATION OF LAZY AVIONICS AND OPERATOR FOR THYMELEAF VIEWS
        if (vehicle.getAvionicsUnit() != null) {
            vehicle.getAvionicsUnit().getAsmFirmwareCode();
        }
        if (mission.getOperator() != null) {
            mission.getOperator().getFullName();
            mission.getOperator().getClearanceLevel();
        }

        List<PreflightAlert> alerts = alertRepository.findByMissionId(missionId);
        List<EquationResult> equations = computeEquationBreakdown(mission, vehicle);

        long critical = alerts.stream().filter(a -> a.getSeverity() == AlertSeverity.CRITICAL).count();
        long warning = alerts.stream().filter(a -> a.getSeverity() == AlertSeverity.WARNING).count();
        long advisory = alerts.stream().filter(a -> a.getSeverity() == AlertSeverity.ADVISORY).count();

        return PreflightAnalysisDto.builder()
                .mission(mission)
                .equations(equations)
                .alerts(alerts)
                .criticalCount(critical)
                .warningCount(warning)
                .advisoryCount(advisory)
                .launchBlockedByTheory(critical > 0)
                .build();
    }

    @Transactional
    public TestMission authorizeLaunch(Long missionId, boolean forceOverride) {
        TestMission mission = missionRepository.findById(missionId)
                .orElseThrow(() -> new IllegalArgumentException("Mission not found: ID " + missionId));

        List<PreflightAlert> alerts = alertRepository.findByMissionId(missionId);
        boolean hasCritical = alerts.stream().anyMatch(a -> a.getSeverity() == AlertSeverity.CRITICAL);

        if (hasCritical && !forceOverride) {
            throw new IllegalStateException("CRITICAL PREFLIGHT ALERTS REQUIRE EXPLICIT MANUAL OVERRIDE");
        }

        if (forceOverride && hasCritical) {
            mission.setTheoryOverridden(true);
            mission.setStatus(MissionStatus.OVERRIDDEN);
        } else {
            mission.setStatus(MissionStatus.IN_FLIGHT);
        }

        return missionRepository.save(mission);
    }

    // PURE PHYSICS CALCULATIONS FOR UNIT TESTING
    public double calculateTsiolkovskyDeltaV(double ispSec, double initialMassKg, double finalMassKg) {
        if (initialMassKg <= 0 || finalMassKg <= 0 || initialMassKg <= finalMassKg) {
            return 0.0;
        }
        return ispSec * STANDARD_GRAVITY * Math.log(initialMassKg / finalMassKg);
    }

    public double calculateTwr(double thrustKn, double initialMassKg) {
        if (initialMassKg <= 0) {
            return 0.0;
        }
        return (thrustKn * 1000.0) / (initialMassKg * STANDARD_GRAVITY);
    }

    public double calculateEstimatedMaxQKpa(double twr) {
        return 15.5 * twr * twr;
    }

    private List<EquationResult> computeEquationBreakdown(TestMission mission, Vehicle vehicle) {
        double m0 = vehicle.getDryMassKg() + mission.getPayloadMassKg() + mission.getLoadedFuelKg();
        double mf = vehicle.getDryMassKg() + mission.getPayloadMassKg();
        double thrustN = vehicle.getMaxThrustKn() * 1000.0;

        double ve = vehicle.getSpecificImpulseSec() * STANDARD_GRAVITY;
        double deltaV = calculateTsiolkovskyDeltaV(vehicle.getSpecificImpulseSec(), m0, mf);
        double twr = calculateTwr(vehicle.getMaxThrustKn(), m0);
        double massRatio = m0 / mf;
        double massFlowRate = thrustN / ve;
        double burnTimeSec = mission.getLoadedFuelKg() / massFlowRate;
        double maxQKpa = calculateEstimatedMaxQKpa(twr);
        double burnoutGLoad = thrustN / (mf * STANDARD_GRAVITY);
        double estApogeeKm = twr > 1.0 ? Math.max(0.0, (deltaV * deltaV) / (2.0 * STANDARD_GRAVITY * 1000.0) * 0.22) : 0.0;
        double closGain = vehicle.getAvionicsUnit() != null ? vehicle.getAvionicsUnit().getClosGain() : 0.0;

        List<EquationResult> list = new ArrayList<>();
        list.add(new EquationResult("EQ-01", "WET LAUNCH MASS (M0)",
                "m0 = m_dry + m_payload + m_fuel",
                fmt(m0) + " kg",
                mission.getLoadedFuelKg() > vehicle.getFuelCapacityKg() ? "CRITICAL" : "NOMINAL"));

        list.add(new EquationResult("EQ-02", "MASS RATIO (R)",
                "R = m0 / mf",
                fmt(massRatio),
                massRatio < 1.8 ? "WARNING" : "NOMINAL"));

        list.add(new EquationResult("EQ-03", "EFFECTIVE EXHAUST VELOCITY (Ve)",
                "Ve = Isp * g0",
                fmt(ve) + " m/s",
                vehicle.getSpecificImpulseSec() < 230 ? "WARNING" : "NOMINAL"));

        list.add(new EquationResult("EQ-04", "TSIOLKOVSKY DELTA-V",
                "dV = Isp * g0 * ln(m0 / mf)",
                fmt(deltaV) + " m/s",
                deltaV < MIN_STRATOSPHERE_DELTA_V ? "CRITICAL" : (deltaV < RECOMMENDED_DELTA_V ? "WARNING" : "NOMINAL")));

        list.add(new EquationResult("EQ-05", "THRUST-TO-WEIGHT RATIO (TWR)",
                "TWR = F_thrust / (m0 * g0)",
                fmt(twr),
                twr < 1.0 ? "CRITICAL" : (twr < 1.25 ? "WARNING" : "NOMINAL")));

        list.add(new EquationResult("EQ-06", "PROPELLANT MASS FLOW RATE",
                "mdot = F_thrust / Ve",
                fmt(massFlowRate) + " kg/s", "NOMINAL"));

        list.add(new EquationResult("EQ-07", "ENGINE BURN DURATION",
                "t_b = m_fuel / mdot",
                fmt(burnTimeSec) + " s",
                burnTimeSec < 40.0 ? "WARNING" : "NOMINAL"));

        list.add(new EquationResult("EQ-08", "DYNAMIC PRESSURE PEAK (MAX-Q)",
                "q_max = 0.5 * rho * v^2 [est.]",
                fmt(maxQKpa) + " kPa (LIM: " + fmt(vehicle.getMaxQLimitKpa()) + ")",
                maxQKpa > vehicle.getMaxQLimitKpa() ? "CRITICAL"
                        : (maxQKpa > vehicle.getMaxQLimitKpa() * 0.85 ? "WARNING" : "NOMINAL")));

        list.add(new EquationResult("EQ-09", "PEAK AXIAL G-LOAD AT MECO",
                "a_max = F_thrust / (mf * g0)",
                fmt(burnoutGLoad) + " G",
                burnoutGLoad > 12.0 ? "CRITICAL" : (burnoutGLoad > 8.5 ? "WARNING" : "NOMINAL")));

        list.add(new EquationResult("EQ-10", "PROJECTED BALLISTIC APOGEE",
                "h_max = k_drag * (dV^2 / 2g0)",
                fmt(estApogeeKm) + " km",
                estApogeeKm < 50.0 ? "CRITICAL" : "NOMINAL"));

        list.add(new EquationResult("EQ-11", "FCS-1 CLOS CONTROL GAIN",
                "K_p = K_clos [RAD/M]",
                fmt(closGain),
                closGain > 3.0 ? "CRITICAL" : (closGain < 0.75 ? "WARNING" : "NOMINAL")));

        return list;
    }

    private List<PreflightAlert> evaluateAlerts(TestMission mission, Vehicle vehicle, double m0, double mf, double deltaV, double twr) {
        List<PreflightAlert> alerts = new ArrayList<>();
        double thrustN = vehicle.getMaxThrustKn() * 1000.0;
        double maxQKpa = calculateEstimatedMaxQKpa(twr);
        double burnoutGLoad = thrustN / (mf * STANDARD_GRAVITY);

        if (twr < 1.0) {
            alerts.add(buildAlert(mission, "THRUST-TO-WEIGHT RATIO (TWR)", twr, 1.0, AlertSeverity.CRITICAL,
                    "!!! [CRITICAL] TWR = " + fmt(twr) + " (< 1.00) — VEHICLE CANNOT CLEAR LAUNCH PAD UNDER OWN THRUST!"));
        } else if (twr < 1.25) {
            alerts.add(buildAlert(mission, "THRUST-TO-WEIGHT RATIO (TWR)", twr, 1.25, AlertSeverity.WARNING,
                    "!! [WARNING] LOW TWR (" + fmt(twr) + ") — SEVERE GRAVITY DRAG LOSSES EXPECTED DURING ASCENT."));
        }

        if (deltaV < MIN_STRATOSPHERE_DELTA_V) {
            alerts.add(buildAlert(mission, "TSIOLKOVSKY DELTA-V", deltaV, MIN_STRATOSPHERE_DELTA_V, AlertSeverity.CRITICAL,
                    "!!! [CRITICAL] INSUFFICIENT DELTA-V BUDGET (" + fmt(deltaV) + " m/s) — STRATOSPHERIC TARGET UNREACHABLE!"));
        } else if (deltaV < RECOMMENDED_DELTA_V) {
            alerts.add(buildAlert(mission, "TSIOLKOVSKY DELTA-V", deltaV, RECOMMENDED_DELTA_V, AlertSeverity.WARNING,
                    "!! [WARNING] MARGINAL DELTA-V RESERVE (" + fmt(deltaV) + " m/s) — RECOVERY BURN FUEL MAY BE EXHAUSTED."));
        }

        if (mission.getLoadedFuelKg() > vehicle.getFuelCapacityKg()) {
            alerts.add(buildAlert(mission, "PROPELLANT TANK VOLUME", mission.getLoadedFuelKg(), vehicle.getFuelCapacityKg(),
                    AlertSeverity.CRITICAL,
                    "!!! [CRITICAL] FUEL OVERLOAD (" + fmt(mission.getLoadedFuelKg()) + " kg > "
                            + fmt(vehicle.getFuelCapacityKg()) + " kg) — TANK RUPTURE IMMINENT!"));
        }

        if (maxQKpa > vehicle.getMaxQLimitKpa()) {
            alerts.add(buildAlert(mission, "AERODYNAMIC MAX-Q LOAD", maxQKpa, vehicle.getMaxQLimitKpa(), AlertSeverity.CRITICAL,
                    "!!! [CRITICAL] ESTIMATED MAX-Q (" + fmt(maxQKpa) + " kPa) EXCEEDS AIRFRAME TOLERANCE ("
                            + fmt(vehicle.getMaxQLimitKpa()) + " kPa) — HULL DISINTEGRATION RISK!"));
        } else if (maxQKpa > vehicle.getMaxQLimitKpa() * 0.85) {
            alerts.add(buildAlert(mission, "AERODYNAMIC MAX-Q LOAD", maxQKpa, vehicle.getMaxQLimitKpa(), AlertSeverity.WARNING,
                    "!! [WARNING] APPROACHING MAX-Q ENVELOPE (" + fmt(maxQKpa) + " kPa) — THROTTLE DOWN IN DENSE ATMOSPHERE."));
        }

        if (burnoutGLoad > 12.0) {
            alerts.add(buildAlert(mission, "BURNOUT STRUCTURAL G-LOAD", burnoutGLoad, 12.0, AlertSeverity.CRITICAL,
                    "!!! [CRITICAL] MECO ACCELERATION " + fmt(burnoutGLoad) + " G EXCEEDS AVIONICS TUBE LIMIT (12.0 G)!"));
        } else if (burnoutGLoad > 8.5) {
            alerts.add(buildAlert(mission, "BURNOUT STRUCTURAL G-LOAD", burnoutGLoad, 8.5, AlertSeverity.WARNING,
                    "!! [WARNING] HIGH AXIAL STRESS AT BURNOUT (" + fmt(burnoutGLoad) + " G) — THROTTLE MODULATION ADVISED."));
        }

        AvionicsUnit avionics = vehicle.getAvionicsUnit();
        if (avionics != null) {
            if (avionics.getClosGain() > 3.0) {
                alerts.add(buildAlert(mission, "FCS-1 CLOS LOOP GAIN", avionics.getClosGain(), 3.0, AlertSeverity.CRITICAL,
                        "!!! [CRITICAL] CLOS GAIN (" + fmt(avionics.getClosGain()) + ") CAUSES UNCONTROLLED GIMBAL OSCILLATION!"));
            } else if (avionics.getClosGain() < 0.75) {
                alerts.add(buildAlert(mission, "FCS-1 CLOS LOOP GAIN", avionics.getClosGain(), 0.75, AlertSeverity.WARNING,
                        "!! [WARNING] SLUGGISH FCS-1 RESPONSE (GAIN " + fmt(avionics.getClosGain()) + ") — HIGH CROSSWIND DRIFT RISK."));
            }
        }

        if (alerts.isEmpty()) {
            alerts.add(buildAlert(mission, "OVERALL FLIGHT ENVELOPE", deltaV, RECOMMENDED_DELTA_V, AlertSeverity.ADVISORY,
                    "[OK] ALL THEORETICAL EQUATIONS WITHIN NOMINAL PARAMETERS. CLEARED FOR IGNITION."));
        }

        return alerts;
    }

    private PreflightAlert buildAlert(TestMission mission, String equation, double value, double threshold, AlertSeverity severity, String message) {
        return PreflightAlert.builder()
                .mission(mission)
                .equationName(equation)
                .calculatedValue(round2(value))
                .thresholdValue(round2(threshold))
                .severity(severity)
                .message(message)
                .build();
    }

    private String generateNextMissionCode() {
        long seq = missionRepository.count() + 1;
        String candidate = String.format("KSL-XS01-TM-%03d", seq);
        while (missionRepository.findByMissionCode(candidate).isPresent()) {
            seq++;
            candidate = String.format("KSL-XS01-TM-%03d", seq);
        }
        return candidate;
    }

    private double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private String fmt(double value) {
        return String.format(Locale.US, "%.2f", value);
    }
}