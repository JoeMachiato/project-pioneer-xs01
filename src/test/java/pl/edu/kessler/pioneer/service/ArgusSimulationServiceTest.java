package pl.edu.kessler.pioneer.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.edu.kessler.pioneer.model.enums.MissionStatus;
import pl.edu.kessler.pioneer.repository.ArgusTelemetryLogRepository;
import pl.edu.kessler.pioneer.repository.TestMissionRepository;
import pl.edu.kessler.pioneer.service.ArgusSimulationService.FlightSession;

import static org.junit.jupiter.api.Assertions.*;

@ExtendWith(MockitoExtension.class)
class ArgusSimulationServiceTest {

    @Mock
    private TestMissionRepository missionRepository;
    @Mock
    private ArgusTelemetryLogRepository telemetryLogRepository;

    @InjectMocks
    private ArgusSimulationService simulationService;

    private FlightSession createVanguardSession() {
        return new FlightSession(
                1L, "KSL-XS01-TM-001", "KSL-X1 \"VANGUARD\"",
                4700.0, 18000.0, 18500.0,
                340000.0, 285.0, 48.0, 1.25
        );
    }

    @Test
    void advancePhysicsStep_nominalVehicle_liftsOffAndConsumesPropellant() {
        FlightSession session = createVanguardSession();
        double initialFuel = session.fuelRemainingKg;

        simulationService.advancePhysicsStep(session, 0.45);

        assertTrue(session.hasLiftedOff);
        assertTrue(session.altitude > 0.0);
        assertTrue(session.velocityY > 0.0);
        assertTrue(session.fuelRemainingKg < initialFuel);
        assertEquals(MissionStatus.IN_FLIGHT, session.status);
    }

    @Test
    void advancePhysicsStep_insufficientTwr_stallsAndFailsOnLaunchPad() {
        // ICARUS PROTOTYPE WITH TWR < 1.0
        FlightSession icarus = new FlightSession(
                2L, "KSL-XS01-TM-002", "KSL-X2 \"ICARUS\"",
                10000.0, 14000.0, 14000.0,
                210000.0, 215.0, 18.0, 0.65
        );

        for (int i = 0; i < 12 && !icarus.finished; i++) {
            simulationService.advancePhysicsStep(icarus, 0.45);
        }

        assertTrue(icarus.finished);
        assertEquals(MissionStatus.LOST, icarus.status);
        assertEquals(0.0, icarus.altitude);
    }

    @Test
    void advancePhysicsStep_overfilledPropellantTank_triggersRupture() {
        FlightSession overfilled = new FlightSession(
                3L, "KSL-XS01-TM-003", "KSL-X1 OVERLOAD",
                4700.0, 22000.0, 18500.0,
                340000.0, 285.0, 48.0, 1.25
        );

        for (int i = 0; i < 5 && !overfilled.finished; i++) {
            simulationService.advancePhysicsStep(overfilled, 0.45);
        }

        assertTrue(overfilled.finished);
        assertEquals(MissionStatus.LOST, overfilled.status);
        assertTrue(overfilled.eventMessage.contains("RUPTURE"));
    }

    @Test
    void advancePhysicsStep_rangeSafetyCorridorBreach_terminatesVehicle() {
        FlightSession session = createVanguardSession();
        session.hasLiftedOff = true;
        session.altitude = 500.0;
        session.closDeviation = ArgusSimulationService.RANGE_SAFETY_LIMIT_M + 10.0;

        simulationService.advancePhysicsStep(session, 0.45);

        assertTrue(session.finished);
        assertEquals(MissionStatus.LOST, session.status);
        assertTrue(session.eventMessage.contains("RANGE SAFETY"));
    }

    @Test
    void isWithinCatchEnvelope_validRecoveryParameters_returnsTrue() {
        FlightSession session = createVanguardSession();
        session.targetAltitudeReached = true;
        session.altitude = 85.0;
        session.velocityY = -18.0;
        session.closDeviation = 12.0;

        assertTrue(simulationService.isWithinCatchEnvelope(session));
    }

    @Test
    void isWithinCatchEnvelope_beforeTargetAltitudeOrTooFast_returnsFalse() {
        FlightSession session = createVanguardSession();
        session.targetAltitudeReached = false;
        session.altitude = 85.0;
        session.velocityY = -18.0;
        session.closDeviation = 5.0;
        assertFalse(simulationService.isWithinCatchEnvelope(session));

        // EXCESSIVE DESCENT SPEED BEYOND 40 M/S CATCH LIMIT
        session.targetAltitudeReached = true;
        session.velocityY = -55.0;
        assertFalse(simulationService.isWithinCatchEnvelope(session));
    }
}