package pl.edu.kessler.pioneer.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import pl.edu.kessler.pioneer.model.TestMission;

import java.util.List;
import java.util.Optional;

public interface TestMissionRepository extends JpaRepository<TestMission, Long> {
    Optional<TestMission> findByMissionCode(String missionCode);
    List<TestMission> findAllByOrderByCreatedAtDesc();
}