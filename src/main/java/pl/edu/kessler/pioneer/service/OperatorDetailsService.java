package pl.edu.kessler.pioneer.service;

import lombok.RequiredArgsConstructor;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import pl.edu.kessler.pioneer.model.Operator;
import pl.edu.kessler.pioneer.repository.OperatorRepository;

import java.util.List;

@Service
@RequiredArgsConstructor
public class OperatorDetailsService implements UserDetailsService {

    private final OperatorRepository operatorRepository;

    @Override
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        Operator operator = operatorRepository.findByUsername(username)
                .orElseThrow(() -> new UsernameNotFoundException("Operator not found: " + username));

        // SPRING SECURITY REQUIRES "ROLE_" PREFIX FOR hasRole() CHECKS
        String roleName = "ROLE_" + operator.getClearanceLevel().name();

        return new User(
                operator.getUsername(),
                operator.getPassword(),
                List.of(new SimpleGrantedAuthority(roleName))
        );
    }
}