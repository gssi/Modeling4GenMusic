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
        createFolder(ws, " Class 3 // Piano/ ").andExpect(status().isCreated())
                .andExpect(jsonPath("$.path").value("Class 3/Piano"));
        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Class 3", "Class 3/Piano")));

        createFolder(ws, "Class 3").andExpect(status().isConflict());
        createFolder(ws, "  ").andExpect(status().isBadRequest());
        createFolder(ws, "a/b/c/d/e").andExpect(status().isBadRequest());
    }

    @Test
    void aFolderStaysWhenItsLastModelLeaves() throws Exception {
        String ws = "stays";
        createModel(ws, "Solo", "Archive/2025");
        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Archive", "Archive/2025")));

        mvc.perform(put("/api/models/solo/folder").param("workspaceId", ws).contentType(MediaType.APPLICATION_JSON)
                .content("{\"folder\":\"New\"}")).andExpect(status().isOk());
        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Archive", "Archive/2025", "New")));

        mvc.perform(delete("/api/models/solo").param("workspaceId", ws)).andExpect(status().isNoContent());
        mvc.perform(get("/api/folders").param("workspaceId", ws)).andExpect(jsonPath("$", hasItem("New")));
    }

    @Test
    void theFoldersOfAWorkspaceSavedBeforeAreTheOnesOfItsModels() throws Exception {
        String ws = "legacy";
        createModel(ws, "Old", "Class 1/Flute");
        Files.delete(workspace.resolve(ws).resolve("folders.json"));

        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Class 1", "Class 1/Flute")));
        moveFolder(ws, "Class 1", "Class 2").andExpect(status().isOk());
        mvc.perform(get("/api/models/old").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Class 2/Flute"));
    }

    @Test
    void renamingOrMovingAFolderTakesItsContentAlong() throws Exception {
        String ws = "moves";
        createModel(ws, "Giulia", "Class 3/Piano");
        createModel(ws, "Marco", "Class 3");
        createModel(ws, "Other", "Class 30");
        createFolder(ws, "Class 3/Empty").andExpect(status().isCreated());
        createFolder(ws, "Archive").andExpect(status().isCreated());

        moveFolder(ws, "Class 3", "Third").andExpect(status().isOk()).andExpect(jsonPath("$.path").value("Third"));
        mvc.perform(get("/api/folders").param("workspaceId", ws))
                .andExpect(jsonPath("$", contains("Archive", "Class 30", "Third", "Third/Empty", "Third/Piano")));
        mvc.perform(get("/api/models/giulia").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Third/Piano")).andExpect(jsonPath("$.version").value(1));
        mvc.perform(get("/api/models/marco").param("workspaceId", ws)).andExpect(jsonPath("$.folder").value("Third"));
        // A folder whose name only starts the same way is another folder.
        mvc.perform(get("/api/models/other").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Class 30"));

        // Into another folder.
        moveFolder(ws, "Third", "Archive/Third").andExpect(status().isOk());
        mvc.perform(get("/api/models/giulia").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Archive/Third/Piano"));
        mvc.perform(get("/api/folders").param("workspaceId", ws)).andExpect(jsonPath("$", not(hasItem("Third"))))
                .andExpect(jsonPath("$", hasItems("Archive/Third", "Archive/Third/Empty")));

        moveFolder(ws, "Archive", "Archive/Inside").andExpect(status().isBadRequest());
        moveFolder(ws, "Archive", "Class 30").andExpect(status().isConflict());
        moveFolder(ws, "None", "Elsewhere").andExpect(status().isNotFound());
        // Archive/Third/Piano would end up five levels deep: nothing moves.
        moveFolder(ws, "Archive", "a/b/Archive").andExpect(status().isBadRequest());
        mvc.perform(get("/api/models/giulia").param("workspaceId", ws))
                .andExpect(jsonPath("$.folder").value("Archive/Third/Piano"));
    }

    @Test
    void aFolderWithModelsIsDeletedOnlyOnRequest() throws Exception {
        String ws = "deletes";
        createFolder(ws, "Empty/Inside").andExpect(status().isCreated());
        createModel(ws, "Inside", "Full/Below");
        createModel(ws, "Outside", "Other");

        mvc.perform(delete("/api/folders").param("workspaceId", ws).param("path", "Empty"))
                .andExpect(status().isNoContent());
        mvc.perform(delete("/api/folders").param("workspaceId", ws).param("path", "Empty"))
                .andExpect(status().isNotFound());

        mvc.perform(delete("/api/folders").param("workspaceId", ws).param("path", "Full"))
                .andExpect(status().isConflict());
        mvc.perform(get("/api/models/inside").param("workspaceId", ws)).andExpect(status().isOk());
        mvc.perform(delete("/api/folders").param("workspaceId", ws).param("path", "Full").param("recursive", "true"))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/models/inside").param("workspaceId", ws)).andExpect(status().isNotFound());
        mvc.perform(get("/api/models/outside").param("workspaceId", ws)).andExpect(status().isOk());
        mvc.perform(get("/api/folders").param("workspaceId", ws)).andExpect(jsonPath("$", contains("Other")));
    }
}
