package pl.edu.kessler.pioneer.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import pl.edu.kessler.pioneer.model.PreflightAlert;
import pl.edu.kessler.pioneer.model.TestMission;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PreflightAnalysisDto {

    private TestMission mission;
    private List<EquationResult> equations;
    private List<PreflightAlert> alerts;
    private long criticalCount;
    private long warningCount;
    private long advisoryCount;
    private boolean launchBlockedByTheory;

    @Getter
    @AllArgsConstructor
    public static class EquationResult {
        private String code;
        private String name;
        private String formula;
        private String computedValue;
        private String status; // NOMINAL, WARNING, CRITICAL
    }
}