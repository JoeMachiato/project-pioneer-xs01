package pl.edu.kessler.pioneer.controller.web;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import pl.edu.kessler.pioneer.model.TestMission;
import pl.edu.kessler.pioneer.repository.TestMissionRepository;
import pl.edu.kessler.pioneer.repository.VehicleRepository;

import java.util.List;

@Controller
@RequiredArgsConstructor
public class OperationsCenterController {

    private final VehicleRepository vehicleRepository;
    private final TestMissionRepository testMissionRepository;

    @GetMapping("/operations")
    @Transactional(readOnly = true)
    public String operationsCenter(Model model) {
        List<TestMission> recentMissions = testMissionRepository.findAllByOrderByCreatedAtDesc();
        // INITIALIZE LAZY VEHICLE DESIGNATIONS FOR ARCHIVE TABLE
        recentMissions.forEach(m -> m.getVehicle().getDesignation());

        model.addAttribute("vehicleCount", vehicleRepository.count());
        model.addAttribute("missionCount", recentMissions.size());
        model.addAttribute("recentMissions", recentMissions.stream().limit(10).toList());
        return "operations-center";
    }
}