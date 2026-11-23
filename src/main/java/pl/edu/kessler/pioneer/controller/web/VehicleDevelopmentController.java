package pl.edu.kessler.pioneer.controller.web;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;
import pl.edu.kessler.pioneer.model.AvionicsUnit;
import pl.edu.kessler.pioneer.model.Vehicle;
import pl.edu.kessler.pioneer.service.VehicleDevelopmentService;

@Controller
@RequestMapping("/development")
@RequiredArgsConstructor
public class VehicleDevelopmentController {

    private final VehicleDevelopmentService vehicleService;

    @GetMapping
    public String listVehicles(Model model) {
        model.addAttribute("vehicles", vehicleService.findAllVehicles());
        return "development/list";
    }

    @GetMapping("/new")
    public String showCreateForm(Model model) {
        AvionicsUnit defaultAvionics = AvionicsUnit.builder()
                .unitDesignation("FCS-1 Mk.III")
                .cpuArchitecture("KSL-16 Core Memory")
                .closGain(1.0)
                .asmFirmwareCode("""
                        SECTION .TEXT
                        ORG 0x0100
                        _FLIGHT_LOOP:
                            IN  AX, [PORT_ALT_BARO]
                            CALL _FCS1_CLOS_ADJUST
                            JMP _FLIGHT_LOOP
                        """)
                .build();

        Vehicle vehicle = Vehicle.builder()
                .avionicsUnit(defaultAvionics)
                .build();

        model.addAttribute("vehicle", vehicle);
        model.addAttribute("isEdit", false);
        return "development/config-form";
    }

    @GetMapping("/edit/{id}")
    public String showEditForm(@PathVariable Long id, Model model) {
        Vehicle vehicle = vehicleService.findById(id);
        model.addAttribute("vehicle", vehicle);
        model.addAttribute("isEdit", true);
        return "development/config-form";
    }

    @PostMapping("/save")
    public String saveVehicle(@ModelAttribute("vehicle") Vehicle vehicle, Model model, RedirectAttributes redirectAttributes) {
        try {
            vehicleService.saveVehicle(vehicle);
            redirectAttributes.addFlashAttribute("successMessage",
                    "VEHICLE CONFIGURATION COMMITTED: " + vehicle.getDesignation());
            return "redirect:/development";
        } catch (IllegalStateException ex) {
            model.addAttribute("errorMessage", ex.getMessage());
            model.addAttribute("isEdit", vehicle.getId() != null);
            return "development/config-form";
        }
    }

    @PostMapping("/delete/{id}")
    public String deleteVehicle(@PathVariable Long id, RedirectAttributes redirectAttributes) {
        vehicleService.deleteVehicle(id);
        redirectAttributes.addFlashAttribute("successMessage",
                "PROTOTYPE DECOMMISSIONED FROM DATABASE (ID: " + id + ")");
        return "redirect:/development";
    }
}