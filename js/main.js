import { Game, RECIPES } from './game.js';
import { BLOCK_INFO } from './world.js';

document.addEventListener('DOMContentLoaded', () => {
    const uiContainer = document.getElementById('uiContainer');
    const mainMenu = document.getElementById('mainMenu');
    const worldScreen = document.getElementById('worldScreen');
    const settingsScreen = document.getElementById('settingsScreen');
    const pauseScreen = document.getElementById('pauseScreen');
    const inventoryUI = document.getElementById('inventoryUI');
    const deathScreen = document.getElementById('deathScreen');
    const hud = document.getElementById('hud');
    const crosshair = document.getElementById('crosshair');
    const itemNameToast = document.getElementById('itemNameToast');
    const debugOverlay = document.getElementById('debugOverlay');
    const cursorGhost = document.getElementById('cursorGhost');

    // Buttons
    const playMenuButton = document.getElementById('playMenuButton');
    const settingsButton = document.getElementById('settingsButton');
    const settingsBackButton = document.getElementById('settingsBackButton');
    const pauseSettingsButton = document.getElementById('pauseSettingsButton');
    const createWorldButton = document.getElementById('createWorldButton');
    const newSeedButton = document.getElementById('newSeedButton');
    const backButton = document.getElementById('backButton');
    const resumeButton = document.getElementById('resumeButton');
    const pauseRegenButton = document.getElementById('pauseRegenButton');
    const quitToMenuButton = document.getElementById('quitToMenuButton');
    const closeInventoryButton = document.getElementById('closeInventoryButton');
    const respawnButton = document.getElementById('respawnButton');
    const worldSeedLabel = document.getElementById('worldSeedLabel');

    // Settings inputs
    const sensSlider = document.getElementById('sensSlider');
    const sensValue = document.getElementById('sensValue');
    const fovSlider = document.getElementById('fovSlider');
    const fovValue = document.getElementById('fovValue');
    const fogSlider = document.getElementById('fogSlider');
    const fogValue = document.getElementById('fogValue');
    const timeSelect = document.getElementById('timeSelect');
    const soundToggle = document.getElementById('soundToggle');

    // Grids
    const hotbarEl = document.getElementById('hotbar');
    const invHotbarEl = document.getElementById('invHotbarGrid');
    const invGridEl = document.getElementById('inventoryGrid');
    const craftGridEl = document.getElementById('craftGrid');
    const craftResultEl = document.getElementById('craftResultSlot');
    const recipeListEl = document.getElementById('recipeList');

    let hasStartedWorld = false;
    let settingsReturnTo = 'main';
    let showDebug = false;
    let toastTimer = null;

    function hideAllOverlays() {
        mainMenu.style.display = 'none';
        worldScreen.style.display = 'none';
        settingsScreen.style.display = 'none';
        pauseScreen.style.display = 'none';
        inventoryUI.style.display = 'none';
        deathScreen.style.display = 'none';
    }

    function showItemToast(slot) {
        if (!itemNameToast) return;
        if (!slot) {
            itemNameToast.classList.remove('visible');
            return;
        }
        const name = BLOCK_INFO[slot.id]?.name || '';
        itemNameToast.textContent = name;
        itemNameToast.classList.add('visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => itemNameToast.classList.remove('visible'), 1600);
    }

    function renderSlotContent(el, item) {
        el.innerHTML = '';
        if (!item) {
            el.title = '';
            return;
        }
        const iconUrl = game.world.icons[item.id];
        if (iconUrl) {
            const img = document.createElement('img');
            img.src = iconUrl;
            img.alt = BLOCK_INFO[item.id]?.name || '';
            img.className = 'slot-icon';
            img.draggable = false;
            el.appendChild(img);
        }
        if (item.count > 1) {
            const count = document.createElement('span');
            count.className = 'slot-count';
            count.textContent = String(item.count);
            el.appendChild(count);
        }
        el.title = BLOCK_INFO[item.id]?.name || '';
    }

    function renderCursorGhost() {
        if (!game.cursorItem || game.gameState !== 'inventory') {
            cursorGhost.style.display = 'none';
            return;
        }
        cursorGhost.style.display = 'flex';
        renderSlotContent(cursorGhost, game.cursorItem);
    }

    function renderInventoryAndHotbar() {
        // HUD Hotbar
        hotbarEl.querySelectorAll('.inv-slot').forEach((el, i) => {
            renderSlotContent(el, game.slots[i]);
            el.classList.toggle('active', i === game.selectedSlot);
        });

        // Inventory modal hotbar row (0..8)
        invHotbarEl.querySelectorAll('.inv-slot').forEach((el, i) => {
            renderSlotContent(el, game.slots[i]);
        });

        // Inventory modal bag (9..35)
        invGridEl.querySelectorAll('.inv-slot').forEach((el, i) => {
            renderSlotContent(el, game.slots[9 + i]);
        });

        // Crafting 2x2 grid
        craftGridEl.querySelectorAll('.inv-slot').forEach((el, i) => {
            renderSlotContent(el, game.craftSlots[i]);
        });

        // Craft result
        const recipe = game.getCraftResult();
        renderSlotContent(craftResultEl, recipe ? recipe.result : null);
        craftResultEl.classList.toggle('craft-ready', Boolean(recipe));

        renderCursorGhost();
    }

    function buildSlotElements() {
        // Main HUD hotbar (0..8)
        hotbarEl.innerHTML = '';
        for (let i = 0; i < 9; i++) {
            const slot = document.createElement('div');
            slot.className = i === 0 ? 'inv-slot active' : 'inv-slot';
            slot.dataset.slot = String(i);
            slot.addEventListener('mousedown', (e) => {
                e.stopPropagation();
                game.selectSlot(i);
            });
            hotbarEl.appendChild(slot);
        }

        // Inventory bag (9..35)
        invGridEl.innerHTML = '';
        for (let i = 0; i < 27; i++) {
            const slot = document.createElement('div');
            slot.className = 'inv-slot';
            const idx = 9 + i;
            slot.addEventListener('mousedown', (e) => {
                e.preventDefault();
                game.interactWithSlot('inv', idx, e.button === 2);
            });
            slot.addEventListener('contextmenu', (e) => e.preventDefault());
            invGridEl.appendChild(slot);
        }

        // Inventory hotbar mirror (0..8)
        invHotbarEl.innerHTML = '';
        for (let i = 0; i < 9; i++) {
            const slot = document.createElement('div');
            slot.className = 'inv-slot';
            slot.addEventListener('mousedown', (e) => {
                e.preventDefault();
                game.interactWithSlot('inv', i, e.button === 2);
            });
            slot.addEventListener('contextmenu', (e) => e.preventDefault());
            invHotbarEl.appendChild(slot);
        }

        // Crafting 2x2 grid
        craftGridEl.innerHTML = '';
        for (let i = 0; i < 4; i++) {
            const slot = document.createElement('div');
            slot.className = 'inv-slot';
            slot.addEventListener('mousedown', (e) => {
                e.preventDefault();
                game.interactWithSlot('craft', i, e.button === 2);
            });
            slot.addEventListener('contextmenu', (e) => e.preventDefault());
            craftGridEl.appendChild(slot);
        }

        craftResultEl.addEventListener('mousedown', (e) => {
            e.preventDefault();
            game.craftTakeResult();
        });
        craftResultEl.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    function buildRecipeList() {
        recipeListEl.innerHTML = '';
        for (const r of RECIPES) {
            const chip = document.createElement('div');
            chip.className = 'recipe-chip';
            const iconsHtml = r.preview.in
                .map(([id, cnt]) => `<img src="${game.world.icons[id]}" class="recipe-mini-icon" alt=""><span>×${cnt}</span>`)
                .join('<span>+</span>');
            const outIcon = `<img src="${game.world.icons[r.preview.out[0]]}" class="recipe-mini-icon" alt=""><span>×${r.preview.out[1]}</span>`;
            chip.innerHTML = `<span class="recipe-side">${iconsHtml}</span><span class="recipe-arrow">→</span><span class="recipe-side">${outIcon}</span>`;
            chip.title = r.label;
            recipeListEl.appendChild(chip);
        }
    }

    const game = new Game({
        onStateChange: (state) => {
            hideAllOverlays();
            if (state === 'playing') {
                uiContainer.style.display = 'none';
                hud.style.display = 'flex';
                crosshair.style.display = 'block';
                cursorGhost.style.display = 'none';
                showItemToast(game.slots[game.selectedSlot]);
            } else if (state === 'paused') {
                uiContainer.style.display = 'flex';
                pauseScreen.style.display = 'flex';
                hud.style.display = 'flex';
                crosshair.style.display = 'none';
                cursorGhost.style.display = 'none';
            } else if (state === 'inventory') {
                uiContainer.style.display = 'flex';
                inventoryUI.style.display = 'flex';
                hud.style.display = 'none';
                crosshair.style.display = 'none';
                renderInventoryAndHotbar();
            } else if (state === 'dead') {
                uiContainer.style.display = 'flex';
                deathScreen.style.display = 'flex';
                hud.style.display = 'none';
                crosshair.style.display = 'none';
                cursorGhost.style.display = 'none';
            } else {
                uiContainer.style.display = 'flex';
                mainMenu.style.display = 'flex';
                hud.style.display = 'none';
                crosshair.style.display = 'none';
                cursorGhost.style.display = 'none';
            }
        },
        onInventoryChange: () => {
            renderInventoryAndHotbar();
        },
        onSlotSelect: (idx) => {
            hotbarEl.querySelectorAll('.inv-slot').forEach((el, i) => {
                el.classList.toggle('active', i === idx);
            });
            showItemToast(game.slots[idx]);
        },
        onDebugTick: (info) => {
            if (!showDebug || !debugOverlay) return;
            debugOverlay.innerHTML =
                `Dreamcraft · ${info.fps} FPS · Seed ${info.seed}<br>` +
                `XYZ: ${info.x} / ${info.y} / ${info.z} · Speed: ${info.speed}<br>` +
                `Ground: ${info.grounded ? 'Yes' : 'No'} · Water: ${info.inWater ? 'Yes' : 'No'}<br>` +
                `Target: ${info.target}`;
        }
    });

    buildSlotElements();
    game.init();
    buildRecipeList();
    renderInventoryAndHotbar();
    if (worldSeedLabel) worldSeedLabel.textContent = `Seed ${game.world.seed} · Survival Mode`;

    // Track floating dragged item under mouse in inventory
    document.addEventListener('mousemove', (e) => {
        if (game.cursorItem && game.gameState === 'inventory') {
            cursorGhost.style.left = `${e.clientX}px`;
            cursorGhost.style.top = `${e.clientY}px`;
        }
    });

    // Menu navigation
    playMenuButton.addEventListener('click', () => {
        hideAllOverlays();
        worldScreen.style.display = 'flex';
        if (worldSeedLabel) worldSeedLabel.textContent = `Seed ${game.world.seed} · Survival Mode`;
    });

    backButton.addEventListener('click', () => {
        hideAllOverlays();
        mainMenu.style.display = 'flex';
    });

    createWorldButton.addEventListener('click', () => {
        hasStartedWorld = true;
        game.startNewGame(false);
    });

    newSeedButton.addEventListener('click', () => {
        hasStartedWorld = true;
        game.startNewGame(true);
        if (worldSeedLabel) worldSeedLabel.textContent = `Seed ${game.world.seed} · Survival Mode`;
    });

    settingsButton.addEventListener('click', () => {
        settingsReturnTo = 'main';
        hideAllOverlays();
        settingsScreen.style.display = 'flex';
    });

    pauseSettingsButton.addEventListener('click', () => {
        settingsReturnTo = 'pause';
        hideAllOverlays();
        settingsScreen.style.display = 'flex';
    });

    settingsBackButton.addEventListener('click', () => {
        hideAllOverlays();
        if (settingsReturnTo === 'pause') pauseScreen.style.display = 'flex';
        else mainMenu.style.display = 'flex';
    });

    resumeButton.addEventListener('click', () => {
        game.resumeGame();
    });

    pauseRegenButton.addEventListener('click', () => {
        game.startNewGame(true);
        if (worldSeedLabel) worldSeedLabel.textContent = `Seed ${game.world.seed} · Survival Mode`;
    });

    quitToMenuButton.addEventListener('click', () => {
        game.gameState = 'menu';
        game.player.enabled = false;
        game.player.resetInputs();
        hideAllOverlays();
        uiContainer.style.display = 'flex';
        mainMenu.style.display = 'flex';
        hud.style.display = 'none';
        crosshair.style.display = 'none';
        playMenuButton.textContent = hasStartedWorld ? 'Play' : 'Play';
    });

    closeInventoryButton.addEventListener('click', () => {
        game.returnCursorAndCloseInventory();
    });

    respawnButton.addEventListener('click', () => {
        game.respawn();
    });

    // Settings controls
    sensSlider.addEventListener('input', () => {
        const val = parseFloat(sensSlider.value);
        sensValue.textContent = `${val.toFixed(1)}×`;
        game.applySettings({ sensitivity: 0.0022 * val });
    });

    fovSlider.addEventListener('input', () => {
        const val = parseInt(fovSlider.value, 10);
        fovValue.textContent = `${val}°`;
        game.applySettings({ fov: val });
    });

    fogSlider.addEventListener('input', () => {
        const val = parseFloat(fogSlider.value);
        fogValue.textContent = val <= 0.011 ? 'Far' : (val <= 0.019 ? 'Normal' : 'Near');
        game.applySettings({ fogDensity: val });
    });

    timeSelect.addEventListener('change', () => {
        game.applySettings({ timeMode: timeSelect.value });
    });

    soundToggle.addEventListener('change', () => {
        game.applySettings({ muted: !soundToggle.checked });
    });

    // Global hotkeys (Inventory, Pause fallback, Debug F3)
    document.addEventListener('keydown', (e) => {
        if (e.code === 'KeyE') {
            if (game.gameState === 'playing') {
                game.openInventory();
            } else if (game.gameState === 'inventory') {
                game.returnCursorAndCloseInventory();
            }
        } else if (e.code === 'Escape') {
            if (game.gameState === 'inventory') {
                game.returnCursorAndCloseInventory();
            } else if (game.gameState === 'playing') {
                game.pauseGame();
            } else if (game.gameState === 'paused') {
                game.resumeGame();
            }
        } else if (e.code === 'F3') {
            e.preventDefault();
            showDebug = !showDebug;
            debugOverlay.style.display = showDebug ? 'block' : 'none';
        }
    });
});
