package pl.edu.kessler.pioneer.controller.web;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import pl.edu.kessler.pioneer.repository.TestMissionRepository;
import pl.edu.kessler.pioneer.repository.VehicleRepository;

@Controller
@RequiredArgsConstructor
public class OperationsCenterController {

    private final VehicleRepository vehicleRepository;
    private final TestMissionRepository testMissionRepository;

    @GetMapping("/operations")
    public String operationsCenter(Model model) {
        model.addAttribute("vehicleCount", vehicleRepository.count());
        model.addAttribute("missionCount", testMissionRepository.count());
        return "operations-center";
    }
}