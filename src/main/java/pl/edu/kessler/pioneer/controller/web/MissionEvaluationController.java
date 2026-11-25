package pl.edu.kessler.pioneer.controller.web;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;
import pl.edu.kessler.pioneer.dto.PreflightAnalysisDto;
import pl.edu.kessler.pioneer.model.ArgusTelemetryLog;
import pl.edu.kessler.pioneer.model.TestMission;
import pl.edu.kessler.pioneer.model.Vehicle;
import pl.edu.kessler.pioneer.service.ArgusSimulationService;
import pl.edu.kessler.pioneer.service.PreflightAnalysisService;
import pl.edu.kessler.pioneer.service.VehicleDevelopmentService;

import java.security.Principal;
import java.util.List;

@Controller
@RequestMapping("/missions")
@RequiredArgsConstructor
public class MissionEvaluationController {

    private final VehicleDevelopmentService vehicleService;
    private final PreflightAnalysisService preflightService;
    private final ArgusSimulationService simulationService;

    @GetMapping("/preflight")
    public String preflightSetup(@RequestParam(value = "vehicleId", required = false) Long vehicleId, Model model) {
        List<Vehicle> vehicles = vehicleService.findAllVehicles();
        Vehicle selected = null;
        if (vehicleId != null) {
            selected = vehicleService.findById(vehicleId);
        } else if (!vehicles.isEmpty()) {
            selected = vehicles.get(0);
        }

        model.addAttribute("vehicles", vehicles);
        model.addAttribute("selectedVehicle", selected);
        return "mission/preflight";
    }

    @PostMapping("/preflight/analyze")
    public String runPreflightAnalysis(@RequestParam("vehicleId") Long vehicleId,
                                       @RequestParam("payloadMassKg") Double payloadMassKg,
                                       @RequestParam("loadedFuelKg") Double loadedFuelKg,
                                       Principal principal) {
        TestMission mission = preflightService.initializePreflightMission(
                vehicleId, payloadMassKg, loadedFuelKg, principal.getName()
        );
        return "redirect:/missions/" + mission.getId() + "/preflight";
    }

    @GetMapping("/{id}/preflight")
    public String viewPreflightReport(@PathVariable("id") Long id, Model model) {
        PreflightAnalysisDto analysis = preflightService.buildAnalysisReport(id);
        model.addAttribute("vehicles", vehicleService.findAllVehicles());
        model.addAttribute("selectedVehicle", analysis.getMission().getVehicle());
        model.addAttribute("analysis", analysis);
        return "mission/preflight";
    }

    @PostMapping("/{id}/launch")
    public String launchMission(@PathVariable("id") Long id,
                                @RequestParam(value = "forceOverride", defaultValue = "false") boolean forceOverride,
                                RedirectAttributes redirectAttributes) {
        try {
            preflightService.authorizeLaunch(id, forceOverride);
            return "redirect:/missions/" + id + "/simulator";
        } catch (IllegalStateException ex) {
            redirectAttributes.addFlashAttribute("errorMessage", ex.getMessage());
            return "redirect:/missions/" + id + "/preflight";
        }
    }

    @GetMapping("/{id}/simulator")
    public String simulatorDeck(@PathVariable("id") Long id, Model model) {
        PreflightAnalysisDto analysis = preflightService.buildAnalysisReport(id);
        model.addAttribute("analysis", analysis);
        model.addAttribute("mission", analysis.getMission());
        return "mission/xs01-simulator";
    }

    @GetMapping("/{id}/evaluation")
    public String missionEvaluation(@PathVariable("id") Long id, Model model) {
        PreflightAnalysisDto analysis = preflightService.buildAnalysisReport(id);
        List<ArgusTelemetryLog> logs = simulationService.getTelemetryHistory(id);

        // ENSURE LAZY OPERATOR REFERENCE IS LOADED FOR TECHNICAL MEMORANDUM
        if (analysis.getMission().getOperator() != null) {
            analysis.getMission().getOperator().getFullName();
        }

        model.addAttribute("analysis", analysis);
        model.addAttribute("mission", analysis.getMission());
        model.addAttribute("telemetryLogs", logs);
        return "mission/evaluation";
    }
}