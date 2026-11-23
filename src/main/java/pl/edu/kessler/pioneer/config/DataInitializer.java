package pl.edu.kessler.pioneer.config;

import lombok.RequiredArgsConstructor;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import pl.edu.kessler.pioneer.model.AvionicsUnit;
import pl.edu.kessler.pioneer.model.Operator;
import pl.edu.kessler.pioneer.model.Vehicle;
import pl.edu.kessler.pioneer.model.enums.ClearanceLevel;
import pl.edu.kessler.pioneer.repository.OperatorRepository;
import pl.edu.kessler.pioneer.repository.VehicleRepository;

@Component
@RequiredArgsConstructor
public class DataInitializer implements CommandLineRunner {

    private final OperatorRepository operatorRepository;
    private final VehicleRepository vehicleRepository;
    private final PasswordEncoder passwordEncoder;

    @Override
    public void run(String... args) {
        seedOperators();
        seedVehicles();
    }

    private void seedOperators() {
        if (operatorRepository.count() > 0) {
            return;
        }

        Operator admin = Operator.builder()
                .username("admin")
                .password(passwordEncoder.encode("admin123"))
                .fullName("Dr. Arthur Kessler")
                .clearanceLevel(ClearanceLevel.ADMIN)
                .build();

        Operator operator = Operator.builder()
                .username("operator")
                .password(passwordEncoder.encode("operator123"))
                .fullName("Lt. Thomas Vance")
                .clearanceLevel(ClearanceLevel.OPERATOR)
                .build();

        operatorRepository.save(admin);
        operatorRepository.save(operator);
    }

    private void seedVehicles() {
        if (vehicleRepository.count() > 0) {
            return;
        }

        // BALANCED EXPERIMENTAL LAUNCH VEHICLE
        AvionicsUnit vanguardAvionics = AvionicsUnit.builder()
                .unitDesignation("FCS-1 Mk.II")
                .cpuArchitecture("KSL-16 Core Memory")
                .closGain(1.25)
                .asmFirmwareCode("""
                        SECTION .TEXT
                        ORG 0x0100
                        _FLIGHT_LOOP:
                            IN  AX, [PORT_ALT_BARO]
                            CMP AX, 0x7530
                            JGE _APOGEE_PREP
                            CALL _FCS1_CLOS_ADJUST
                            JMP _FLIGHT_LOOP
                        """)
                .build();

        Vehicle vanguard = Vehicle.builder()
                .designation("KSL-X1 \"VANGUARD\"")
                .dryMassKg(4200.0)
                .fuelCapacityKg(18500.0)
                .maxThrustKn(340.0)
                .specificImpulseSec(285.0)
                .maxQLimitKpa(48.0)
                .avionicsUnit(vanguardAvionics)
                .build();

        // UNDERPOWERED PROTOTYPE DESIGNED TO TRIGGER PREFLIGHT CRITICAL ALERTS
        AvionicsUnit icarusAvionics = AvionicsUnit.builder()
                .unitDesignation("FCS-1 Mk.I-EXP")
                .cpuArchitecture("KSL-8 Vacuum Tube Logic")
                .closGain(0.65)
                .asmFirmwareCode("""
                        SECTION .TEXT
                        ORG 0x0080
                        _IGNITION_SEQ:
                            MOV BX, [TANK_PRESSURE]
                            SUB BX, 0x0004
                            JZ  _ABORT_SHUTDOWN
                            OUT [PORT_GIMBAL], BX
                        """)
                .build();

        Vehicle icarus = Vehicle.builder()
                .designation("KSL-X2 \"ICARUS\"")
                .dryMassKg(9500.0)
                .fuelCapacityKg(14000.0)
                .maxThrustKn(210.0)
                .specificImpulseSec(215.0)
                .maxQLimitKpa(18.0)
                .avionicsUnit(icarusAvionics)
                .build();

        vehicleRepository.save(vanguard);
        vehicleRepository.save(icarus);
    }
}