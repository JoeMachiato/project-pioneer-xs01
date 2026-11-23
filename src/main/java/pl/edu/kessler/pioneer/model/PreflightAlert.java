package pl.edu.kessler.pioneer.model;

import jakarta.persistence.*;
import lombok.*;
import pl.edu.kessler.pioneer.model.enums.AlertSeverity;

@Entity
@Table(name = "preflight_alerts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PreflightAlert {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 80)
    private String equationName; // E.G. TSIOLKOVSKY DELTA-V, TWR, MAX-Q

    @Column(nullable = false)
    private Double calculatedValue;

    @Column(nullable = false)
    private Double thresholdValue;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private AlertSeverity severity;

    @Column(nullable = false, length = 300)
    private String message;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "mission_id", nullable = false)
    private TestMission mission;
}