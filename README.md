# Kessler Pioneer (XS-01)

Aplikacja webowa w architekturze klient–serwer realizująca konfigurację pojazdów rakietowych, analizę przedstartową, symulację lotu w czasie rzeczywistym przez REST API oraz zapis telemetrii w bazie danych.

## Technologie

### Backend
* **Java 17** (projekt zgodny z kompilacją i testami również na JDK 25)
* **Spring Boot 3.2.5**
* **Spring Web MVC** (`@Controller`, `@RestController`, Jackson)
* **Spring Security 6** (uwierzytelnianie oparte na sesji, role, ochrona CSRF)
* **Spring Data JPA / Hibernate** (ORM, relacje encji, repozytoria)
* **Springdoc OpenAPI 2.5.0** (dokumentacja REST API / Swagger UI)
* **Lombok**

### Baza danych
* **PostgreSQL** (uruchamiany kontenerowo przez `docker-compose.yml`)

### Frontend
* **Thymeleaf** + `thymeleaf-extras-springsecurity6`
* **HTML5 / CSS3** (własny arkusz stylów `kessler-crt.css`)
* **Vanilla JavaScript** (`fetch` API do komunikacji z backendem)
* **Three.js** + **GLSL** (widok 3D toru lotu i atmosfery)
* **HTML5 Canvas** (widok 2D oscyloskopu oraz grafika proceduralna)
* **Web Audio API** (synteza dźwięku po stronie przeglądarki z opcjonalnym ładowaniem plików MP3)

### Budowanie i testy
* **Apache Maven**
* **JUnit 5** + **Mockito** (`spring-boot-starter-test`)

## Struktura projektu (`src/main/java/pl/edu/kessler/pioneer`)

* `config/` – konfiguracja Spring Security (`SecurityConfig`), inicjalizacja danych startowych (`DataInitializer`), konfiguracja OpenAPI (`OpenApiConfig`)
* `controller/web/` – kontrolery MVC obsługujące widoki Thymeleaf (`TerminalBootController`, `AuthController`, `OperationsCenterController`, `VehicleDevelopmentController`, `MissionEvaluationController`)
* `controller/api/` – kontroler REST udostępniający sterowanie i telemetrię lotu (`ArgusTelemetryRestController`)
* `service/` – logika biznesowa:
  * `PreflightAnalysisService` – obliczenia przedstartowe (wzór Ciołkowskiego na Δv, TWR, Max-Q), generowanie alertów i autoryzacja startu
  * `ArgusSimulationService` – krokowa symulacja fizyki lotu przechowywana w `ConcurrentHashMap`, okresowy zapis próbek telemetrii i obsługa statusów misji (`IN_FLIGHT`, `RECOVERED`, `LOST`, `LUNAR_TRANSIT`)
  * `VehicleDevelopmentService` – obsługa konfiguracji rakiet i awioniki
  * `OperatorDetailsService` – integracja tabeli użytkowników ze Spring Security
* `model/` – encje JPA (`Operator`, `Vehicle`, `AvionicsUnit`, `TestMission`, `PreflightAlert`, `ArgusTelemetryLog`) oraz enumy (`MissionStatus`, `AlertSeverity`, `ClearanceLevel`)
* `repository/` – interfejsy Spring Data JPA
* `dto/` – obiekty transferowe (`PreflightAnalysisDto`, `FcsCommandDto`, `ArgusStateDto`)

### Zasoby i widoki (`src/main/resources`)

* `application.properties` – konfiguracja portu, połączenia z PostgreSQL oraz JPA/Hibernate
* `templates/` – widoki Thymeleaf:
  * `terminal-boot.html`, `login.html`, `operations-center.html` – ekran startowy, logowanie, centrum operacji
  * `development/list.html`, `development/config-form.html` – lista i konfigurator pojazdów oraz awioniki
  * `mission/preflight.html`, `mission/xs01-simulator.html`, `mission/evaluation.html` – analiza przedstartowa, symulator lotu, raport końcowy
* `static/js/` – skrypty frontendowe:
  * `fcs1-clos-control.js` – główna pętla sterowania i komunikacja z REST API
  * `xs01-three-scene.js` – scena 3D (Three.js + GLSL)
  * `xs01-oscilloscope.js` – widok 2D oscyloskopu (Canvas)
  * `kessler-audio.js` – silnik dźwięku (Web Audio API + ładowanie MP3)
  * `cli-boot.js`, `punch-card-login.js`, `preflight-avionics.js`, `pilot-briefing.js`, `walkout-cinematic.js` – obsługa pozostałych widoków i sekwencji UI
* `static/css/kessler-crt.css` – arkusz stylów

## Wymagania

* JDK 17 lub nowsze
* Apache Maven 3.9+
* Docker / Docker Compose (dla bazy PostgreSQL)

## Uruchomienie

1. Uruchomienie bazy danych PostgreSQL:
   ```bash
   docker-compose up -d
   ```

2. Kompilacja i start aplikacji:
   ```bash
   mvn spring-boot:run
   ```

3. Aplikacja dostępna pod adresem:
   ```text
   http://localhost:8081
   ```
   Dokumentacja REST API (Swagger UI):
   ```text
   http://localhost:8081/swagger-ui.html
   ```

## Testy

Uruchomienie testów jednostkowych (`ArgusSimulationServiceTest`, `PreflightAnalysisServiceTest`):

```bash
mvn clean test
```

## Zasoby statyczne (opcjonalne)

Aplikacja działa bez dodatkowych plików multimedialnych (posiada wbudowane elementy zastępcze oraz syntezę Web Audio API). Opcjonalne pliki można umieścić w katalogu `src/main/resources/static/`:

* `img/pilot-go.png`, `img/pilot-nogo.png`, `img/lunar-landing.png` – grafiki odprawy i raportu
* `audio/frozone-10km.mp3`, `audio/lunar-victory.mp3` – ścieżki dźwiękowe odtwarzane zamiast syntezy Web Audio