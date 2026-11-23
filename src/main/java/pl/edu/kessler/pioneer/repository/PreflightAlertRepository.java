package pl.edu.kessler.pioneer.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import pl.edu.kessler.pioneer.model.PreflightAlert;

import java.util.List;

public interface PreflightAlertRepository extends JpaRepository<PreflightAlert, Long> {
    List<PreflightAlert> findByMissionId(Long missionId);
}