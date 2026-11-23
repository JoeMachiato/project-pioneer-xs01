package pl.edu.kessler.pioneer.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import pl.edu.kessler.pioneer.model.ArgusTelemetryLog;

import java.util.List;

public interface ArgusTelemetryLogRepository extends JpaRepository<ArgusTelemetryLog, Long> {
    List<ArgusTelemetryLog> findByMissionIdOrderByFlightTimeSecAsc(Long missionId);
}