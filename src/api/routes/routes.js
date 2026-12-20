import mongoose from "mongoose";
import {getPlayer, getPlayers, deletePlayer} from "../controllers/playerController.js";
import {signIn, whoAmI} from "../services/session.js";
import {getPushKey, subscribe, unsubscribe} from "../services/push.js";
import {getGame, getGames, createGame, updateGame, deleteGame, updateGamePlayers, getInvites, setPaused, rematch, giveHandout} from "../controllers/gameController.js";

export default function routes(app) {

    const root = "";

    /**
     * Returns ok as health response
     */
    // Healthy only while the database is connected, so Docker can tell when the app is stuck
    app.get("/management/health", function (req, res) {

        if (mongoose.connection.readyState !== 1) {

            return res.status(503).send("Database unavailable");
        }

        res.send('Ok');
    });

    app.route(root + "/api/players/:name").get(getPlayer);

    app.route(root + "/api/players").get(getPlayers);

    // Players are created by signing in with a new name and a PIN
    app.route(root + "/api/players").post((req, res) => res.status(410).send({error: "Sign in with a name and PIN at /api/session"}));

    app.route(root + "/api/session").post(signIn);
    app.route(root + "/api/session").get(whoAmI);

    // "Your turn" alerts
    app.route(root + "/api/push/key").get(getPushKey);
    app.route(root + "/api/push/subscribe").post(subscribe);
    app.route(root + "/api/push/unsubscribe").post(unsubscribe);

    app.route(root + "/api/players/:name").delete(deletePlayer);


    // Game

    app.route(root + "/api/games/:id").get(getGame);

    app.route(root + "/api/games").get(getGames);

    app.route(root + "/api/games").post(createGame);

    app.route(root + "/api/games/:id").put(updateGame);

    app.route(root + "/api/games/:id").delete(deleteGame);

    app.route(root + "/api/games/:id/players").put(updateGamePlayers);

    app.route(root + "/api/games/:id/invites").get(getInvites);

    app.route(root + "/api/games/:id/pause").put(setPaused);

    app.route(root + "/api/games/:id/rematch").post(rematch);

    app.route(root + "/api/games/:id/handout").put(giveHandout);

};
