package org.modeling4genmusic.studio.generation;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.modeling4genmusic.studio.api.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Minimal client of the Ollama HTTP API: which models are there, plain text completion and chat. */
@Component
public class OllamaClient {

    private final OllamaProperties properties;
    private final ObjectMapper json;
    private static final String TOKEN_REFUSED = "Il server di Ollama rifiuta il token: controlla «studio.ollama.token»";

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();

    public OllamaClient(OllamaProperties properties, ObjectMapper json) {
        this.properties = properties;
        this.json = json;
    }

    public boolean feedback() {
        return properties.feedback();
    }

    public String model() {
        return properties.model();
    }

    /** Asks the server whether it is up and has the configured model. Never throws. */
    public ExerciseGenerator.Availability availability() {
        return availability(properties.model());
    }

    /** Asks the server whether it is up and has the given model, and whether the model is in memory. Never throws. */
    public ExerciseGenerator.Availability availability(String model) {
        return check(model).on(server(model));
    }

    private ExerciseGenerator.Availability check(String model) {
        try {
            HttpResponse<String> response = http.send(
                    request("/api/tags").timeout(Duration.ofSeconds(5)).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            if (refused(response)) {
                return ExerciseGenerator.Availability.missing(model, TOKEN_REFUSED);
            }
            if (response.statusCode() != 200) {
                return ExerciseGenerator.Availability.missing(model, "Ollama risponde con un errore (" + response.statusCode() + ")");
            }
            for (JsonNode entry : json.readTree(response.body()).path("models")) {
                if (model.equals(entry.path("name").asText()) || model.equals(entry.path("model").asText())) {
                    return ExerciseGenerator.Availability.ready(model);
                }
            }
            return ExerciseGenerator.Availability.missing(model,
                    "Il modello non è ancora stato scaricato. Con Docker il download parte da solo al primo "
                            + "avvio e richiede alcuni minuti: attendi e ricarica la pagina. Con un Ollama "
                            + "installato a mano esegui «ollama pull " + model + "»");
        } catch (IOException | IllegalArgumentException e) {
            return ExerciseGenerator.Availability.missing(model, unreachable());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return ExerciseGenerator.Availability.missing(model, "Richiesta a Ollama interrotta");
        }
    }

    /** Where the server is and whether it has the model in memory; what cannot be asked counts as no. */
    private ExerciseGenerator.Server server(String model) {
        String host = host();
        boolean remote = isRemote(host);
        try {
            HttpResponse<String> response = http.send(request("/api/ps").timeout(Duration.ofSeconds(5)).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 200) {
                for (JsonNode entry : json.readTree(response.body()).path("models")) {
                    if (model.equals(entry.path("name").asText()) || model.equals(entry.path("model").asText())) {
                        long size = entry.path("size").asLong();
                        return new ExerciseGenerator.Server(host, remote, true,
                                size > 0 && entry.path("size_vram").asLong() >= size,
                                entry.path("expires_at").asText(null));
                    }
                }
            }
        } catch (IOException | IllegalArgumentException e) {
            // not reachable: the availability already says so
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return new ExerciseGenerator.Server(host, remote, false, false, null);
    }

    private String host() {
        try {
            String host = URI.create(properties.baseUrl()).getHost();
            return host == null ? properties.baseUrl() : host;
        } catch (IllegalArgumentException e) {
            return properties.baseUrl();
        }
    }

    /**
     * Whether the server is another machine. The backend's own machine is not, also as a container
     * sees it; nor is a name without a domain, which is a service next to the backend in Docker.
     */
    private static boolean isRemote(String host) {
        return host.contains(".") && !List.of("127.0.0.1", "host.docker.internal").contains(host);
    }

    /** What to do when the server does not answer: start it here, or look at the machine that runs it. */
    private String unreachable() {
        return isRemote(host())
                ? "Il server remoto di Ollama (" + host() + ") non risponde: controlla che sia acceso e che"
                        + " l'indirizzo in «studio.ollama.base-url» sia quello giusto"
                : "Ollama non risponde su " + properties.baseUrl() + ": avvialo con «ollama serve», oppure con"
                        + " «docker compose up» se usi Docker";
    }

    /**
     * Completes the prompt as it is, without any chat template.
     *
     * @param seed      makes the answer repeatable; change it to get a different one
     * @param maxTokens upper bound of the answer length
     */
    public String complete(String prompt, long seed, int maxTokens) {
        Map<String, Object> options = new LinkedHashMap<>();
        options.put("temperature", properties.temperature());
        options.put("top_k", 40);
        options.put("top_p", 0.9);
        options.put("repeat_penalty", 1.1);
        options.put("num_predict", maxTokens);
        options.put("seed", seed);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", properties.model());
        body.put("prompt", prompt);
        body.put("raw", true);
        body.put("stream", false);
        body.put("options", options);
        try {
            HttpResponse<String> response = http.send(request("/api/generate")
                    .timeout(properties.timeout()).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build(),
                    HttpResponse.BodyHandlers.ofString());
            if (refused(response)) {
                throw unavailable(TOKEN_REFUSED);
            }
            JsonNode answer = json.readTree(response.body());
            if (response.statusCode() != 200) {
                throw unavailable("Ollama non ha generato l'esercizio: " + answer.path("error").asText("errore " + response.statusCode()));
            }
            return answer.path("response").asText("");
        } catch (java.net.http.HttpTimeoutException e) {
            throw unavailable("Ollama non ha risposto entro " + properties.timeout().toSeconds() + " secondi");
        } catch (IOException | IllegalArgumentException e) {
            throw unavailable(unreachable());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw unavailable("Richiesta a Ollama interrotta");
        }
    }

    /** One turn of a conversation: {@code role} is {@code system}, {@code user} or {@code assistant}. */
    public record Message(String role, String content) {
    }

    /**
     * Asks a model to continue a conversation, using its own chat template.
     *
     * @param model       name of the model, as listed by {@code ollama list}
     * @param temperature sampling temperature
     * @param timeout     longest wait for the answer
     * @param maxTokens   upper bound of the answer length
     */
    public String chat(String model, List<Message> messages, double temperature, Duration timeout, int maxTokens) {
        Map<String, Object> options = new LinkedHashMap<>();
        options.put("temperature", temperature);
        options.put("num_predict", maxTokens);
        options.put("num_ctx", 16384);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("messages", messages);
        body.put("stream", false);
        body.put("options", options);
        try {
            HttpResponse<String> response = http.send(request("/api/chat").timeout(timeout)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build(),
                    HttpResponse.BodyHandlers.ofString());
            if (refused(response)) {
                throw unavailable(TOKEN_REFUSED);
            }
            JsonNode answer = json.readTree(response.body());
            if (response.statusCode() != 200) {
                throw unavailable("Ollama non ha risposto alla richiesta: "
                        + answer.path("error").asText("errore " + response.statusCode()));
            }
            return answer.path("message").path("content").asText("");
        } catch (java.net.http.HttpTimeoutException e) {
            throw unavailable("Ollama non ha risposto entro " + timeout.toSeconds() + " secondi");
        } catch (IOException | IllegalArgumentException e) {
            throw unavailable(unreachable());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw unavailable("Richiesta a Ollama interrotta");
        }
    }

    /** A request to the server, with the token when one is set. */
    private HttpRequest.Builder request(String path) {
        HttpRequest.Builder builder = HttpRequest
                .newBuilder(URI.create(properties.baseUrl().replaceAll("/+$", "") + path));
        String token = properties.token();
        if (token != null && !token.isBlank()) {
            builder.header("Authorization", "Bearer " + token.strip());
        }
        return builder;
    }

    private static boolean refused(HttpResponse<?> response) {
        return response.statusCode() == 401 || response.statusCode() == 403;
    }

    private static ApiException unavailable(String message) {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, message);
    }
}
