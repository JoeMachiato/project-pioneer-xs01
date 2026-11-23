package pl.edu.kessler.pioneer.controller.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class TerminalBootController {

    @GetMapping("/")
    public String bootScreen() {
        return "terminal-boot";
    }
}