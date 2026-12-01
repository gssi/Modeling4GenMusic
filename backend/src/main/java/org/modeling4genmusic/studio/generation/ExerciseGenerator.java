package org.modeling4genmusic.studio.generation;

import org.eclipse.emf.ecore.EObject;

/** Produces an exercise from a complete exercise spec. */
public interface ExerciseGenerator {

    /** Name used to choose this generator in a request and in the configuration. */
    String id();

    /** Name shown to the user. */
    String label();

    /** Whether the generator can be used right now, and why not otherwise. */
    default Availability availability() {
        return Availability.ready(null);
    }

    /** Whether asking again can give a different exercise, so that a rejected one is worth retrying. */
    default boolean varies() {
        return false;
    }

    GenerationResult generate(EObject exerciseSpec, GenerationContext ctx);

    /**
     * @param available whether a request would be served
     * @param model     the underlying model, when there is one
     * @param reason    what to do when it is not available, for the user
     * @param server    where the model runs and in which state it is there, when it is served by a
     *                  process of its own
     */
    record Availability(boolean available, String model, String reason, Server server) {

        public static Availability ready(String model) {
            return new Availability(true, model, null, null);
        }

        public static Availability missing(String model, String reason) {
            return new Availability(false, model, reason, null);
        }

        public Availability on(Server where) {
            return new Availability(available, model, reason, where);
        }
    }

    /**
     * The server that runs a model.
     *
     * @param host        its host name
     * @param remote      whether it is another machine, reached over the network
     * @param loaded      whether the model is in memory now, so that an answer does not wait for it to load
     * @param gpu         whether the loaded model runs entirely on a GPU
     * @param loadedUntil until when the server keeps the model in memory, as an ISO date and time
     */
    record Server(String host, boolean remote, boolean loaded, boolean gpu, String loadedUntil) {
    }
}
