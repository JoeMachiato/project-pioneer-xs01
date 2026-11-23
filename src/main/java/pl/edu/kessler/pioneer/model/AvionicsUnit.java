package pl.edu.kessler.pioneer.model;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "avionics_units")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AvionicsUnit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 60)
    private String unitDesignation; // E.G. FCS-1 Mk.II

    @Column(nullable = false, length = 60)
    private String cpuArchitecture; // E.G. KSL-16 Core Memory

    @Column(nullable = false)
    private Double closGain; // CLOS CONTROL LOOP GAIN

    @Column(columnDefinition = "TEXT", nullable = false)
    private String asmFirmwareCode;

    @OneToOne(mappedBy = "avionicsUnit")
    private Vehicle vehicle;
}