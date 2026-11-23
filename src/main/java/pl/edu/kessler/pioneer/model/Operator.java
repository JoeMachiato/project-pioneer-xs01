package pl.edu.kessler.pioneer.model;

import jakarta.persistence.*;
import lombok.*;
import pl.edu.kessler.pioneer.model.enums.ClearanceLevel;

import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "operators")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Operator {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 50)
    private String username;

    @Column(nullable = false)
    private String password;

    @Column(nullable = false, length = 100)
    private String fullName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ClearanceLevel clearanceLevel;

    @OneToMany(mappedBy = "operator", cascade = CascadeType.ALL)
    @Builder.Default
    private List<TestMission> missions = new ArrayList<>();
}