package pl.edu.kessler.pioneer.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import pl.edu.kessler.pioneer.model.Vehicle;

import java.util.Optional;

public interface VehicleRepository extends JpaRepository<Vehicle, Long> {
    Optional<Vehicle> findByDesignation(String designation);
}