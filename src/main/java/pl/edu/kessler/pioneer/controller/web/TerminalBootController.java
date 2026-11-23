package pl.edu.kessler.pioneer.controller.web;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import pl.edu.kessler.pioneer.repository.OperatorRepository;
import pl.edu.kessler.pioneer.repository.TestMissionRepository;
import pl.edu.kessler.pioneer.repository.VehicleRepository;

@Controller
@RequiredArgsConstructor
public class TerminalBootController {

    private final VehicleRepository vehicleRepository;
    private final OperatorRepository operatorRepository;
    private final TestMissionRepository testMissionRepository;

    @GetMapping("/")
    public String bootScreen(Model model) {
        // PASS LIVE POSTGRESQL COUNTS TO TERMINAL BOOT DIAGNOSTICS
        model.addAttribute("vehicleCount", vehicleRepository.count());
        model.addAttribute("operatorCount", operatorRepository.count());
        model.addAttribute("missionCount", testMissionRepository.count());
        return "terminal-boot";
    }
}