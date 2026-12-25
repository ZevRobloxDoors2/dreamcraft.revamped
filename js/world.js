import * as THREE from 'three';

// Block ID registry (Uint8Array friendly)
export const BLOCK = {
    AIR: 0,
    GRASS: 1,
    DIRT: 2,
    STONE: 3,
    COBBLESTONE: 4,
    COAL_ORE: 5,
    IRON_ORE: 6,
    GOLD_ORE: 7,
    DIAMOND_ORE: 8,
    OAK_LOG: 9,
    OAK_LEAVES: 10,
    OAK_PLANKS: 11,
    SAND: 12,
    BEDROCK: 13,
    WATER: 14,
    GLASS: 15,
    BRICKS: 16
};

export const BLOCK_INFO = {
    [BLOCK.AIR]:         { name: 'Air',         solid: false, transparent: true,  hardness: 0,   drop: 0,                 sound: 'dirt'  },
    [BLOCK.GRASS]:       { name: 'Grass Block', solid: true,  transparent: false, hardness: 0.6, drop: BLOCK.DIRT,        sound: 'grass' },
    [BLOCK.DIRT]:        { name: 'Dirt',        solid: true,  transparent: false, hardness: 0.5, drop: BLOCK.DIRT,        sound: 'dirt'  },
    [BLOCK.STONE]:       { name: 'Stone',       solid: true,  transparent: false, hardness: 1.5, drop: BLOCK.COBBLESTONE, sound: 'stone' },
    [BLOCK.COBBLESTONE]: { name: 'Cobblestone', solid: true,  transparent: false, hardness: 1.8, drop: BLOCK.COBBLESTONE, sound: 'stone' },
    [BLOCK.COAL_ORE]:    { name: 'Coal Ore',    solid: true,  transparent: false, hardness: 1.9, drop: BLOCK.COAL_ORE,    sound: 'stone' },
    [BLOCK.IRON_ORE]:    { name: 'Iron Ore',    solid: true,  transparent: false, hardness: 2.2, drop: BLOCK.IRON_ORE,    sound: 'stone' },
    [BLOCK.GOLD_ORE]:    { name: 'Gold Ore',    solid: true,  transparent: false, hardness: 2.4, drop: BLOCK.GOLD_ORE,    sound: 'stone' },
    [BLOCK.DIAMOND_ORE]: { name: 'Diamond Ore', solid: true,  transparent: false, hardness: 2.8, drop: BLOCK.DIAMOND_ORE, sound: 'stone' },
    [BLOCK.OAK_LOG]:     { name: 'Oak Log',     solid: true,  transparent: false, hardness: 1.2, drop: BLOCK.OAK_LOG,     sound: 'wood'  },
    [BLOCK.OAK_LEAVES]:  { name: 'Oak Leaves',  solid: true,  transparent: true,  hardness: 0.25,drop: BLOCK.OAK_LEAVES,  sound: 'grass' },
    [BLOCK.OAK_PLANKS]:  { name: 'Oak Planks',  solid: true,  transparent: false, hardness: 1.0, drop: BLOCK.OAK_PLANKS,  sound: 'wood'  },
    [BLOCK.SAND]:        { name: 'Sand',        solid: true,  transparent: false, hardness: 0.45,drop: BLOCK.SAND,        sound: 'sand'  },
    [BLOCK.BEDROCK]:     { name: 'Bedrock',     solid: true,  transparent: false, hardness: Infinity, drop: 0,          sound: 'stone' },
    [BLOCK.WATER]:       { name: 'Water',       solid: false, transparent: true,  hardness: 0,   drop: 0,                 sound: 'water', liquid: true },
    [BLOCK.GLASS]:       { name: 'Glass',       solid: true,  transparent: true,  hardness: 0.35,drop: BLOCK.GLASS,       sound: 'glass' },
    [BLOCK.BRICKS]:      { name: 'Bricks',      solid: true,  transparent: false, hardness: 1.8, drop: BLOCK.BRICKS,      sound: 'stone' }
};

// Deterministic seeded PRNG (Mulberry32)
function createRng(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function hash2D(ix, iz, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
    h = (h ^ (h >>> 13)) | 0;
    h = Math.imul(h, 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t) {
    return t * t * (3 - 2 * t);
}

function valueNoise2D(x, z, seed) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smoothstep(x - ix);
    const fz = smoothstep(z - iz);
    const a = hash2D(ix, iz, seed);
    const b = hash2D(ix + 1, iz, seed);
    const c = hash2D(ix, iz + 1, seed);
    const d = hash2D(ix + 1, iz + 1, seed);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

function fbm2D(x, z, seed, octaves = 3) {
    let value = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
        value += valueNoise2D(x * freq, z * freq, seed + i * 101) * amp;
        norm += amp;
        amp *= 0.5;
        freq *= 2;
    }
    return value / norm;
}

// Procedural 16x16 pixel-art texture generator (zero watermarks, seamless tiling)
function makeCanvas(w = 16, h = 16) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
}

function shadeHex(hex, factor) {
    const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 255) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 255) * factor)));
    const b = Math.min(255, Math.max(0, Math.round((hex & 255) * factor)));
    return `rgb(${r},${g},${b})`;
}

function drawNoiseTile(ctx, rng, palette, w = 16, h = 16) {
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
            ctx.fillRect(x, y, 1, 1);
        }
    }
}

export function createPixelTextures(maxAnisotropy = 4) {
    const canvases = {};
    const textures = {};
    const icons = {};

    const register = (key, canvas, opts = {}) => {
        canvases[key] = canvas;
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = opts.mipmap ? THREE.NearestMipmapLinearFilter : THREE.NearestFilter;
        tex.generateMipmaps = Boolean(opts.mipmap);
        tex.anisotropy = Math.min(4, maxAnisotropy);
        tex.needsUpdate = true;
        textures[key] = tex;
        return tex;
    };

    // Dirt
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(101);
        drawNoiseTile(ctx, rng, ['#866043', '#7a5539', '#6d4b31', '#8f694b', '#5e3f28', '#987254']);
        // Tiny pebbles
        for (let i = 0; i < 6; i++) {
            ctx.fillStyle = rng() > 0.5 ? '#757575' : '#4a311f';
            ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
        }
        register('dirt', c);
    }

    // Grass top
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(202);
        drawNoiseTile(ctx, rng, ['#5ea832', '#529a2b', '#6cb63a', '#4b8d26', '#74bf40', '#58a12f']);
        for (let i = 0; i < 14; i++) {
            ctx.fillStyle = rng() > 0.5 ? '#82cc49' : '#407c1f';
            ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 2);
        }
        register('grass_top', c);
    }

    // Grass side (layered lush green overhang on dirt)
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        ctx.drawImage(canvases.dirt, 0, 0);
        const rng = createRng(303);
        const greens = ['#5ea832', '#6cb63a', '#529a2b', '#74bf40', '#488824'];
        for (let x = 0; x < 16; x++) {
            const drop = 2 + Math.floor(rng() * 3) + (x % 3 === 0 ? 1 : 0);
            for (let y = 0; y < drop; y++) {
                ctx.fillStyle = y === drop - 1 ? '#3f791f' : greens[Math.floor(rng() * greens.length)];
                ctx.fillRect(x, y, 1, 1);
            }
            // Subtle shadow line under overhang
            if (drop < 16) {
                ctx.fillStyle = 'rgba(0,0,0,0.22)';
                ctx.fillRect(x, drop, 1, 1);
            }
        }
        register('grass_side', c);
    }

    // Stone
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(404);
        drawNoiseTile(ctx, rng, ['#828282', '#7a7a7a', '#8c8c8c', '#727272', '#949494', '#6c6c6c']);
        // Subtle horizontal strata cracks
        for (let i = 0; i < 6; i++) {
            const y = Math.floor(rng() * 16);
            const x = Math.floor(rng() * 12);
            const len = 2 + Math.floor(rng() * 4);
            ctx.fillStyle = rng() > 0.4 ? '#636363' : '#9c9c9c';
            ctx.fillRect(x, y, len, 1);
        }
        register('stone', c);
    }

    // Cobblestone
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(505);
        ctx.fillStyle = '#4e4e4e';
        ctx.fillRect(0, 0, 16, 16);
        const stones = [
            [1,1,6,4],[8,1,7,5],[1,6,4,4],[6,6,5,4],[12,7,3,4],
            [1,11,6,4],[8,11,7,4]
        ];
        const shades = ['#8d8d8d', '#7f7f7f', '#9a9a9a', '#737373'];
        for (const [x, y, w, h] of stones) {
            const base = shades[Math.floor(rng() * shades.length)];
            ctx.fillStyle = base;
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = '#b0b0b0';
            ctx.fillRect(x, y, w - 1, 1);
            ctx.fillStyle = '#5f5f5f';
            ctx.fillRect(x, y + h - 1, w, 1);
        }
        register('cobblestone', c);
    }

    // Ores
    const makeOre = (key, seed, veins, mainColor, highlightColor) => {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        ctx.drawImage(canvases.stone, 0, 0);
        const rng = createRng(seed);
        for (const [vx, vy] of veins) {
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.fillRect(vx, vy + 1, 2, 2);
            ctx.fillStyle = mainColor;
            ctx.fillRect(vx, vy, 2, 2);
            ctx.fillStyle = highlightColor;
            ctx.fillRect(vx, vy, 1, 1);
            if (rng() > 0.4 && vx + 2 < 16) {
                ctx.fillStyle = mainColor;
                ctx.fillRect(vx + 2, vy + (rng() > 0.5 ? 1 : 0), 1, 1);
            }
        }
        register(key, c);
    };
    makeOre('coal_ore',    601, [[2,3],[9,2],[5,8],[12,6],[3,12],[10,11]], '#2b2b2b', '#484848');
    makeOre('iron_ore',    602, [[3,2],[10,4],[2,9],[7,7],[11,11],[5,13]], '#c8a388', '#ecd1b9');
    makeOre('gold_ore',    603, [[2,4],[9,3],[5,9],[12,8],[3,12],[10,12]], '#e6be2e', '#fff08a');
    makeOre('diamond_ore', 604, [[3,3],[10,2],[6,8],[12,7],[2,12],[9,12]], '#35d5df', '#aefcff');

    // Oak Log Side
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(707);
        const bark = ['#6f5233', '#62472b', '#563e24', '#7a5c3b', '#4c351e'];
        for (let x = 0; x < 16; x++) {
            const stripe = bark[x % bark.length];
            for (let y = 0; y < 16; y++) {
                ctx.fillStyle = rng() > 0.25 ? stripe : bark[Math.floor(rng() * bark.length)];
                ctx.fillRect(x, y, 1, 1);
            }
        }
        register('oak_log_side', c);
    }

    // Oak Log Top
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#5f4529';
        ctx.fillRect(0, 0, 16, 16);
        ctx.fillStyle = '#b48f5c';
        ctx.fillRect(1, 1, 14, 14);
        ctx.fillStyle = '#9c7849';
        ctx.fillRect(2, 2, 12, 12);
        ctx.fillStyle = '#b99664';
        ctx.fillRect(3, 3, 10, 10);
        ctx.fillStyle = '#936e40';
        ctx.fillRect(5, 5, 6, 6);
        ctx.fillStyle = '#b89462';
        ctx.fillRect(6, 6, 4, 4);
        ctx.fillStyle = '#856235';
        ctx.fillRect(7, 7, 2, 2);
        register('oak_log_top', c);
    }

    // Oak Planks
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(808);
        const woods = ['#bc945a', '#b0874f', '#c69e63', '#a37b45'];
        for (let p = 0; p < 4; p++) {
            const py = p * 4;
            for (let y = py; y < py + 4; y++) {
                for (let x = 0; x < 16; x++) {
                    if (y === py + 3) ctx.fillStyle = '#73532c';
                    else if (y === py) ctx.fillStyle = rng() > 0.3 ? '#d0a96e' : '#bc945a';
                    else ctx.fillStyle = woods[Math.floor(rng() * woods.length)];
                    ctx.fillRect(x, y, 1, 1);
                }
            }
            const seam = (p * 7 + 3) % 14 + 1;
            ctx.fillStyle = '#73532c';
            ctx.fillRect(seam, py, 1, 4);
        }
        register('oak_planks', c);
    }

    // Oak Leaves (alpha cutout)
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(909);
        const greens = ['#3f8c26', '#33761e', '#4fa430', '#2b6618', '#5cb23a'];
        ctx.clearRect(0, 0, 16, 16);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                if (rng() > 0.16) {
                    ctx.fillStyle = greens[Math.floor(rng() * greens.length)];
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
        register('oak_leaves', c);
    }

    // Sand
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(1010);
        drawNoiseTile(ctx, rng, ['#e2d29d', '#dbc98e', '#e9dbab', '#d1bd80', '#efe2b6']);
        for (let i = 0; i < 12; i++) {
            ctx.fillStyle = '#c4ae6e';
            ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
        }
        register('sand', c);
    }

    // Bedrock
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(1111);
        drawNoiseTile(ctx, rng, ['#1b1b1b', '#333333', '#4b4b4b', '#626262', '#262626', '#0f0f0f']);
        register('bedrock', c);
    }

    // Water
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(1212);
        drawNoiseTile(ctx, rng, ['#2d7be5', '#3687ef', '#276fd1', '#4595f5', '#3180e8']);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(2, 3, 5, 1);
        ctx.fillRect(9, 8, 5, 1);
        ctx.fillRect(1, 13, 6, 1);
        register('water', c);
    }

    // Glass (crisp framed translucent block)
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 16, 16);
        ctx.fillStyle = 'rgba(195, 238, 255, 0.22)';
        ctx.fillRect(1, 1, 14, 14);
        ctx.fillStyle = '#b9e8fa';
        ctx.fillRect(0, 0, 16, 1);
        ctx.fillRect(0, 15, 16, 1);
        ctx.fillRect(0, 0, 1, 16);
        ctx.fillRect(15, 0, 1, 16);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(2, 2, 2, 1);
        ctx.fillRect(2, 3, 1, 1);
        ctx.fillRect(11, 11, 2, 1);
        ctx.fillRect(12, 10, 1, 1);
        register('glass', c);
    }

    // Bricks
    {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(1313);
        ctx.fillStyle = '#b4b1aa'; // mortar
        ctx.fillRect(0, 0, 16, 16);
        const reds = ['#9e4635', '#8f3c2d', '#ae513f', '#a44a38'];
        for (let row = 0; row < 4; row++) {
            const y = row * 4;
            const offset = (row % 2) * 4;
            for (let b = -1; b < 3; b++) {
                const bx = b * 8 + offset;
                ctx.fillStyle = reds[Math.floor(rng() * reds.length)];
                ctx.fillRect(bx, y, 7, 3);
                ctx.fillStyle = 'rgba(255,255,255,0.12)';
                ctx.fillRect(bx, y, 7, 1);
            }
        }
        register('bricks', c);
    }

    // Cracking overlay frames (5 stages)
    const crackTextures = [];
    for (let stage = 0; stage < 5; stage++) {
        const c = makeCanvas();
        const ctx = c.getContext('2d');
        const rng = createRng(2000 + stage);
        ctx.clearRect(0, 0, 16, 16);
        ctx.fillStyle = `rgba(0, 0, 0, ${0.42 + stage * 0.1})`;
        const count = (stage + 1) * 9;
        let x = 8, y = 8;
        for (let i = 0; i < count; i++) {
            ctx.fillRect(x, y, 1, 1);
            if (rng() < 0.25) { x = 8 + Math.floor((rng() - 0.5) * 4); y = 8 + Math.floor((rng() - 0.5) * 4); }
            else {
                x = Math.min(15, Math.max(0, x + Math.floor(rng() * 3) - 1));
                y = Math.min(15, Math.max(0, y + Math.floor(rng() * 3) - 1));
            }
        }
        const tex = new THREE.CanvasTexture(c);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.colorSpace = THREE.SRGBColorSpace;
        crackTextures.push(tex);
    }

    // Generate crisp isometric-like data URLs for hotbar & inventory icons
    const blockFaceKey = {
        [BLOCK.GRASS]:       { top: 'grass_top', side: 'grass_side' },
        [BLOCK.DIRT]:        { top: 'dirt', side: 'dirt' },
        [BLOCK.STONE]:       { top: 'stone', side: 'stone' },
        [BLOCK.COBBLESTONE]: { top: 'cobblestone', side: 'cobblestone' },
        [BLOCK.COAL_ORE]:    { top: 'coal_ore', side: 'coal_ore' },
        [BLOCK.IRON_ORE]:    { top: 'iron_ore', side: 'iron_ore' },
        [BLOCK.GOLD_ORE]:    { top: 'gold_ore', side: 'gold_ore' },
        [BLOCK.DIAMOND_ORE]: { top: 'diamond_ore', side: 'diamond_ore' },
        [BLOCK.OAK_LOG]:     { top: 'oak_log_top', side: 'oak_log_side' },
        [BLOCK.OAK_LEAVES]:  { top: 'oak_leaves', side: 'oak_leaves' },
        [BLOCK.OAK_PLANKS]:  { top: 'oak_planks', side: 'oak_planks' },
        [BLOCK.SAND]:        { top: 'sand', side: 'sand' },
        [BLOCK.BEDROCK]:     { top: 'bedrock', side: 'bedrock' },
        [BLOCK.GLASS]:       { top: 'glass', side: 'glass' },
        [BLOCK.BRICKS]:      { top: 'bricks', side: 'bricks' }
    };

    for (const [idStr, keys] of Object.entries(blockFaceKey)) {
        const iconCanvas = makeCanvas(32, 32);
        const ctx = iconCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        const topImg = canvases[keys.top];
        const sideImg = canvases[keys.side];
        if (!sideImg) continue;

        // Top face (diamond)
        ctx.save();
        ctx.translate(16, 3);
        ctx.transform(0.86, 0.43, -0.86, 0.43, 0, 0);
        ctx.drawImage(topImg, 0, 0, 14, 14);
        ctx.restore();

        // Left face
        ctx.save();
        ctx.translate(4, 9);
        ctx.transform(0.86, 0.43, 0, 0.96, 0, 0);
        ctx.drawImage(sideImg, 0, 0, 14, 15);
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fillRect(0, 0, 14, 15);
        ctx.restore();

        // Right face
        ctx.save();
        ctx.translate(16, 15);
        ctx.transform(0.86, -0.43, 0, 0.96, 0, 0);
        ctx.drawImage(sideImg, 0, 0, 14, 15);
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(0, 0, 14, 15);
        ctx.restore();

        icons[idStr] = iconCanvas.toDataURL('image/png');
    }

    // Crisp pixel-art Heart icons (full, half, empty)
    const makeHeart = (mode) => {
        const c = makeCanvas(9, 9);
        const ctx = c.getContext('2d');
        const grid = [
            '.BB...BB.',
            'BRRB.BRRB',
            'BRWRBRRRB',
            'BRRRRRRRB',
            'BRRRRRRRB',
            '.BRRRRRB.',
            '..BRRRB..',
            '...BRB...',
            '....B....'
        ];
        for (let y = 0; y < 9; y++) {
            for (let x = 0; x < 9; x++) {
                const ch = grid[y][x];
                if (ch === '.') continue;
                if (ch === 'B') ctx.fillStyle = '#1d0d0d';
                else if (mode === 'empty') ctx.fillStyle = '#3c3c3c';
                else if (mode === 'half' && x >= 5) ctx.fillStyle = '#3c3c3c';
                else if (ch === 'W') ctx.fillStyle = '#ff9a9a';
                else ctx.fillStyle = y >= 5 ? '#b31212' : '#e52424';
                ctx.fillRect(x, y, 1, 1);
            }
        }
        return c.toDataURL('image/png');
    };

    const hearts = {
        full: makeHeart('full'),
        half: makeHeart('half'),
        empty: makeHeart('empty')
    };

    return {
        textures,
        canvases,
        crackTextures,
        icons,
        hearts,
        dirtTileDataUrl: canvases.dirt.toDataURL('image/png'),
        blockFaceKey,
        shadeHex
    };
}

// Face definitions for unit cube centered at (x, y, z) spanning [x-0.5, x+0.5]
// Each vertex has local position, uv, neighbor offset, and AO corner sampling vectors
const FACES = [
    { // +Y (top)
        dir: [0, 1, 0],
        shade: 1.0,
        role: 'top',
        corners: [
            { pos: [-0.5,  0.5,  0.5], uv: [0, 0], ao: [[-1, 1, 0], [0, 1,  1], [-1, 1,  1]] },
            { pos: [ 0.5,  0.5,  0.5], uv: [1, 0], ao: [[ 1, 1, 0], [0, 1,  1], [ 1, 1,  1]] },
            { pos: [ 0.5,  0.5, -0.5], uv: [1, 1], ao: [[ 1, 1, 0], [0, 1, -1], [ 1, 1, -1]] },
            { pos: [-0.5,  0.5, -0.5], uv: [0, 1], ao: [[-1, 1, 0], [0, 1, -1], [-1, 1, -1]] }
        ]
    },
    { // -Y (bottom)
        dir: [0, -1, 0],
        shade: 0.54,
        role: 'bottom',
        corners: [
            { pos: [-0.5, -0.5, -0.5], uv: [0, 0], ao: [[-1,-1, 0], [0,-1, -1], [-1,-1, -1]] },
            { pos: [ 0.5, -0.5, -0.5], uv: [1, 0], ao: [[ 1,-1, 0], [0,-1, -1], [ 1,-1, -1]] },
            { pos: [ 0.5, -0.5,  0.5], uv: [1, 1], ao: [[ 1,-1, 0], [0,-1,  1], [ 1,-1,  1]] },
            { pos: [-0.5, -0.5,  0.5], uv: [0, 1], ao: [[-1,-1, 0], [0,-1,  1], [-1,-1,  1]] }
        ]
    },
    { // +Z (front / south)
        dir: [0, 0, 1],
        shade: 0.86,
        role: 'side',
        corners: [
            { pos: [-0.5, -0.5,  0.5], uv: [0, 0], ao: [[-1, 0, 1], [0,-1, 1], [-1,-1, 1]] },
            { pos: [ 0.5, -0.5,  0.5], uv: [1, 0], ao: [[ 1, 0, 1], [0,-1, 1], [ 1,-1, 1]] },
            { pos: [ 0.5,  0.5,  0.5], uv: [1, 1], ao: [[ 1, 0, 1], [0, 1, 1], [ 1, 1, 1]] },
            { pos: [-0.5,  0.5,  0.5], uv: [0, 1], ao: [[-1, 0, 1], [0, 1, 1], [-1, 1, 1]] }
        ]
    },
    { // -Z (back / north)
        dir: [0, 0, -1],
        shade: 0.82,
        role: 'side',
        corners: [
            { pos: [ 0.5, -0.5, -0.5], uv: [0, 0], ao: [[ 1, 0,-1], [0,-1,-1], [ 1,-1,-1]] },
            { pos: [-0.5, -0.5, -0.5], uv: [1, 0], ao: [[-1, 0,-1], [0,-1,-1], [-1,-1,-1]] },
            { pos: [-0.5,  0.5, -0.5], uv: [1, 1], ao: [[-1, 0,-1], [0, 1,-1], [-1, 1,-1]] },
            { pos: [ 0.5,  0.5, -0.5], uv: [0, 1], ao: [[ 1, 0,-1], [0, 1,-1], [ 1, 1,-1]] }
        ]
    },
    { // +X (east)
        dir: [1, 0, 0],
        shade: 0.72,
        role: 'side',
        corners: [
            { pos: [ 0.5, -0.5,  0.5], uv: [0, 0], ao: [[ 1, 0, 1], [1,-1, 0], [1,-1, 1]] },
            { pos: [ 0.5, -0.5, -0.5], uv: [1, 0], ao: [[ 1, 0,-1], [1,-1, 0], [1,-1,-1]] },
            { pos: [ 0.5,  0.5, -0.5], uv: [1, 1], ao: [[ 1, 0,-1], [1, 1, 0], [1, 1,-1]] },
            { pos: [ 0.5,  0.5,  0.5], uv: [0, 1], ao: [[ 1, 0, 1], [1, 1, 0], [1, 1, 1]] }
        ]
    },
    { // -X (west)
        dir: [-1, 0, 0],
        shade: 0.76,
        role: 'side',
        corners: [
            { pos: [-0.5, -0.5, -0.5], uv: [0, 0], ao: [[-1, 0,-1], [-1,-1, 0], [-1,-1,-1]] },
            { pos: [-0.5, -0.5,  0.5], uv: [1, 0], ao: [[-1, 0, 1], [-1,-1, 0], [-1,-1, 1]] },
            { pos: [-0.5,  0.5,  0.5], uv: [1, 1], ao: [[-1, 0, 1], [-1, 1, 0], [-1, 1, 1]] },
            { pos: [-0.5,  0.5, -0.5], uv: [0, 1], ao: [[-1, 0,-1], [-1, 1, 0], [-1, 1,-1]] }
        ]
    }
];

const AO_CURVE = [1.0, 0.80, 0.64, 0.48];

export class World {
    constructor(scene, maxAnisotropy = 4) {
        this.scene = scene;
        this.sizeX = 56;
        this.sizeZ = 56;
        this.minX = -28;
        this.maxX = 27;
        this.minZ = -28;
        this.maxZ = 27;
        this.minY = -12;
        this.maxY = 24;
        this.sizeY = this.maxY - this.minY + 1;
        this.waterLevel = 0;
        this.seed = Math.floor(Math.random() * 999999);

        this.voxels = new Uint8Array(this.sizeX * this.sizeY * this.sizeZ);
        this.meshGroup = new THREE.Group();
        this.scene.add(this.meshGroup);

        this.droppedItems = [];
        this.particles = [];
        this.dirty = false;

        this.assets = createPixelTextures(maxAnisotropy);
        this.icons = this.assets.icons;
        this.hearts = this.assets.hearts;
        this.crackTextures = this.assets.crackTextures;

        // Materials per texture key (for face-culled terrain & hand/particles)
        this.materials = this._createMaterials();
        this.unitBoxGeom = new THREE.BoxGeometry(1, 1, 1);
        this.particleGeom = new THREE.BoxGeometry(0.18, 0.18, 0.18);
        this.dropGeom = new THREE.BoxGeometry(0.28, 0.28, 0.28);

        // Pre-built per-block materials array for held items & dropped cubes
        this.blockCubeMaterials = this._createBlockCubeMaterials();
    }

    _createMaterials() {
        const t = this.assets.textures;
        const makeTerrainMat = (tex, extra = {}) => new THREE.MeshLambertMaterial({
            map: tex,
            vertexColors: true,
            ...extra
        });
        return {
            dirt: makeTerrainMat(t.dirt),
            grass_top: makeTerrainMat(t.grass_top),
            grass_side: makeTerrainMat(t.grass_side),
            stone: makeTerrainMat(t.stone),
            cobblestone: makeTerrainMat(t.cobblestone),
            coal_ore: makeTerrainMat(t.coal_ore),
            iron_ore: makeTerrainMat(t.iron_ore),
            gold_ore: makeTerrainMat(t.gold_ore),
            diamond_ore: makeTerrainMat(t.diamond_ore),
            oak_log_side: makeTerrainMat(t.oak_log_side),
            oak_log_top: makeTerrainMat(t.oak_log_top),
            oak_planks: makeTerrainMat(t.oak_planks),
            oak_leaves: makeTerrainMat(t.oak_leaves, {
                alphaTest: 0.45,
                side: THREE.DoubleSide
            }),
            sand: makeTerrainMat(t.sand),
            bedrock: makeTerrainMat(t.bedrock),
            bricks: makeTerrainMat(t.bricks),
            glass: makeTerrainMat(t.glass, {
                transparent: true,
                opacity: 0.85,
                depthWrite: false
            }),
            water: new THREE.MeshLambertMaterial({
                map: t.water,
                vertexColors: true,
                transparent: true,
                opacity: 0.68,
                depthWrite: false,
                side: THREE.DoubleSide
            })
        };
    }

    _createBlockCubeMaterials() {
        const t = this.assets.textures;
        const m = (tex, extra = {}) => new THREE.MeshLambertMaterial({ map: tex, ...extra });
        const six = (top, side, bottom = side, extra = {}) => {
            const tm = m(t[top], extra);
            const sm = m(t[side], extra);
            const bm = bottom === top ? tm : (bottom === side ? sm : m(t[bottom], extra));
            // BoxGeometry order: +x, -x, +y, -y, +z, -z
            return [sm, sm, tm, bm, sm, sm];
        };
        return {
            [BLOCK.GRASS]:       six('grass_top', 'grass_side', 'dirt'),
            [BLOCK.DIRT]:        m(t.dirt),
            [BLOCK.STONE]:       m(t.stone),
            [BLOCK.COBBLESTONE]: m(t.cobblestone),
            [BLOCK.COAL_ORE]:    m(t.coal_ore),
            [BLOCK.IRON_ORE]:    m(t.iron_ore),
            [BLOCK.GOLD_ORE]:    m(t.gold_ore),
            [BLOCK.DIAMOND_ORE]: m(t.diamond_ore),
            [BLOCK.OAK_LOG]:     six('oak_log_top', 'oak_log_side', 'oak_log_top'),
            [BLOCK.OAK_LEAVES]:  m(t.oak_leaves, { alphaTest: 0.45, side: THREE.DoubleSide }),
            [BLOCK.OAK_PLANKS]:  m(t.oak_planks),
            [BLOCK.SAND]:        m(t.sand),
            [BLOCK.BEDROCK]:     m(t.bedrock),
            [BLOCK.GLASS]:       m(t.glass, { transparent: true, opacity: 0.85 }),
            [BLOCK.BRICKS]:      m(t.bricks)
        };
    }

    _texKeyForFace(blockId, role) {
        switch (blockId) {
            case BLOCK.GRASS:
                if (role === 'top') return 'grass_top';
                if (role === 'bottom') return 'dirt';
                return 'grass_side';
            case BLOCK.OAK_LOG:
                return (role === 'top' || role === 'bottom') ? 'oak_log_top' : 'oak_log_side';
            case BLOCK.DIRT: return 'dirt';
            case BLOCK.STONE: return 'stone';
            case BLOCK.COBBLESTONE: return 'cobblestone';
            case BLOCK.COAL_ORE: return 'coal_ore';
            case BLOCK.IRON_ORE: return 'iron_ore';
            case BLOCK.GOLD_ORE: return 'gold_ore';
            case BLOCK.DIAMOND_ORE: return 'diamond_ore';
            case BLOCK.OAK_LEAVES: return 'oak_leaves';
            case BLOCK.OAK_PLANKS: return 'oak_planks';
            case BLOCK.SAND: return 'sand';
            case BLOCK.BEDROCK: return 'bedrock';
            case BLOCK.WATER: return 'water';
            case BLOCK.GLASS: return 'glass';
            case BLOCK.BRICKS: return 'bricks';
            default: return 'dirt';
        }
    }

    inBounds(x, y, z) {
        return x >= this.minX && x <= this.maxX &&
               y >= this.minY && y <= this.maxY &&
               z >= this.minZ && z <= this.maxZ;
    }

    _index(x, y, z) {
        const ix = x - this.minX;
        const iy = y - this.minY;
        const iz = z - this.minZ;
        return ix + this.sizeX * (iz + this.sizeZ * iy);
    }

    getBlock(x, y, z) {
        const bx = Math.round(x);
        const by = Math.round(y);
        const bz = Math.round(z);
        if (!this.inBounds(bx, by, bz)) return BLOCK.AIR;
        return this.voxels[this._index(bx, by, bz)];
    }

    setBlockRaw(x, y, z, id) {
        if (!this.inBounds(x, y, z)) return;
        this.voxels[this._index(x, y, z)] = id;
    }

    isSolid(x, y, z) {
        const id = this.getBlock(x, y, z);
        return Boolean(BLOCK_INFO[id]?.solid);
    }

    isWater(x, y, z) {
        return this.getBlock(x, y, z) === BLOCK.WATER;
    }

    isTargetable(x, y, z) {
        const id = this.getBlock(x, y, z);
        return id !== BLOCK.AIR && id !== BLOCK.WATER;
    }

    isOpaqueForCulling(id) {
        if (id === BLOCK.AIR) return false;
        return !BLOCK_INFO[id]?.transparent;
    }

    getSurfaceY(x, z) {
        const bx = Math.max(this.minX, Math.min(this.maxX, Math.round(x)));
        const bz = Math.max(this.minZ, Math.min(this.maxZ, Math.round(z)));
        for (let y = this.maxY; y >= this.minY; y--) {
            const id = this.voxels[this._index(bx, y, bz)];
            if (BLOCK_INFO[id]?.solid) return y;
        }
        return this.waterLevel;
    }

    generate(seed = null) {
        this.seed = seed !== null ? seed : Math.floor(Math.random() * 999999);
        this.voxels.fill(BLOCK.AIR);
        this.clearEntities();

        const rng = createRng(this.seed);

        // Pass 1: Terrain heightmap, beaches, water, stone, ores, bedrock
        for (let x = this.minX; x <= this.maxX; x++) {
            for (let z = this.minZ; z <= this.maxZ; z++) {
                const distFromCenter = Math.hypot(x, z);
                const hill = fbm2D(x * 0.055, z * 0.055, this.seed, 3);
                const detail = fbm2D(x * 0.14, z * 0.14, this.seed + 77, 2);
                const basin = Math.sin(x * 0.09 + 1.2) * Math.cos(z * 0.09 - 0.8);

                let surfaceY = Math.round((hill - 0.42) * 14 + (detail - 0.5) * 4 + basin * 1.8);
                // Raise perimeter gently into natural rocky hills
                if (distFromCenter > 21) {
                    surfaceY += Math.round((distFromCenter - 21) * 0.45);
                }
                surfaceY = Math.max(-3, Math.min(13, surfaceY));

                for (let y = this.minY; y <= surfaceY; y++) {
                    if (y === this.minY) {
                        this.setBlockRaw(x, y, z, BLOCK.BEDROCK);
                    } else if (y === surfaceY) {
                        if (surfaceY <= this.waterLevel + 1) {
                            this.setBlockRaw(x, y, z, BLOCK.SAND);
                        } else if (surfaceY >= 10) {
                            this.setBlockRaw(x, y, z, BLOCK.STONE);
                        } else {
                            this.setBlockRaw(x, y, z, BLOCK.GRASS);
                        }
                    } else if (y >= surfaceY - 2) {
                        this.setBlockRaw(x, y, z, surfaceY <= this.waterLevel + 1 ? BLOCK.SAND : BLOCK.DIRT);
                    } else {
                        const r = rng();
                        let type = BLOCK.STONE;
                        if (y <= -8 && r > 0.965) type = BLOCK.DIAMOND_ORE;
                        else if (y <= -5 && r > 0.95) type = BLOCK.GOLD_ORE;
                        else if (y <= 1 && r > 0.92) type = BLOCK.IRON_ORE;
                        else if (r > 0.91) type = BLOCK.COAL_ORE;
                        this.setBlockRaw(x, y, z, type);
                    }
                }

                // Fill water basin up to waterLevel
                if (surfaceY < this.waterLevel) {
                    for (let y = surfaceY + 1; y <= this.waterLevel; y++) {
                        this.setBlockRaw(x, y, z, BLOCK.WATER);
                    }
                }
            }
        }

        // Pass 2: Oak trees (keep spawn area at (0,0) clear)
        const treeCoords = [];
        for (let x = this.minX + 3; x <= this.maxX - 3; x++) {
            for (let z = this.minZ + 3; z <= this.maxZ - 3; z++) {
                if (Math.hypot(x, z) < 4.5) continue;
                const sy = this.getSurfaceY(x, z);
                if (sy <= this.waterLevel + 1 || sy >= 9) continue;
                if (this.getBlock(x, sy, z) !== BLOCK.GRASS) continue;
                if (rng() > 0.022) continue;

                let tooClose = false;
                for (const [tx, tz] of treeCoords) {
                    if (Math.abs(tx - x) + Math.abs(tz - z) < 5) {
                        tooClose = true;
                        break;
                    }
                }
                if (tooClose) continue;
                treeCoords.push([x, z]);
                this._placeTree(x, sy + 1, z, rng);
            }
        }

        this.rebuildMesh();
    }

    _placeTree(x, baseY, z, rng) {
        const height = 4 + Math.floor(rng() * 2);
        // Trunk
        for (let y = 0; y < height; y++) {
            this.setBlockRaw(x, baseY + y, z, BLOCK.OAK_LOG);
        }
        // Layered leaf canopy
        const canopyBase = baseY + height - 2;
        for (let dy = 0; dy <= 3; dy++) {
            const radius = dy <= 1 ? 2 : 1;
            const cy = canopyBase + dy;
            for (let dx = -radius; dx <= radius; dx++) {
                for (let dz = -radius; dz <= radius; dz++) {
                    if (dx === 0 && dz === 0 && dy < 2) continue;
                    // Trim corners for organic Minecraft silhouette
                    if (Math.abs(dx) === radius && Math.abs(dz) === radius && (dy === 3 || rng() > 0.45)) continue;
                    if (this.getBlock(x + dx, cy, z + dz) === BLOCK.AIR) {
                        this.setBlockRaw(x + dx, cy, z + dz, BLOCK.OAK_LEAVES);
                    }
                }
            }
        }
        // Turn soil under trunk into dirt
        this.setBlockRaw(x, baseY - 1, z, BLOCK.DIRT);
    }

    rebuildMesh() {
        // Clear previous meshes cleanly
        while (this.meshGroup.children.length > 0) {
            const child = this.meshGroup.children.pop();
            if (child.geometry) child.geometry.dispose();
        }

        // Accumulate buffers per material key
        const buckets = new Map();
        const getBucket = (key) => {
            let b = buckets.get(key);
            if (!b) {
                b = { positions: [], normals: [], uvs: [], colors: [], indices: [], vertCount: 0 };
                buckets.set(key, b);
            }
            return b;
        };

        const aoSolid = (bx, by, bz) => {
            const id = this.getBlock(bx, by, bz);
            return id !== BLOCK.AIR && id !== BLOCK.WATER && id !== BLOCK.GLASS;
        };

        for (let y = this.minY; y <= this.maxY; y++) {
            for (let z = this.minZ; z <= this.maxZ; z++) {
                for (let x = this.minX; x <= this.maxX; x++) {
                    const id = this.voxels[this._index(x, y, z)];
                    if (id === BLOCK.AIR) continue;

                    const isWater = id === BLOCK.WATER;
                    const isGlass = id === BLOCK.GLASS;
                    const isLeaves = id === BLOCK.OAK_LEAVES;

                    for (let f = 0; f < 6; f++) {
                        const face = FACES[f];
                        const nx = x + face.dir[0];
                        const ny = y + face.dir[1];
                        const nz = z + face.dir[2];

                        const neighbor = this.inBounds(nx, ny, nz) ? this.voxels[this._index(nx, ny, nz)] : BLOCK.AIR;

                        // Face culling rules
                        if (isWater) {
                            // Only render water top & edges touching air
                            if (neighbor === BLOCK.WATER) continue;
                            if (this.isOpaqueForCulling(neighbor)) continue;
                            if (f !== 0 && neighbor !== BLOCK.AIR) continue;
                        } else if (isGlass) {
                            if (neighbor === BLOCK.GLASS || this.isOpaqueForCulling(neighbor)) continue;
                        } else if (isLeaves) {
                            if (this.isOpaqueForCulling(neighbor)) continue;
                            // Skip internal faces deep inside leaves slightly? Keep double-sided cutout crisp
                        } else {
                            if (this.isOpaqueForCulling(neighbor)) continue;
                        }

                        const matKey = this._texKeyForFace(id, face.role);
                        const bucket = getBucket(matKey);
                        const baseVert = bucket.vertCount;
                        const waterTopOffset = (isWater && f === 0) ? -0.14 : 0;

                        const cornerAO = [0, 0, 0, 0];
                        for (let c = 0; c < 4; c++) {
                            const corner = face.corners[c];
                            let aoFactor = 1.0;
                            if (!isWater && !isGlass) {
                                const s1 = aoSolid(x + corner.ao[0][0], y + corner.ao[0][1], z + corner.ao[0][2]) ? 1 : 0;
                                const s2 = aoSolid(x + corner.ao[1][0], y + corner.ao[1][1], z + corner.ao[1][2]) ? 1 : 0;
                                const cn = aoSolid(x + corner.ao[2][0], y + corner.ao[2][1], z + corner.ao[2][2]) ? 1 : 0;
                                const occ = (s1 && s2) ? 3 : (s1 + s2 + cn);
                                aoFactor = AO_CURVE[occ];
                            }
                            cornerAO[c] = aoFactor;

                            const shade = face.shade * aoFactor;
                            let r = shade, g = shade, bl = shade;
                            if (isLeaves) {
                                // Subtle foliage variation per coordinate
                                const tint = 0.90 + ((Math.abs(x * 13 + y * 7 + z * 19) % 5) * 0.04);
                                r *= tint * 0.96;
                                g *= tint;
                                bl *= tint * 0.94;
                            }

                            const py = y + corner.pos[1] + (corner.pos[1] > 0 && isWater ? waterTopOffset : 0);
                            bucket.positions.push(x + corner.pos[0], py, z + corner.pos[2]);
                            bucket.normals.push(face.dir[0], face.dir[1], face.dir[2]);
                            bucket.uvs.push(corner.uv[0], corner.uv[1]);
                            bucket.colors.push(r, g, bl);
                        }

                        // Flip quad diagonal to avoid AO interpolation artifacts
                        if (cornerAO[0] + cornerAO[2] > cornerAO[1] + cornerAO[3]) {
                            bucket.indices.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);
                        } else {
                            bucket.indices.push(baseVert + 1, baseVert + 2, baseVert + 3, baseVert + 1, baseVert + 3, baseVert);
                        }
                        bucket.vertCount += 4;
                    }
                }
            }
        }

        for (const [key, b] of buckets.entries()) {
            if (b.indices.length === 0) continue;
            const geom = new THREE.BufferGeometry();
            geom.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
            geom.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
            geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
            geom.setAttribute('color', new THREE.Float32BufferAttribute(b.colors, 3));
            geom.setIndex(b.indices);
            geom.computeBoundingSphere();

            const mat = this.materials[key] || this.materials.dirt;
            const mesh = new THREE.Mesh(geom, mat);
            if (key === 'water') {
                mesh.renderOrder = 2;
            } else if (key === 'glass') {
                mesh.renderOrder = 1;
            }
            this.meshGroup.add(mesh);
        }

        this.dirty = false;
    }

    placeBlock(x, y, z, type) {
        const bx = Math.round(x);
        const by = Math.round(y);
        const bz = Math.round(z);
        if (!this.inBounds(bx, by, bz)) return false;
        const existing = this.getBlock(bx, by, bz);
        if (existing !== BLOCK.AIR && existing !== BLOCK.WATER) return false;
        this.setBlockRaw(bx, by, bz, type);
        this.rebuildMesh();
        return true;
    }

    breakBlock(x, y, z, spawnDrop = true) {
        const bx = Math.round(x);
        const by = Math.round(y);
        const bz = Math.round(z);
        const id = this.getBlock(bx, by, bz);
        if (id === BLOCK.AIR || id === BLOCK.WATER || id === BLOCK.BEDROCK) return BLOCK.AIR;

        const info = BLOCK_INFO[id];
        this.setBlockRaw(bx, by, bz, BLOCK.AIR);
        this.rebuildMesh();

        // Spawn textured block break particles
        const mat = this.blockCubeMaterials[id] || this.materials.dirt;
        const pMat = Array.isArray(mat) ? mat[0] : mat;
        for (let i = 0; i < 12; i++) {
            const particle = new THREE.Mesh(this.particleGeom, pMat);
            particle.position.set(
                bx + (Math.random() - 0.5) * 0.7,
                by + (Math.random() - 0.5) * 0.7,
                bz + (Math.random() - 0.5) * 0.7
            );
            particle.userData = {
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 4.5,
                    2.0 + Math.random() * 3.8,
                    (Math.random() - 0.5) * 4.5
                ),
                life: 0.45 + Math.random() * 0.45
            };
            this.scene.add(particle);
            this.particles.push(particle);
        }

        // Spawn dropped item entity with physics
        if (spawnDrop && info.drop !== BLOCK.AIR) {
            const dropMat = this.blockCubeMaterials[info.drop] || this.materials.dirt;
            const item = new THREE.Mesh(this.dropGeom, dropMat);
            item.position.set(bx, by + 0.05, bz);
            item.userData = {
                type: info.drop,
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 2.4,
                    3.6,
                    (Math.random() - 0.5) * 2.4
                ),
                age: 0,
                grounded: false,
                restY: by - 0.25
            };
            this.scene.add(item);
            this.droppedItems.push(item);
        }

        return info.drop;
    }

    // Fast exact 3D Amanatides & Woo voxel DDA raycast
    raycast(origin, direction, maxDist = 5.5) {
        const dx = direction.x;
        const dy = direction.y;
        const dz = direction.z;

        // Voxel centers are at integer coords, spanning [n - 0.5, n + 0.5]
        let x = Math.round(origin.x);
        let y = Math.round(origin.y);
        let z = Math.round(origin.z);

        const stepX = dx > 0 ? 1 : (dx < 0 ? -1 : 0);
        const stepY = dy > 0 ? 1 : (dy < 0 ? -1 : 0);
        const stepZ = dz > 0 ? 1 : (dz < 0 ? -1 : 0);

        const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
        const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
        const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;

        const nextBoundaryX = x + stepX * 0.5;
        const nextBoundaryY = y + stepY * 0.5;
        const nextBoundaryZ = z + stepZ * 0.5;

        let tMaxX = stepX !== 0 ? (nextBoundaryX - origin.x) / dx : Infinity;
        let tMaxY = stepY !== 0 ? (nextBoundaryY - origin.y) / dy : Infinity;
        let tMaxZ = stepZ !== 0 ? (nextBoundaryZ - origin.z) / dz : Infinity;

        let nx = 0, ny = 0, nz = 0;
        let dist = 0;

        for (let i = 0; i < 64 && dist <= maxDist; i++) {
            const id = this.getBlock(x, y, z);
            if (id !== BLOCK.AIR && id !== BLOCK.WATER) {
                return { x, y, z, nx, ny, nz, type: id, distance: dist };
            }

            if (tMaxX < tMaxY && tMaxX < tMaxZ) {
                dist = tMaxX;
                tMaxX += tDeltaX;
                x += stepX;
                nx = -stepX; ny = 0; nz = 0;
            } else if (tMaxY < tMaxZ) {
                dist = tMaxY;
                tMaxY += tDeltaY;
                y += stepY;
                nx = 0; ny = -stepY; nz = 0;
            } else {
                dist = tMaxZ;
                tMaxZ += tDeltaZ;
                z += stepZ;
                nx = 0; ny = 0; nz = -stepZ;
            }
        }
        return null;
    }

    updateEntities(delta, playerPos, onPickup) {
        const g = 18.0;

        // Particles with real block collision & bounce
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.userData.life -= delta;
            p.userData.velocity.y -= g * delta;

            const nextX = p.position.x + p.userData.velocity.x * delta;
            const nextY = p.position.y + p.userData.velocity.y * delta;
            const nextZ = p.position.z + p.userData.velocity.z * delta;

            if (this.isSolid(nextX, nextY - 0.09, nextZ)) {
                p.userData.velocity.y = Math.abs(p.userData.velocity.y) * 0.25;
                p.userData.velocity.x *= 0.6;
                p.userData.velocity.z *= 0.6;
            } else {
                p.position.set(nextX, nextY, nextZ);
            }

            const s = Math.max(0.01, p.userData.life * 1.4);
            p.scale.setScalar(Math.min(1, s));

            if (p.userData.life <= 0) {
                this.scene.remove(p);
                this.particles.splice(i, 1);
            }
        }

        // Dropped items with gravity, floor settling, bobbing, and magnetic pickup
        for (let i = this.droppedItems.length - 1; i >= 0; i--) {
            const item = this.droppedItems[i];
            const ud = item.userData;
            ud.age += delta;
            item.rotation.y += delta * 2.2;

            // Gravity & floor collision
            ud.velocity.y -= 16.0 * delta;
            ud.velocity.x *= Math.max(0, 1 - 6.0 * delta);
            ud.velocity.z *= Math.max(0, 1 - 6.0 * delta);

            const nx = item.position.x + ud.velocity.x * delta;
            const nz = item.position.z + ud.velocity.z * delta;
            if (!this.isSolid(nx, item.position.y, item.position.z)) item.position.x = nx;
            else ud.velocity.x = 0;
            if (!this.isSolid(item.position.x, item.position.y, nz)) item.position.z = nz;
            else ud.velocity.z = 0;

            const ny = item.position.y + ud.velocity.y * delta;
            if (this.isSolid(item.position.x, ny - 0.22, item.position.z) && ud.velocity.y <= 0) {
                const blockTop = Math.round(ny - 0.22) + 0.5;
                ud.restY = blockTop + 0.26;
                item.position.y = ud.restY + Math.sin(ud.age * 3.5) * 0.08;
                ud.velocity.y = 0;
                ud.grounded = true;
            } else {
                item.position.y = ny;
                ud.grounded = false;
            }

            // Smooth magnetic pull when player walks close
            const dx = playerPos.x - item.position.x;
            const dy = (playerPos.y - 0.6) - item.position.y;
            const dz = playerPos.z - item.position.z;
            const dist = Math.hypot(dx, dy, dz);

            if (ud.age > 0.25 && dist < 2.6) {
                const pull = (1 - dist / 2.6) * 10 * delta;
                item.position.x += (dx / Math.max(0.01, dist)) * pull;
                item.position.y += (dy / Math.max(0.01, dist)) * pull;
                item.position.z += (dz / Math.max(0.01, dist)) * pull;
            }

            if (ud.age > 0.25 && dist < 1.15) {
                const picked = onPickup(ud.type);
                if (picked) {
                    this.scene.remove(item);
                    this.droppedItems.splice(i, 1);
                }
            } else if (item.position.y < this.minY - 8 || ud.age > 120) {
                this.scene.remove(item);
                this.droppedItems.splice(i, 1);
            }
        }
    }

    clearEntities() {
        while (this.particles.length > 0) this.scene.remove(this.particles.pop());
        while (this.droppedItems.length > 0) this.scene.remove(this.droppedItems.pop());
    }
}
