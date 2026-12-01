package org.modeling4genmusic.studio.api;

import java.util.List;

import org.modeling4genmusic.studio.workspace.WorkspaceStore;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The folders of a workspace. The ones at the top are its projects. A folder is named by its whole
 * path, with {@code /} between levels.
 */
@RestController
@RequestMapping("/api/folders")
public class FolderController {

    private static final String WS = "workspaceId";
    private static final String DEFAULT_WS = "default";

    private final WorkspaceStore store;

    public FolderController(WorkspaceStore store) {
        this.store = store;
    }

    public record Folder(String path) {
    }

    public record MoveRequest(String from, String to) {
    }

    @GetMapping
    public List<String> list(@RequestParam(name = WS, defaultValue = DEFAULT_WS) String workspaceId) {
        return store.folders(workspaceId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Folder create(@RequestParam(name = WS, defaultValue = DEFAULT_WS) String workspaceId,
            @RequestBody Folder request) {
        return new Folder(store.createFolder(workspaceId, request.path()));
    }

    /** Renames a folder or moves it elsewhere, with the folders and the models it contains. */
    @PutMapping
    public Folder move(@RequestParam(name = WS, defaultValue = DEFAULT_WS) String workspaceId,
            @RequestBody MoveRequest request) {
        return new Folder(store.moveFolder(workspaceId, request.from(), request.to()));
    }

    /** A folder that holds models is deleted, with them, only when {@code recursive}. */
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@RequestParam(name = WS, defaultValue = DEFAULT_WS) String workspaceId,
            @RequestParam String path, @RequestParam(defaultValue = "false") boolean recursive) {
        store.deleteFolder(workspaceId, path, recursive);
    }
}
