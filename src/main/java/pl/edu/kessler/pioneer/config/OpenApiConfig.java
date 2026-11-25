package pl.edu.kessler.pioneer.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI pioneerOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("KESSLER LABORATORIES // ARGUS TELEMETRY & FCS-1 API")
                        .version("XS-01 / v1.0")
                        .description("REST interface for Project Pioneer (KSL-PNR-01) real-time flight simulation, CLOS control loop commands, and PostgreSQL telemetry retrieval."));
    }
}