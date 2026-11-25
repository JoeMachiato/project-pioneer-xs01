package pl.edu.kessler.pioneer.controller.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pl.edu.kessler.pioneer.dto.ArgusStateDto;
import pl.edu.kessler.pioneer.dto.FcsCommandDto;
import pl.edu.kessler.pioneer.service.ArgusSimulationService;

import java.util.List;

@RestController
@RequestMapping("/api/argus")
@RequiredArgsConstructor
@Tag(name = "ARGUS Telemetry & FCS-1 Control", description = "Real-time flight physics ticks and PostgreSQL telemetry logs")
public class ArgusTelemetryRestController {

    private final ArgusSimulationService simulationService;

    @PostMapping("/missions/{missionId}/start")
    @Operation(summary = "Initialize flight session and fire main engine ignition")
    public ResponseEntity<ArgusStateDto> startFlight(@PathVariable("missionId") Long missionId) {
        return ResponseEntity.ok(simulationService.startFlight(missionId));
    }

    @PostMapping("/missions/{missionId}/step")
    @Operation(summary = "Advance flight simulation by one physics step with FCS-1 operator command")
    public ResponseEntity<ArgusStateDto> stepSimulation(@PathVariable("missionId") Long missionId,
                                                        @RequestBody(required = false) FcsCommandDto command) {
        return ResponseEntity.ok(simulationService.stepSimulation(missionId, command));
    }

    @GetMapping("/missions/{missionId}/state")
    @Operation(summary = "Retrieve live or final flight state for a mission")
    public ResponseEntity<ArgusStateDto> getState(@PathVariable("missionId") Long missionId) {
        return ResponseEntity.ok(simulationService.getCurrentState(missionId));
    }

    @GetMapping("/missions/{missionId}/telemetry")
    @Operation(summary = "Fetch persisted ARGUS telemetry log points from PostgreSQL")
    public ResponseEntity<List<TelemetryPoint>> getTelemetryLogs(@PathVariable("missionId") Long missionId) {
        List<TelemetryPoint> points = simulationService.getTelemetryHistory(missionId).stream()
                .map(log -> new TelemetryPoint(
                        log.getFlightTimeSec(),
                        log.getAltitudeMeters(),
                        log.getVelocityMps(),
                        log.getFuelRemainingKg(),
                        log.getClosDeviationMeters(),
                        log.getThrottlePercent(),
                        log.getOperatorCommand()
                ))
                .toList();
        return ResponseEntity.ok(points);
    }

    public record TelemetryPoint(
            Double flightTimeSec,
            Double altitudeMeters,
            Double velocityMps,
            Double fuelRemainingKg,
            Double closDeviationMeters,
            Double throttlePercent,
            String operatorCommand
    ) {}
}