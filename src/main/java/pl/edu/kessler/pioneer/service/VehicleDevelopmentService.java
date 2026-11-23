package pl.edu.kessler.pioneer.service;

import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.edu.kessler.pioneer.model.AvionicsUnit;
import pl.edu.kessler.pioneer.model.Vehicle;
import pl.edu.kessler.pioneer.repository.VehicleRepository;

import java.util.List;

@Service
@RequiredArgsConstructor
public class VehicleDevelopmentService {

    private final VehicleRepository vehicleRepository;

    public List<Vehicle> findAllVehicles() {
        return vehicleRepository.findAll(Sort.by(Sort.Direction.ASC, "id"));
    }

    public Vehicle findById(Long id) {
        return vehicleRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Vehicle not found: ID " + id));
    }

    @Transactional
    public Vehicle saveVehicle(Vehicle formVehicle) {
        // PREVENT DUPLICATE DESIGNATIONS BEFORE HITTING DB UNIQUE CONSTRAINT
        vehicleRepository.findByDesignation(formVehicle.getDesignation())
                .ifPresent(existing -> {
                    if (formVehicle.getId() == null || !existing.getId().equals(formVehicle.getId())) {
                        throw new IllegalStateException("Designation already registered: " + formVehicle.getDesignation());
                    }
                });

        if (formVehicle.getId() != null) {
            // UPDATE IN-PLACE TO PRESERVE EXISTING MISSIONS AND AVIONICS FK
            Vehicle existing = findById(formVehicle.getId());
            existing.setDesignation(formVehicle.getDesignation());
            existing.setDryMassKg(formVehicle.getDryMassKg());
            existing.setFuelCapacityKg(formVehicle.getFuelCapacityKg());
            existing.setMaxThrustKn(formVehicle.getMaxThrustKn());
            existing.setSpecificImpulseSec(formVehicle.getSpecificImpulseSec());
            existing.setMaxQLimitKpa(formVehicle.getMaxQLimitKpa());

            AvionicsUnit existingAvionics = existing.getAvionicsUnit();
            AvionicsUnit formAvionics = formVehicle.getAvionicsUnit();
            if (existingAvionics == null) {
                existing.setAvionicsUnit(formAvionics);
            } else {
                existingAvionics.setUnitDesignation(formAvionics.getUnitDesignation());
                existingAvionics.setCpuArchitecture(formAvionics.getCpuArchitecture());
                existingAvionics.setClosGain(formAvionics.getClosGain());
                existingAvionics.setAsmFirmwareCode(formAvionics.getAsmFirmwareCode());
            }

            return vehicleRepository.save(existing);
        }

        return vehicleRepository.save(formVehicle);
    }

    @Transactional
    public void deleteVehicle(Long id) {
        if (!vehicleRepository.existsById(id)) {
            throw new IllegalArgumentException("Vehicle not found: ID " + id);
        }
        vehicleRepository.deleteById(id);
    }
}