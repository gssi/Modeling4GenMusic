package org.modeling4genmusic.studio;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Each test works in a workspace of its own, so that the folders of one do not show in another. */
@SpringBootTest
@AutoConfigureMockMvc
class FolderApiTest {

    @TempDir
    static Path workspace;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("studio.workspace-dir", () -> workspace.toString());
    }

    @Autowired
    MockMvc mvc;

    private ResultActions createFolder(String ws, String path) throws Exception {
        return mvc.perform(post("/api/folders").param("workspaceId", ws).contentType(MediaType.APPLICATION_JSON)
                .content("{\"path\":\"" + path + "\"}"));
    }

    private ResultActions moveFolder(String ws, String from, String to) throws Exception {
        return mvc.perform(put("/api/folders").param("workspaceId", ws).contentType(MediaType.APPLICATION_JSON)
                .content("{\"from\":\"" + from + "\",\"to\":\"" + to + "\"}"));
    }

    private void createModel(String ws, String name, String folder) throws Exception {
        mvc.perform(post("/api/models").param("workspaceId", ws).contentType(MediaType.APPLICATION_JSON)
                .content("{\"metamodel\":\"http://music/profile\",\"name\":\"" + name + "\",\"folder\":\"" + folder
                        + "\"}"))
                .andExpect(status().isCreated());
    }

    @Test
    void anEmptyFolderIsKeptWithItsParents() throws Exception {
        String ws = "empty";
        mvc.perform(get("/api/folders").param("workspaceId", ws)).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
        createFolder(ws, " Classe 3 // Pianoforte/ ").andExpect(status().isCreated())
                .andExpect(jsonPath("$.path").value("Classe 3/Pianoforte"));
        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Classe 3", "Classe 3/Pianoforte")));

        createFolder(ws, "Classe 3").andExpect(status().isConflict());
        createFolder(ws, "  ").andExpect(status().isBadRequest());
        createFolder(ws, "a/b/c/d/e").andExpect(status().isBadRequest());
    }

    @Test
    void aFolderStaysWhenItsLastModelLeaves() throws Exception {
        String ws = "stays";
        createModel(ws, "Solo", "Archivio/2025");
        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Archivio", "Archivio/2025")));

        mvc.perform(put("/api/models/solo/folder").param("workspaceId", ws).contentType(MediaType.APPLICATION_JSON)
                .content("{\"folder\":\"Nuova\"}")).andExpect(status().isOk());
        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Archivio", "Archivio/2025", "Nuova")));

        mvc.perform(delete("/api/models/solo").param("workspaceId", ws)).andExpect(status().isNoContent());
        mvc.perform(get("/api/folders").param("workspaceId", ws)).andExpect(jsonPath("$", hasItem("Nuova")));
    }

    @Test
    void theFoldersOfAWorkspaceSavedBeforeAreTheOnesOfItsModels() throws Exception {
        String ws = "legacy";
        createModel(ws, "Old", "Classe 1/Flauto");
        Files.delete(workspace.resolve(ws).resolve("folders.json"));

        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Classe 1", "Classe 1/Flauto")));
        moveFolder(ws, "Classe 1", "Classe 2").andExpect(status().isOk());
        mvc.perform(get("/api/models/old").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Classe 2/Flauto"));
    }

    @Test
    void renamingOrMovingAFolderTakesItsContentAlong() throws Exception {
        String ws = "moves";
        createModel(ws, "Giulia", "Classe 3/Pianoforte");
        createModel(ws, "Marco", "Classe 3");
        createModel(ws, "Altro", "Classe 30");
        createFolder(ws, "Classe 3/Vuota").andExpect(status().isCreated());
        createFolder(ws, "Archivio").andExpect(status().isCreated());

        moveFolder(ws, "Classe 3", "Terza").andExpect(status().isOk()).andExpect(jsonPath("$.path").value("Terza"));
        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Archivio", "Classe 30", "Terza", "Terza/Pianoforte", "Terza/Vuota")));
        mvc.perform(get("/api/models/giulia").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Terza/Pianoforte")).andExpect(jsonPath("$.version").value(1));
        mvc.perform(get("/api/models/marco").param("workspaceId", ws)).andExpect(jsonPath("$.folder").value("Terza"));
        // A folder whose name only starts the same way is another folder.
        mvc.perform(get("/api/models/altro").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Classe 30"));

        // Into another folder.
        moveFolder(ws, "Terza", "Archivio/Terza").andExpect(status().isOk());
        mvc.perform(get("/api/models/giulia").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Archivio/Terza/Pianoforte"));
        mvc.perform(get("/api/folders").param("workspaceId", ws)).andExpect(jsonPath("$", not(hasItem("Terza"))))
                .andExpect(jsonPath("$", hasItems("Archivio/Terza", "Archivio/Terza/Vuota")));

        moveFolder(ws, "Archivio", "Archivio/Dentro").andExpect(status().isBadRequest());
        moveFolder(ws, "Archivio", "Classe 30").andExpect(status().isConflict());
        moveFolder(ws, "Nessuna", "Altrove").andExpect(status().isNotFound());
        // Archivio/Terza/Pianoforte would end up five levels deep: nothing moves.
        moveFolder(ws, "Archivio", "a/b/Archivio").andExpect(status().isBadRequest());
        mvc.perform(get("/api/models/giulia").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Archivio/Terza/Pianoforte"));
    }

    @Test
    void aFolderWithModelsIsDeletedOnlyOnRequest() throws Exception {
        String ws = "deletes";
        createFolder(ws, "Vuota/Dentro").andExpect(status().isCreated());
        createModel(ws, "Dentro", "Piena/Sotto");
        createModel(ws, "Fuori", "Altra");

        mvc.perform(delete("/api/folders").param("workspaceId", ws).param("path", "Vuota"))
                .andExpect(status().isNoContent());
        mvc.perform(delete("/api/folders").param("workspaceId", ws).param("path", "Vuota"))
                .andExpect(status().isNotFound());

        mvc.perform(delete("/api/folders").param("workspaceId", ws).param("path", "Piena"))
                .andExpect(status().isConflict());
        mvc.perform(get("/api/models/dentro").param("workspaceId", ws)).andExpect(status().isOk());
        mvc.perform(delete("/api/folders").param("workspaceId", ws).param("path", "Piena").param("recursive", "true"))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/models/dentro").param("workspaceId", ws)).andExpect(status().isNotFound());
        mvc.perform(get("/api/models/fuori").param("workspaceId", ws)).andExpect(status().isOk());
        mvc.perform(get("/api/folders").param("workspaceId", ws)).andExpect(jsonPath("$", contains("Altra")));
    }
}
