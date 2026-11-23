package pl.edu.kessler.pioneer.model;

import jakarta.persistence.*;
import lombok.*;

import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "vehicles")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Vehicle {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 40)
    private String designation; // E.G. KSL-X1 "VANGUARD"

    @Column(nullable = false)
    private Double dryMassKg; // DRY MASS [KG]

    @Column(nullable = false)
    private Double fuelCapacityKg; // MAXIMUM FUEL CAPACITY [KG]

    @Column(nullable = false)
    private Double maxThrustKn; // ENGINE THRUST [KN]

    @Column(nullable = false)
    private Double specificImpulseSec; // SPECIFIC IMPULSE (ISP) [S]

    @Column(nullable = false)
    private Double maxQLimitKpa; // MAXIMUM AERODYNAMIC LOAD TOLERANCE [KPA]

    @OneToOne(cascade = CascadeType.ALL, orphanRemoval = true)
    @JoinColumn(name = "avionics_unit_id", referencedColumnName = "id", unique = true)
    private AvionicsUnit avionicsUnit;

    @OneToMany(mappedBy = "vehicle", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<TestMission> missions = new ArrayList<>();
}