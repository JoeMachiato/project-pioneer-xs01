package pl.edu.kessler.pioneer.model;

import jakarta.persistence.*;
import lombok.*;
import pl.edu.kessler.pioneer.model.enums.MissionStatus;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "test_missions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TestMission {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 40)
    private String missionCode; // E.G. KSL-XS01-TM-001

    @Column(nullable = false)
    private Double payloadMassKg;

    @Column(nullable = false)
    private Double loadedFuelKg;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private MissionStatus status;

    @Column(nullable = false)
    private Boolean theoryOverridden;

    private Double calculatedDeltaV;

    private Double calculatedTwr;

    private Double maxAltitudeMeters;

    private Double maxVelocityMps;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vehicle_id", nullable = false)
    private Vehicle vehicle;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "operator_id", nullable = false)
    private Operator operator;

    @OneToMany(mappedBy = "mission", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<PreflightAlert> preflightAlerts = new ArrayList<>();

    @OneToMany(mappedBy = "mission", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<ArgusTelemetryLog> telemetryLogs = new ArrayList<>();

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = LocalDateTime.now();
        }
        if (this.theoryOverridden == null) {
            this.theoryOverridden = false;
        }
    }
}