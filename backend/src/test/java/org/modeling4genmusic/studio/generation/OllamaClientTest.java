package org.modeling4genmusic.studio.generation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.modeling4genmusic.studio.api.ApiException;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

/** The client against a stand-in server that, like a proxy in front of Ollama, asks for a token. */
class OllamaClientTest {

    private static final String MODEL = "test-model";
    private static final String TOKEN = "s3cret";
    private static HttpServer server;
    private static volatile String loaded = "{\"models\":[]}";

    @BeforeAll
    static void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        server.createContext("/api/tags", exchange -> guarded(exchange,
                "{\"models\":[{\"name\":\"" + MODEL + "\",\"model\":\"" + MODEL + "\"}]}"));
        server.createContext("/api/ps", exchange -> guarded(exchange, loaded));
        server.createContext("/api/generate", exchange -> guarded(exchange, "{\"response\":\"C D E F\"}"));
        server.createContext("/api/chat", exchange -> guarded(exchange, "{\"message\":{\"content\":\"ok\"}}"));
        server.start();
    }

    @AfterAll
    static void stop() {
        server.stop(0);
    }

    /** Answers only who brings the token; the refusal is plain text, as a proxy may send it. */
    private static void guarded(HttpExchange exchange, String body) throws IOException {
        boolean allowed = ("Bearer " + TOKEN).equals(exchange.getRequestHeaders().getFirst("Authorization"));
        byte[] bytes = (allowed ? body : "unauthorized").getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(allowed ? 200 : 401, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    private static OllamaClient client(String token) {
        return client("localhost", token);
    }

    private static OllamaClient client(String host, String token) {
        return new OllamaClient(new OllamaProperties("http://" + host + ":" + server.getAddress().getPort(), MODEL,
                Duration.ofSeconds(5), 0.2, false, token), new ObjectMapper());
    }

    @Test
    void saysWhereTheModelRunsAndWhetherItIsInMemory() {
        loaded = "{\"models\":[]}";
        ExerciseGenerator.Server idle = client(TOKEN).availability().server();
        assertThat(idle.host()).isEqualTo("localhost");
        assertThat(idle.remote()).isFalse();
        assertThat(idle.loaded()).isFalse();

        loaded = "{\"models\":[{\"name\":\"" + MODEL + "\",\"size\":5000,\"size_vram\":5000,"
                + "\"expires_at\":\"2026-11-30T16:27:00Z\"},{\"name\":\"other\",\"size\":1,\"size_vram\":0}]}";
        ExerciseGenerator.Server onGpu = client(TOKEN).availability().server();
        assertThat(onGpu.loaded()).isTrue();
        assertThat(onGpu.gpu()).isTrue();
        assertThat(onGpu.loadedUntil()).isEqualTo("2026-11-30T16:27:00Z");

        loaded = "{\"models\":[{\"name\":\"" + MODEL + "\",\"size\":5000,\"size_vram\":1200}]}";
        assertThat(client(TOKEN).availability().server().gpu()).isFalse();
        loaded = "{\"models\":[]}";
    }

    @Test
    void aServerElsewhereThatDoesNotAnswerIsNotToldToBeStartedHere() {
        // A name that does not resolve stands for a machine that is off.
        ExerciseGenerator.Availability gone = client("gpu-server.invalid", TOKEN).availability();
        assertThat(gone.available()).isFalse();
        assertThat(gone.reason()).contains("remote Ollama server").contains("gpu-server.invalid").doesNotContain("ollama serve");
        assertThat(gone.server().remote()).isTrue();
        assertThat(gone.server().loaded()).isFalse();
    }

    @Test
    void sendsTheTokenWithEveryRequest() {
        OllamaClient client = client(" " + TOKEN + " ");
        assertThat(client.availability().available()).isTrue();
        assertThat(client.complete("X:1", 1, 16)).isEqualTo("C D E F");
        assertThat(client.chat(MODEL, List.of(new OllamaClient.Message("user", "hi")), 0.1, Duration.ofSeconds(5), 16))
                .isEqualTo("ok");
    }

    @Test
    void saysThatTheTokenIsRefused() {
        for (OllamaClient client : List.of(client(""), client("wrong"))) {
            assertThat(client.availability().available()).isFalse();
            assertThat(client.availability().reason()).contains("refuses the token");
            assertThatThrownBy(() -> client.complete("X:1", 1, 16)).isInstanceOf(ApiException.class)
                    .hasMessageContaining("refuses the token");
            assertThatThrownBy(() -> client.chat(MODEL, List.of(new OllamaClient.Message("user", "hi")), 0.1,
                    Duration.ofSeconds(5), 16)).isInstanceOf(ApiException.class).hasMessageContaining("refuses the token");
        }
    }
}
