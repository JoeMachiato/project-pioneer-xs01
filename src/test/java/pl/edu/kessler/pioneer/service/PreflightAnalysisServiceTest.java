package pl.edu.kessler.pioneer.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.edu.kessler.pioneer.model.*;
import pl.edu.kessler.pioneer.model.enums.AlertSeverity;
import pl.edu.kessler.pioneer.model.enums.ClearanceLevel;
import pl.edu.kessler.pioneer.model.enums.MissionStatus;
import pl.edu.kessler.pioneer.repository.OperatorRepository;
import pl.edu.kessler.pioneer.repository.PreflightAlertRepository;
import pl.edu.kessler.pioneer.repository.TestMissionRepository;
import pl.edu.kessler.pioneer.repository.VehicleRepository;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PreflightAnalysisServiceTest {

    @Mock
    private VehicleRepository vehicleRepository;
    @Mock
    private OperatorRepository operatorRepository;
    @Mock
    private TestMissionRepository missionRepository;
    @Mock
    private PreflightAlertRepository alertRepository;

    @InjectMocks
    private PreflightAnalysisService preflightService;

    @Test
    void calculateTsiolkovskyDeltaV_validMasses_returnsAccurateDeltaV() {
        // VANGUARD BASELINE: ISP 285s, M0 = 22700 KG, MF = 4700 KG
        double deltaV = preflightService.calculateTsiolkovskyDeltaV(285.0, 22700.0, 4700.0);
        assertEquals(4401.41, deltaV, 0.5);
    }

    @Test
    void calculateTsiolkovskyDeltaV_invalidMassRatio_returnsZero() {
        assertEquals(0.0, preflightService.calculateTsiolkovskyDeltaV(285.0, 4000.0, 5000.0));
        assertEquals(0.0, preflightService.calculateTsiolkovskyDeltaV(285.0, 0.0, 1000.0));
    }

    @Test
    void calculateTwr_validThrustAndMass_returnsExpectedRatio() {
        double twr = preflightService.calculateTwr(340.0, 22700.0);
        assertEquals(1.53, twr, 0.01);
    }

    @Test
    void calculateEstimatedMaxQKpa_scalesQuadraticallyWithTwr() {
        double q1 = preflightService.calculateEstimatedMaxQKpa(1.0);
        double q2 = preflightService.calculateEstimatedMaxQKpa(2.0);
        assertEquals(q1 * 4.0, q2, 0.001);
    }

    @Test
    void authorizeLaunch_criticalAlertsWithoutOverride_throwsIllegalStateException() {
        TestMission mission = TestMission.builder().id(10L).status(MissionStatus.PREFLIGHT).build();
        PreflightAlert critical = PreflightAlert.builder().severity(AlertSeverity.CRITICAL).build();

        when(missionRepository.findById(10L)).thenReturn(Optional.of(mission));
        when(alertRepository.findByMissionId(10L)).thenReturn(List.of(critical));

        assertThrows(IllegalStateException.class, () -> preflightService.authorizeLaunch(10L, false));
        verify(missionRepository, never()).save(any());
    }

    @Test
    void authorizeLaunch_criticalAlertsWithForceOverride_setsOverriddenStatus() {
        TestMission mission = TestMission.builder()
                .id(11L)
                .status(MissionStatus.PREFLIGHT)
                .theoryOverridden(false)
                .build();
        PreflightAlert critical = PreflightAlert.builder().severity(AlertSeverity.CRITICAL).build();

        when(missionRepository.findById(11L)).thenReturn(Optional.of(mission));
        when(alertRepository.findByMissionId(11L)).thenReturn(List.of(critical));
        when(missionRepository.save(any(TestMission.class))).thenAnswer(inv -> inv.getArgument(0));

        TestMission result = preflightService.authorizeLaunch(11L, true);

        assertTrue(result.getTheoryOverridden());
        assertEquals(MissionStatus.OVERRIDDEN, result.getStatus());
    }

    @Test
    @SuppressWarnings("unchecked")
    void initializePreflightMission_underpoweredPrototype_persistsCriticalAlerts() {
        Vehicle icarus = Vehicle.builder()
                .id(2L)
                .designation("KSL-X2 \"ICARUS\"")
                .dryMassKg(9500.0)
                .fuelCapacityKg(14000.0)
                .maxThrustKn(210.0)
                .specificImpulseSec(215.0)
                .maxQLimitKpa(18.0)
                .avionicsUnit(AvionicsUnit.builder().closGain(0.65).build())
                .build();

        Operator operator = Operator.builder()
                .id(1L)
                .username("operator")
                .clearanceLevel(ClearanceLevel.OPERATOR)
                .build();

        when(vehicleRepository.findById(2L)).thenReturn(Optional.of(icarus));
        when(operatorRepository.findByUsername("operator")).thenReturn(Optional.of(operator));
        when(missionRepository.count()).thenReturn(0L);
        when(missionRepository.findByMissionCode(anyString())).thenReturn(Optional.empty());
        when(missionRepository.save(any(TestMission.class))).thenAnswer(inv -> inv.getArgument(0));

        TestMission created = preflightService.initializePreflightMission(2L, 500.0, 14000.0, "operator");

        assertEquals("KSL-XS01-TM-001", created.getMissionCode());
        assertTrue(created.getCalculatedTwr() < 1.0);

        ArgumentCaptor<List<PreflightAlert>> alertCaptor = ArgumentCaptor.forClass(List.class);
        verify(alertRepository).saveAll(alertCaptor.capture());

        long criticalAlerts = alertCaptor.getValue().stream()
                .filter(a -> a.getSeverity() == AlertSeverity.CRITICAL)
                .count();
        assertTrue(criticalAlerts >= 2, "Expected critical alerts for TWR and Delta-V");
    }
}