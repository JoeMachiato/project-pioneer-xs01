package pl.edu.kessler.pioneer.model;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "argus_telemetry_logs")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ArgusTelemetryLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Double flightTimeSec;

    @Column(nullable = false)
    private Double altitudeMeters;

    @Column(nullable = false)
    private Double velocityMps;

    @Column(nullable = false)
    private Double fuelRemainingKg;

    @Column(nullable = false)
    private Double closDeviationMeters; // DEVIATION FROM THE LINE OF SIGHT (CLOS)

    @Column(nullable = false)
    private Double throttlePercent;

    @Column(length = 60)
    private String operatorCommand; // E.G. GIMBAL_LEFT, THROTTLE_UP, CATCH_ARMS

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "mission_id", nullable = false)
    private TestMission mission;
}