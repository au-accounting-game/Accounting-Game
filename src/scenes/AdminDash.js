import { Scene } from "phaser";
import { mountStudentsPanel } from "../admin/studentsPanel.js";
import { mountOverlay } from "../admin/mountOverlay.js";
import { apiBase } from "../questions/api.js";

// Admin Students page: roster table, Showing filter, CSV export, Clear All
// Data and Restore Data. Phaser draws the background; everything else is an
// HTML panel laid over the canvas (see mountOverlay), like the Answer Sheet.
export default class AdminDash extends Scene {
    constructor() {
        super("AdminDash");
    }

    create() {
        const { width, height } = this.scale;

        this.add.rectangle(0, 0, width, height, 0x550000).setOrigin(0);

        mountOverlay(this, (stage) => mountStudentsPanel(stage, {
            // localhost for local testing, the production api url when deployed
            apiBase: apiBase(),
            onNavigate: (page) => this.scene.start(page.scene, { view: page.key }),
            onExit: () => this.scene.start("MainMenuScene"),
        }));
    }
}
