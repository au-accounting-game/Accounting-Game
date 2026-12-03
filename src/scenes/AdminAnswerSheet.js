import { Scene } from "phaser";
import { mountAnswerSheet } from "../admin/answerSheetPanel.js";
import { mountOverlay } from "../admin/mountOverlay.js";

// Admin page listing every game's questions with their correct answers.
// Phaser draws the background; the page tabs, table
// and forms are an HTML panel laid over the canvas (see mountOverlay).
export default class AdminAnswerSheet extends Scene {
    constructor() {
        super("AdminAnswerSheet");
    }

    create() {
        const { width, height } = this.scale;

        this.add.rectangle(0, 0, width, height, 0x550000).setOrigin(0);

        mountOverlay(this, (stage) => mountAnswerSheet(stage, {
            onBack: () => this.scene.start("MainMenuScene"),
            onNavigate: (page) => this.scene.start(page.scene, { view: page.key }),
        }));
    }
}
