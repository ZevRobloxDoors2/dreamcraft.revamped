import * as THREE from 'three';
import { World, BLOCK, BLOCK_INFO } from './world.js';
import { Player } from './player.js';

// Detect software WebGL (SwiftShader, llvmpipe, WARP) for rendering cost pacing only
const isSoftwareGl = (() => {
    try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
        return false;
    }
})();

// Lightweight zero-dependency Web Audio synthesizer for game SFX
class SoundFX {
    constructor() {
        this.ctx = null;
        this.muted = false;
    }

    _ensure() {
        if (this.muted) return null;
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            this.ctx = new AudioCtx();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return this.ctx;
    }

    _noise(duration, freq, gainVal, type = 'bandpass') {
        const ctx = this._ensure();
        if (!ctx) return;
        const bufferSize = Math.floor(ctx.sampleRate * duration);
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = freq;
        filter.Q.value = 1.2;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(gainVal, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start();
    }

    _tone(freqStart, freqEnd, duration, gainVal, wave = 'triangle') {
        const ctx = this._ensure();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freqStart, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), ctx.currentTime + duration);

        gain.gain.setValueAtTime(gainVal, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + duration);
    }

    step(soundType) {
        const jitter = 0.88 + Math.random() * 0.24;
        switch (soundType) {
            case 'grass': this._noise(0.06, 950 * jitter, 0.045); break;
            case 'sand':  this._noise(0.07, 1600 * jitter, 0.038); break;
            case 'wood':  this._tone(210 * jitter, 110, 0.06, 0.06, 'triangle'); break;
            case 'stone': this._tone(340 * jitter, 150, 0.045, 0.04, 'square'); break;
            case 'water': this._noise(0.11, 520 * jitter, 0.055, 'lowpass'); break;
            default:      this._noise(0.06, 620 * jitter, 0.045); break;
        }
    }

    breakBlock(soundType) {
        const jitter = 0.88 + Math.random() * 0.24;
        if (soundType === 'glass') {
            this._noise(0.14, 3400 * jitter, 0.09, 'highpass');
            this._tone(1600, 900, 0.09, 0.04, 'sine');
        } else if (soundType === 'stone') {
            this._noise(0.12, 700 * jitter, 0.09);
            this._tone(190 * jitter, 90, 0.09, 0.07, 'square');
        } else if (soundType === 'wood') {
            this._tone(240 * jitter, 95, 0.11, 0.09, 'triangle');
            this._noise(0.08, 600 * jitter, 0.06);
        } else {
            this._noise(0.13, 480 * jitter, 0.09);
        }
    }

    placeBlock(soundType) {
        const jitter = 0.92 + Math.random() * 0.16;
        if (soundType === 'stone') this._tone(280 * jitter, 420 * jitter, 0.07, 0.07, 'square');
        else if (soundType === 'glass') this._tone(900 * jitter, 1250 * jitter, 0.07, 0.05, 'sine');
        else this._tone(180 * jitter, 270 * jitter, 0.07, 0.08, 'triangle');
    }

    jump() {
        this._tone(190, 320, 0.08, 0.035, 'sine');
    }

    land() {
        this._noise(0.09, 280, 0.07, 'lowpass');
    }

    damage() {
        this._tone(160, 62, 0.18, 0.12, 'sawtooth');
        this._noise(0.1, 320, 0.08, 'lowpass');
    }

    pickup() {
        this._tone(680, 1080, 0.075, 0.045, 'sine');
    }

    craft() {
        this._tone(520, 780, 0.08, 0.05, 'triangle');
        setTimeout(() => this._tone(780, 1040, 0.1, 0.045, 'triangle'), 65);
    }
}

export const RECIPES = [
    {
        id: 'planks',
        label: '1 Log → 4 Planks',
        match: (counts) => counts.total === 1 && counts[BLOCK.OAK_LOG] === 1,
        result: { id: BLOCK.OAK_PLANKS, count: 4 },
        preview: { in: [[BLOCK.OAK_LOG, 1]], out: [BLOCK.OAK_PLANKS, 4] }
    },
    {
        id: 'glass',
        label: '2 Sand → 2 Glass',
        match: (counts) => counts.total === 2 && counts[BLOCK.SAND] === 2,
        result: { id: BLOCK.GLASS, count: 2 },
        preview: { in: [[BLOCK.SAND, 2]], out: [BLOCK.GLASS, 2] }
    },
    {
        id: 'stone',
        label: '4 Cobble → 4 Stone',
        match: (counts) => counts.total === 4 && counts[BLOCK.COBBLESTONE] === 4,
        result: { id: BLOCK.STONE, count: 4 },
        preview: { in: [[BLOCK.COBBLESTONE, 4]], out: [BLOCK.STONE, 4] }
    },
    {
        id: 'grass',
        label: '4 Dirt → 2 Grass',
        match: (counts) => counts.total === 4 && counts[BLOCK.DIRT] === 4,
        result: { id: BLOCK.GRASS, count: 2 },
        preview: { in: [[BLOCK.DIRT, 4]], out: [BLOCK.GRASS, 2] }
    },
    {
        id: 'bricks',
        label: '2 Dirt + 2 Cobble → 4 Bricks',
        match: (counts) => counts.total === 4 && counts[BLOCK.DIRT] === 2 && counts[BLOCK.COBBLESTONE] === 2,
        result: { id: BLOCK.BRICKS, count: 4 },
        preview: { in: [[BLOCK.DIRT, 2], [BLOCK.COBBLESTONE, 2]], out: [BLOCK.BRICKS, 4] }
    }
];

const _rayDir = new THREE.Vector3();
const _skyDay = new THREE.Color(0x7cc4fa);
const _skySunset = new THREE.Color(0xff9259);
const _skyNight = new THREE.Color(0x0d152a);
const _skyWork = new THREE.Color();
const _sunColorDay = new THREE.Color(0xfff5dc);
const _sunColorSunset = new THREE.Color(0xffa663);
const _sunColorNight = new THREE.Color(0x7ea6ff);
const _lightWork = new THREE.Color();

export class Game {
    constructor(uiCallbacks = {}) {
        this.uiCallbacks = uiCallbacks;
        this.gameState = 'menu'; // 'menu' | 'playing' | 'paused' | 'inventory' | 'dead'
        this.clock = new THREE.Clock();
        this.sfx = new SoundFX();

        // Inventory: 0..8 hotbar, 9..35 main bag
        this.slots = new Array(36).fill(null);
        this.craftSlots = new Array(4).fill(null);
        this.cursorItem = null;
        this.selectedSlot = 0;

        // Settings
        this.settings = {
            sensitivity: 0.0022,
            fov: 75,
            fogDensity: 0.017,
            timeMode: 'auto', // 'auto' | 'day' | 'sunset' | 'night'
            muted: false
        };

        // Block interaction state
        this.target = null;
        this.isBreaking = false;
        this.breakProgress = 0;
        this.breakKey = null;
        this.placeCooldown = 0;

        // Hand animation state
        this.isSwinging = false;
        this.swingProgress = 0;
        this.heldBlockId = null;

        // Pointer lock & drag-look fallback
        this.pointerLocked = false;
        this.isDraggingLook = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;

        // Day/Night & FPS
        this.dayTime = 0.18; // bright morning-day start
        this.frameCount = 0;
        this.fpsTimer = 0;
        this.fps = 60;
        this.frameId = 0;
    }

    init() {
        this.scene = new THREE.Scene();
        this.scene.background = _skySunset.clone();
        this.scene.fog = new THREE.FogExp2(0xff9259, this.settings.fogDensity);

        const canvas = document.getElementById('gameCanvas');
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: !isSoftwareGl,
            powerPreference: 'high-performance'
        });
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.05;
        this.renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(window.innerWidth, window.innerHeight);

        this.camera = new THREE.PerspectiveCamera(
            this.settings.fov,
            window.innerWidth / window.innerHeight,
            0.08,
            180
        );

        // Warm/cool outdoor lighting rig
        this.hemiLight = new THREE.HemisphereLight(0xaed8ff, 0x5d4b37, 0.95);
        this.scene.add(this.hemiLight);

        this.sunLight = new THREE.DirectionalLight(0xfff5dc, 1.15);
        this.sunLight.position.set(28, 38, 18);
        this.scene.add(this.sunLight);

        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.18);
        this.scene.add(this.ambientLight);

        // Build World with crisp procedural pixel textures
        const maxAniso = this.renderer.capabilities.getMaxAnisotropy?.() || 1;
        this.world = new World(this.scene, maxAniso);
        this.world.generate();

        // Sky props (Sun, Moon, blocky Clouds)
        this._buildSky();

        // Player with revamped 3D AABB physics
        this.player = new Player(this.camera, this.world, {
            onStep: (groundId) => {
                const s = BLOCK_INFO[groundId]?.sound || 'dirt';
                this.sfx.step(s);
            },
            onJump: () => this.sfx.jump(),
            onLand: () => this.sfx.land(),
            onDamage: () => this.sfx.damage(),
            onDeath: () => this._handleDeath()
        });
        this.player.baseFov = this.settings.fov;

        // First-person held block / hand
        this.handGroup = new THREE.Group();
        this.handGroup.position.set(0.56, -0.46, -0.78);
        this.camera.add(this.handGroup);
        this.scene.add(this.camera);

        this.handBoxGeom = new THREE.BoxGeometry(0.32, 0.32, 0.32);
        this.handArmGeom = new THREE.BoxGeometry(0.16, 0.44, 0.16);
        this.handArmMat = new THREE.MeshLambertMaterial({ color: 0xd9a781 });
        this.handMesh = new THREE.Mesh(this.handBoxGeom, this.world.blockCubeMaterials[BLOCK.GRASS]);
        this.handMesh.rotation.set(0.18, Math.PI * 0.25, 0);
        this.handGroup.add(this.handMesh);

        // Block target selection outline
        const selEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
        this.selectionBox = new THREE.LineSegments(
            selEdges,
            new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.72 })
        );
        this.selectionBox.visible = false;
        this.scene.add(this.selectionBox);

        // Progressive block crack overlay
        this.crackMaterials = this.world.crackTextures.map((tex) => new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2
        }));
        this.crackMesh = new THREE.Mesh(new THREE.BoxGeometry(1.008, 1.008, 1.008), this.crackMaterials[0]);
        this.crackMesh.visible = false;
        this.scene.add(this.crackMesh);

        // Apply crisp dirt texture to World Select screen (no watermark)
        const worldScreen = document.getElementById('worldScreen');
        if (worldScreen && this.world.assets.dirtTileDataUrl) {
            worldScreen.style.backgroundImage = `url(${this.world.assets.dirtTileDataUrl})`;
        }

        // Starter inventory kit
        this._resetInventory();

        // Bind DOM & input events
        this._bindEvents();

        // Initial menu camera
        this._updateSky(0);
        this.clock.start();
        this._loop();
    }

    _buildSky() {
        this.skyGroup = new THREE.Group();
        this.scene.add(this.skyGroup);

        this.sunMesh = new THREE.Mesh(
            new THREE.BoxGeometry(6, 6, 6),
            new THREE.MeshBasicMaterial({ color: 0xfff3a8, fog: false })
        );
        this.skyGroup.add(this.sunMesh);

        this.moonMesh = new THREE.Mesh(
            new THREE.BoxGeometry(4.5, 4.5, 4.5),
            new THREE.MeshBasicMaterial({ color: 0xdce6ff, fog: false })
        );
        this.skyGroup.add(this.moonMesh);

        this.cloudsGroup = new THREE.Group();
        const cloudMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.78,
            fog: true
        });
        for (let i = 0; i < 16; i++) {
            const w = 6 + (i % 4) * 3;
            const d = 5 + ((i * 3) % 4) * 2.5;
            const cloud = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), cloudMat);
            cloud.position.set(
                ((i * 19) % 110) - 55,
                28 + (i % 3) * 2.2,
                ((i * 29) % 110) - 55
            );
            this.cloudsGroup.add(cloud);
        }
        this.scene.add(this.cloudsGroup);
    }

    _resetInventory() {
        this.slots.fill(null);
        this.craftSlots.fill(null);
        this.cursorItem = null;
        this.slots[0] = { id: BLOCK.GRASS, count: 32 };
        this.slots[1] = { id: BLOCK.DIRT, count: 32 };
        this.slots[2] = { id: BLOCK.COBBLESTONE, count: 32 };
        this.slots[3] = { id: BLOCK.OAK_PLANKS, count: 32 };
        this.slots[4] = { id: BLOCK.OAK_LOG, count: 16 };
        this.slots[5] = { id: BLOCK.GLASS, count: 24 };
        this.slots[6] = { id: BLOCK.BRICKS, count: 24 };
        this.slots[7] = { id: BLOCK.SAND, count: 24 };
        this.selectedSlot = 0;
        this._syncHeldItemMesh();
        if (this.uiCallbacks.onInventoryChange) this.uiCallbacks.onInventoryChange();
    }

    _bindEvents() {
        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
        });

        // Prevent context menu on canvas so right-click places blocks cleanly
        const canvas = this.renderer.domElement;
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());
        document.addEventListener('contextmenu', (e) => {
            if (this.gameState === 'playing') e.preventDefault();
        });

        // Pointer lock state changes
        document.addEventListener('pointerlockchange', () => {
            const locked = document.pointerLockElement === document.body || document.pointerLockElement === canvas;
            this.pointerLocked = locked;
            if (!locked && this.gameState === 'playing') {
                // Only auto-pause if the user actually had pointer lock and pressed Escape
                this.pauseGame();
                if (this.uiCallbacks.onAutoPause) this.uiCallbacks.onAutoPause();
            }
        });

        // Mouse look (works with pointer lock OR drag-to-look fallback)
        document.addEventListener('mousemove', (e) => {
            if (this.gameState !== 'playing') return;
            if (this.pointerLocked) {
                this.player.applyLookDelta(e.movementX, e.movementY, this.settings.sensitivity);
            } else if (this.isDraggingLook) {
                const dx = e.clientX - this.lastMouseX;
                const dy = e.clientY - this.lastMouseY;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;
                this.player.applyLookDelta(dx, dy, this.settings.sensitivity * 1.4);
            }
        });

        canvas.addEventListener('mousedown', (e) => {
            if (this.gameState !== 'playing') return;
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;

            if (e.button === 0) {
                this.isBreaking = true;
                this.triggerSwing();
                if (!this.pointerLocked) this.isDraggingLook = true;
            } else if (e.button === 2) {
                this.tryPlaceBlock();
            } else if (e.button === 1) {
                e.preventDefault();
                this.pickTargetedBlock();
            }
        });

        window.addEventListener('mouseup', (e) => {
            if (e.button === 0) {
                this.isBreaking = false;
                this.breakProgress = 0;
                this.breakKey = null;
                this.crackMesh.visible = false;
                this.isDraggingLook = false;
            }
        });

        // Scroll wheel switches hotbar slot
        document.addEventListener('wheel', (e) => {
            if (this.gameState !== 'playing') return;
            const dir = Math.sign(e.deltaY);
            if (dir === 0) return;
            this.selectSlot((this.selectedSlot + dir + 9) % 9);
        }, { passive: true });

        // Number keys & Q pick block
        document.addEventListener('keydown', (e) => {
            if (this.gameState !== 'playing') return;
            if (e.key >= '1' && e.key <= '9') {
                this.selectSlot(parseInt(e.key, 10) - 1);
            } else if (e.code === 'KeyQ') {
                this.pickTargetedBlock();
            }
        });
    }

    requestLock() {
        try {
            const p = document.body.requestPointerLock?.();
            if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {
            // Iframe sandbox may block pointer lock; drag-to-look & arrow keys work as fallback
        }
    }

    startNewGame(newSeed = false) {
        if (newSeed) {
            this.world.generate();
            this._resetInventory();
        }
        this.player.spawn();
        this.resumeGame();
    }

    resumeGame() {
        this.gameState = 'playing';
        this.player.enabled = true;
        this.isBreaking = false;
        this.breakProgress = 0;
        this.crackMesh.visible = false;
        this.requestLock();
        if (this.uiCallbacks.onStateChange) this.uiCallbacks.onStateChange('playing');
    }

    pauseGame() {
        this.gameState = 'paused';
        this.player.enabled = false;
        this.player.resetInputs();
        this.isBreaking = false;
        this.breakProgress = 0;
        this.isDraggingLook = false;
        this.crackMesh.visible = false;
        if (this.uiCallbacks.onStateChange) this.uiCallbacks.onStateChange('paused');
    }

    openInventory() {
        this.gameState = 'inventory';
        this.player.enabled = false;
        this.player.resetInputs();
        this.isBreaking = false;
        this.breakProgress = 0;
        this.isDraggingLook = false;
        this.crackMesh.visible = false;
        try { if (document.pointerLockElement) document.exitPointerLock(); } catch {}
        if (this.uiCallbacks.onStateChange) this.uiCallbacks.onStateChange('inventory');
        if (this.uiCallbacks.onInventoryChange) this.uiCallbacks.onInventoryChange();
    }

    closeInventory() {
        this.cursorItem = null; // return via merge before clearing? Handled in UI close helper
        this.resumeGame();
    }

    returnCursorAndCloseInventory() {
        if (this.cursorItem) {
            this.addItem(this.cursorItem.id, this.cursorItem.count);
            this.cursorItem = null;
        }
        this.resumeGame();
    }

    _handleDeath() {
        this.gameState = 'dead';
        this.player.enabled = false;
        this.isBreaking = false;
        this.crackMesh.visible = false;
        try { if (document.pointerLockElement) document.exitPointerLock(); } catch {}
        if (this.uiCallbacks.onStateChange) this.uiCallbacks.onStateChange('dead');
    }

    respawn() {
        this.player.spawn();
        this.resumeGame();
    }

    selectSlot(idx) {
        this.selectedSlot = Math.max(0, Math.min(8, idx));
        this._syncHeldItemMesh();
        if (this.uiCallbacks.onSlotSelect) this.uiCallbacks.onSlotSelect(this.selectedSlot);
    }

    _syncHeldItemMesh() {
        const slot = this.slots[this.selectedSlot];
        const nextId = slot ? slot.id : null;
        if (nextId === this.heldBlockId) return;
        this.heldBlockId = nextId;

        if (nextId && this.world.blockCubeMaterials[nextId]) {
            this.handMesh.geometry = this.handBoxGeom;
            this.handMesh.material = this.world.blockCubeMaterials[nextId];
            this.handMesh.rotation.set(0.18, Math.PI * 0.25, 0);
            this.handGroup.position.set(0.56, -0.46, -0.78);
        } else {
            this.handMesh.geometry = this.handArmGeom;
            this.handMesh.material = this.handArmMat;
            this.handMesh.rotation.set(0.45, 0.25, -0.25);
            this.handGroup.position.set(0.54, -0.44, -0.66);
        }
    }

    addItem(blockId, count = 1) {
        let remaining = count;
        // First stack into existing matching slots (hotbar first)
        for (let i = 0; i < this.slots.length && remaining > 0; i++) {
            const s = this.slots[i];
            if (s && s.id === blockId && s.count < 64) {
                const add = Math.min(remaining, 64 - s.count);
                s.count += add;
                remaining -= add;
            }
        }
        // Then fill empty slots
        for (let i = 0; i < this.slots.length && remaining > 0; i++) {
            if (!this.slots[i]) {
                const add = Math.min(remaining, 64);
                this.slots[i] = { id: blockId, count: add };
                remaining -= add;
            }
        }
        this._syncHeldItemMesh();
        if (this.uiCallbacks.onInventoryChange) this.uiCallbacks.onInventoryChange();
        return remaining < count;
    }

    consumeSelected() {
        const s = this.slots[this.selectedSlot];
        if (!s) return null;
        const id = s.id;
        s.count -= 1;
        if (s.count <= 0) this.slots[this.selectedSlot] = null;
        this._syncHeldItemMesh();
        if (this.uiCallbacks.onInventoryChange) this.uiCallbacks.onInventoryChange();
        return id;
    }

    pickTargetedBlock() {
        if (!this.target) return;
        const id = this.target.type;
        if (id === BLOCK.BEDROCK) return;
        // If already in hotbar, switch to it
        for (let i = 0; i < 9; i++) {
            if (this.slots[i]?.id === id) {
                this.selectSlot(i);
                return;
            }
        }
        // Otherwise swap from bag or give a sample if empty
        for (let i = 9; i < 36; i++) {
            if (this.slots[i]?.id === id) {
                const tmp = this.slots[this.selectedSlot];
                this.slots[this.selectedSlot] = this.slots[i];
                this.slots[i] = tmp;
                this._syncHeldItemMesh();
                if (this.uiCallbacks.onInventoryChange) this.uiCallbacks.onInventoryChange();
                if (this.uiCallbacks.onSlotSelect) this.uiCallbacks.onSlotSelect(this.selectedSlot);
                return;
            }
        }
    }

    triggerSwing() {
        this.isSwinging = true;
        this.swingProgress = 0;
    }

    tryPlaceBlock() {
        if (this.placeCooldown > 0 || !this.target) return;
        const held = this.slots[this.selectedSlot];
        if (!held) return;

        const px = this.target.x + this.target.nx;
        const py = this.target.y + this.target.ny;
        const pz = this.target.z + this.target.nz;
        if (this.target.nx === 0 && this.target.ny === 0 && this.target.nz === 0) return;

        // Prevent trapping player inside newly placed block
        if (this.player.intersectsBlock(px, py, pz)) return;

        if (this.world.placeBlock(px, py, pz, held.id)) {
            const soundType = BLOCK_INFO[held.id]?.sound || 'dirt';
            this.sfx.placeBlock(soundType);
            this.consumeSelected();
            this.triggerSwing();
            this.placeCooldown = 0.16;
        }
    }

    // ---- Crafting & Inventory Slot Interaction ----
    getCraftCounts() {
        const counts = { total: 0 };
        for (const s of this.craftSlots) {
            if (!s) continue;
            counts[s.id] = (counts[s.id] || 0) + s.count;
            counts.total += s.count;
        }
        return counts;
    }

    getCraftResult() {
        const counts = this.getCraftCounts();
        if (counts.total === 0) return null;
        for (const r of RECIPES) {
            if (r.match(counts)) return r;
        }
        return null;
    }

    craftTakeResult() {
        const recipe = this.getCraftResult();
        if (!recipe) return;
        const res = recipe.result;
        if (!this.cursorItem) {
            this.cursorItem = { id: res.id, count: res.count };
        } else if (this.cursorItem.id === res.id && this.cursorItem.count + res.count <= 64) {
            this.cursorItem.count += res.count;
        } else {
            return;
        }
        this.craftSlots.fill(null);
        this.sfx.craft();
        if (this.uiCallbacks.onInventoryChange) this.uiCallbacks.onInventoryChange();
    }

    interactWithSlot(kind, index, rightClick = false) {
        const arr = kind === 'craft' ? this.craftSlots : this.slots;
        const slot = arr[index];

        if (!this.cursorItem) {
            if (!slot) return;
            if (rightClick && slot.count > 1) {
                const take = Math.ceil(slot.count / 2);
                this.cursorItem = { id: slot.id, count: take };
                slot.count -= take;
                if (slot.count <= 0) arr[index] = null;
            } else {
                this.cursorItem = slot;
                arr[index] = null;
            }
        } else {
            if (!slot) {
                if (rightClick && this.cursorItem.count > 1) {
                    arr[index] = { id: this.cursorItem.id, count: 1 };
                    this.cursorItem.count -= 1;
                } else {
                    arr[index] = this.cursorItem;
                    this.cursorItem = null;
                }
            } else if (slot.id === this.cursorItem.id) {
                const space = 64 - slot.count;
                if (space > 0) {
                    const put = rightClick ? 1 : Math.min(space, this.cursorItem.count);
                    slot.count += put;
                    this.cursorItem.count -= put;
                    if (this.cursorItem.count <= 0) this.cursorItem = null;
                }
            } else {
                arr[index] = this.cursorItem;
                this.cursorItem = slot;
            }
        }
        this._syncHeldItemMesh();
        if (this.uiCallbacks.onInventoryChange) this.uiCallbacks.onInventoryChange();
    }

    applySettings(partial) {
        Object.assign(this.settings, partial);
        if (partial.fov !== undefined) {
            this.player.baseFov = this.settings.fov;
        }
        if (partial.fogDensity !== undefined) {
            this.scene.fog.density = this.settings.fogDensity;
        }
        if (partial.muted !== undefined) {
            this.sfx.muted = this.settings.muted;
        }
        this._updateSky(0);
    }

    _updateSky(delta) {
        if (this.settings.timeMode === 'auto' && this.gameState !== 'menu') {
            this.dayTime = (this.dayTime + delta * 0.008) % 1;
        } else if (this.settings.timeMode === 'day') {
            this.dayTime = 0.25;
        } else if (this.settings.timeMode === 'sunset' || this.gameState === 'menu') {
            this.dayTime = 0.51;
        } else if (this.settings.timeMode === 'night') {
            this.dayTime = 0.78;
        }

        const angle = this.dayTime * Math.PI * 2;
        const sunElev = Math.sin(angle); // 1 = noon, 0 = horizon, -1 = midnight
        const dist = 95;

        this.skyGroup.position.set(this.camera.position.x, 0, this.camera.position.z);
        this.sunMesh.position.set(Math.cos(angle) * dist, sunElev * dist, -20);
        this.moonMesh.position.set(-Math.cos(angle) * dist, -sunElev * dist, 20);

        this.sunLight.position.set(
            this.camera.position.x + Math.cos(angle) * 40,
            Math.max(8, sunElev * 45),
            this.camera.position.z - 15
        );

        // Smooth sky/fog/light color blending
        if (sunElev > 0.25) {
            const t = Math.min(1, (sunElev - 0.25) / 0.35);
            _skyWork.copy(_skySunset).lerp(_skyDay, t);
            _lightWork.copy(_sunColorSunset).lerp(_sunColorDay, t);
            this.sunLight.intensity = 1.0 + t * 0.25;
            this.hemiLight.intensity = 0.75 + t * 0.28;
        } else if (sunElev > -0.15) {
            const t = (sunElev + 0.15) / 0.4;
            _skyWork.copy(_skyNight).lerp(_skySunset, t);
            _lightWork.copy(_sunColorNight).lerp(_sunColorSunset, t);
            this.sunLight.intensity = 0.35 + t * 0.65;
            this.hemiLight.intensity = 0.32 + t * 0.43;
        } else {
            _skyWork.copy(_skyNight);
            _lightWork.copy(_sunColorNight);
            this.sunLight.intensity = 0.32;
            this.hemiLight.intensity = 0.28;
        }

        // Underwater tint overrides fog/background softly when eyes submerged
        if (this.gameState === 'playing' && this.player.headInWater) {
            this.scene.background.setHex(0x1f55a6);
            this.scene.fog.color.setHex(0x1f55a6);
            this.scene.fog.density = 0.12;
        } else {
            this.scene.background.copy(_skyWork);
            this.scene.fog.color.copy(_skyWork);
            this.scene.fog.density = this.settings.fogDensity;
        }
        this.sunLight.color.copy(_lightWork);

        // Gently drift clouds
        this.cloudsGroup.position.x = (this.cloudsGroup.position.x + delta * 0.9) % 40;
    }

    _updateBlockInteraction(delta) {
        this.placeCooldown = Math.max(0, this.placeCooldown - delta);
        this.camera.getWorldDirection(_rayDir);
        this.target = this.world.raycast(this.camera.position, _rayDir, 5.5);

        if (this.target) {
            this.selectionBox.visible = true;
            this.selectionBox.position.set(this.target.x, this.target.y, this.target.z);

            if (this.isBreaking) {
                const key = `${this.target.x},${this.target.y},${this.target.z}`;
                if (key !== this.breakKey) {
                    this.breakKey = key;
                    this.breakProgress = 0;
                }
                const info = BLOCK_INFO[this.target.type];
                if (info.hardness < Infinity) {
                    this.breakProgress += delta / Math.max(0.18, info.hardness);
                    const stage = Math.min(4, Math.floor(this.breakProgress * 5));
                    this.crackMesh.material = this.crackMaterials[stage];
                    this.crackMesh.position.set(this.target.x, this.target.y, this.target.z);
                    this.crackMesh.visible = true;

                    if (!this.isSwinging) this.triggerSwing();

                    if (this.breakProgress >= 1) {
                        const soundType = info.sound || 'dirt';
                        this.world.breakBlock(this.target.x, this.target.y, this.target.z, true);
                        this.sfx.breakBlock(soundType);
                        this.breakProgress = 0;
                        this.breakKey = null;
                        this.crackMesh.visible = false;
                        this.target = null;
                    }
                }
            } else {
                this.crackMesh.visible = false;
            }
        } else {
            this.selectionBox.visible = false;
            this.crackMesh.visible = false;
            this.breakProgress = 0;
            this.breakKey = null;
        }
    }

    _updateHand(delta) {
        const time = performance.now() * 0.002;
        if (this.isSwinging) {
            this.swingProgress += delta * 14;
            const s = Math.sin(Math.min(Math.PI, this.swingProgress));
            this.handMesh.position.set(0, -s * 0.14, -s * 0.18);
            this.handGroup.rotation.x = -s * 0.85;
            if (this.swingProgress >= Math.PI) {
                this.isSwinging = false;
                this.handMesh.position.set(0, 0, 0);
                this.handGroup.rotation.x = 0;
            }
        } else {
            const bob = this.player.bobAmount;
            this.handGroup.rotation.x = 0;
            this.handMesh.position.set(
                Math.sin(this.player.bobPhase) * 0.025 * bob,
                Math.sin(time * 1.1) * 0.012 + Math.abs(Math.cos(this.player.bobPhase)) * -0.028 * bob,
                0
            );
        }
    }

    _afterDraw(cb) {
        const gl = this.renderer.getContext();
        if (!gl || !gl.fenceSync) {
            this.frameId = window.setTimeout(cb, 80);
            return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
                this.frameId = window.setTimeout(poll, 5);
            } else {
                if (sync) gl.deleteSync(sync);
                this.frameId = window.setTimeout(cb, 80);
            }
        };
        this.frameId = window.setTimeout(poll, 5);
    }

    _loop() {
        const delta = Math.min(this.clock.getDelta(), 0.05);

        // FPS counter
        this.frameCount++;
        this.fpsTimer += delta;
        if (this.fpsTimer >= 0.5) {
            this.fps = Math.round(this.frameCount / this.fpsTimer);
            this.frameCount = 0;
            this.fpsTimer = 0;
        }

        const uw = document.getElementById('underwaterTint');
        if (uw) {
            uw.style.display = (this.gameState === 'playing' && this.player.headInWater) ? 'block' : 'none';
        }

        if (this.gameState === 'menu') {
            const t = performance.now() * 0.00018;
            this.camera.position.set(Math.sin(t) * 28, 16 + Math.sin(t * 1.7) * 2, Math.cos(t) * 28);
            this.camera.lookAt(0, 2, 0);
            this.handGroup.visible = false;
            this.selectionBox.visible = false;
            this._updateSky(delta);
        } else {
            this.handGroup.visible = this.gameState === 'playing';
            if (this.gameState === 'playing') {
                this.player.update(delta);
                this._updateBlockInteraction(delta);
                this._updateHand(delta);
                this.world.updateEntities(delta, this.camera.position, (id) => {
                    const ok = this.addItem(id, 1);
                    if (ok) this.sfx.pickup();
                    return ok;
                });
            }
            this._updateSky(delta);
        }

        if (this.uiCallbacks.onDebugTick) {
            this.uiCallbacks.onDebugTick({
                fps: this.fps,
                ...this.player.getDebugInfo(),
                target: this.target ? `${BLOCK_INFO[this.target.type].name} (${this.target.x},${this.target.y},${this.target.z})` : 'None',
                seed: this.world.seed
            });
        }

        this.renderer.render(this.scene, this.camera);

        if (isSoftwareGl) {
            this._afterDraw(() => this._loop());
        } else {
            this.frameId = requestAnimationFrame(() => this._loop());
        }
    }
}
