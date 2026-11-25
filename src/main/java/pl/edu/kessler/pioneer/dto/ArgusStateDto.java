package pl.edu.kessler.pioneer.dto;

import lombok.*;
import pl.edu.kessler.pioneer.model.enums.MissionStatus;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ArgusStateDto {

    private Long missionId;
    private String missionCode;
    private String vehicleDesignation;
    private MissionStatus status;
    private String phase;             // STANDBY, ASCENT, DESCENT, RECOVERY_WINDOW, RECOVERED, LOST

    private double flightTimeSec;
    private double altitudeMeters;
    private double verticalVelocityMps;
    private double horizontalVelocityMps;
    private double totalVelocityMps;

    private double fuelRemainingKg;
    private double fuelPercent;
    private double closDeviationMeters;
    private double windAccelerationMps2;

    private double throttlePercent;
    private double gimbalAngleDeg;
    private double dynamicPressureKpa;
    private double maxQLimitKpa;
    private double gLoad;

    private boolean targetAltitudeReached;
    private boolean catchWindowActive;
    private double maxAltitudeMeters;
    private double maxVelocityMps;
    private String eventMessage;
}