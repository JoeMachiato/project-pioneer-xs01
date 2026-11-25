package pl.edu.kessler.pioneer.dto;

import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class FcsCommandDto {

    private Double throttlePercent;   // 0.0 TO 100.0
    private Double gimbalCommand;     // -1.0 (LEFT), 0.0 (NEUTRAL), +1.0 (RIGHT)
    private Boolean activateCatchArms;
    private Boolean abortMission;
    private String commandLabel;      // E.G. GIMBAL_LEFT, THROTTLE_UP, CATCH_ARMS
}