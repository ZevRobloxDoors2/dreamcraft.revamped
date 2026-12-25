import * as THREE from 'three';

// Reusable scratch vectors (zero GC in physics loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _wishDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class Player {
    constructor(camera, world, callbacks = {}) {
        this.camera = camera;
        this.world = world;
        this.callbacks = callbacks;

        // Player collider dimensions (feet position = this.position)
        this.radius = 0.30;
        this.standHeight = 1.80;
        this.crouchHeight = 1.45;
        this.standEyeHeight = 1.62;
        this.crouchEyeHeight = 1.28;
        this.currentEyeHeight = this.standEyeHeight;
        this.height = this.standHeight;

        // Position (at bottom-center of AABB / feet)
        this.position = new THREE.Vector3(0, 10, 0);
        this.velocity = new THREE.Vector3(0, 0, 0);

        // Physics tuning
        this.walkSpeed = 4.6;
        this.sprintSpeed = 6.9;
        this.crouchSpeed = 2.0;
        this.swimSpeed = 3.1;
        this.gravity = 28.0;
        this.waterGravity = 6.5;
        this.jumpSpeed = 9.0;
        this.swimUpSpeed = 4.2;
        this.terminalVelocity = -42.0;
        this.fixedDt = 1 / 120;
        this.accumulator = 0;

        // Grounding / feel state
        this.grounded = false;
        this.inWater = false;
        this.headInWater = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.fallStartY = null;
        this.stepDistance = 0;
        this.bobPhase = 0;
        this.bobAmount = 0;
        this.damageShake = 0;

        // Health
        this.maxHealth = 20;
        this.health = 20;
        this.isDead = false;
        this.invulnTimer = 0;

        // Input state
        this.keys = {
            forward: false,
            backward: false,
            left: false,
            right: false,
            jump: false,
            crouch: false,
            sprint: false,
            turnLeft: false,
            turnRight: false,
            turnUp: false,
            turnDown: false
        };
        this.lastWPressTime = 0;
        this.doubleTapSprint = false;
        this.enabled = false;
        this.baseFov = 75;
        this.currentFov = 75;

        // Camera yaw/pitch (Euler YXZ)
        this.yaw = 0;
        this.pitch = 0;

        this.healthBar = document.getElementById('healthBar');
        this.damageOverlay = document.getElementById('damageFlash');
        this.setupInputs();
        this.updateHealthUI();
    }

    spawn() {
        const sx = 0;
        const sz = 0;
        const groundY = this.world.getSurfaceY(sx, sz);
        this.position.set(sx, groundY + 0.55, sz);
        this.velocity.set(0, 0, 0);
        this.grounded = false;
        this.inWater = false;
        this.headInWater = false;
        this.fallStartY = this.position.y;
        this.health = this.maxHealth;
        this.isDead = false;
        this.invulnTimer = 0.5;
        this.currentEyeHeight = this.standEyeHeight;
        this.yaw = 0;
        this.pitch = -0.05;
        this.syncCamera();
        this.updateHealthUI();
    }

    resetInputs() {
        for (const k of Object.keys(this.keys)) this.keys[k] = false;
        this.doubleTapSprint = false;
        this.jumpBufferTimer = 0;
    }

    setupInputs() {
        document.addEventListener('keydown', (e) => {
            if (!this.enabled || this.isDead) return;
            switch (e.code) {
                case 'KeyW':
                    if (!this.keys.forward) {
                        const now = performance.now();
                        if (now - this.lastWPressTime < 280) this.doubleTapSprint = true;
                        this.lastWPressTime = now;
                    }
                    this.keys.forward = true;
                    break;
                case 'KeyS': this.keys.backward = true; break;
                case 'KeyA': this.keys.left = true; break;
                case 'KeyD': this.keys.right = true; break;
                case 'ShiftLeft':
                case 'ShiftRight':
                    this.keys.crouch = true;
                    break;
                case 'ControlLeft':
                case 'ControlRight':
                case 'KeyR':
                    this.keys.sprint = true;
                    break;
                case 'Space':
                    e.preventDefault();
                    if (!this.keys.jump) {
                        this.jumpBufferTimer = 0.14;
                    }
                    this.keys.jump = true;
                    break;
                case 'ArrowLeft': this.keys.turnLeft = true; break;
                case 'ArrowRight': this.keys.turnRight = true; break;
                case 'ArrowUp': this.keys.turnUp = true; break;
                case 'ArrowDown': this.keys.turnDown = true; break;
            }
        });

        document.addEventListener('keyup', (e) => {
            switch (e.code) {
                case 'KeyW':
                    this.keys.forward = false;
                    this.doubleTapSprint = false;
                    break;
                case 'KeyS': this.keys.backward = false; break;
                case 'KeyA': this.keys.left = false; break;
                case 'KeyD': this.keys.right = false; break;
                case 'ShiftLeft':
                case 'ShiftRight':
                    this.keys.crouch = false;
                    break;
                case 'ControlLeft':
                case 'ControlRight':
                case 'KeyR':
                    this.keys.sprint = false;
                    break;
                case 'Space':
                    this.keys.jump = false;
                    break;
                case 'ArrowLeft': this.keys.turnLeft = false; break;
                case 'ArrowRight': this.keys.turnRight = false; break;
                case 'ArrowUp': this.keys.turnUp = false; break;
                case 'ArrowDown': this.keys.turnDown = false; break;
            }
        });
    }

    applyLookDelta(dx, dy, sensitivity = 0.0022) {
        this.yaw -= dx * sensitivity;
        this.pitch = Math.max(-Math.PI / 2 + 0.02, Math.min(Math.PI / 2 - 0.02, this.pitch - dy * sensitivity));
    }

    getAABB(pos = this.position, h = this.height) {
        return {
            minX: pos.x - this.radius,
            maxX: pos.x + this.radius,
            minY: pos.y,
            maxY: pos.y + h,
            minZ: pos.z - this.radius,
            maxZ: pos.z + this.radius
        };
    }

    collidesAt(x, y, z, h = this.height) {
        const minX = Math.round(x - this.radius);
        const maxX = Math.round(x + this.radius);
        const minY = Math.round(y + 0.001);
        const maxY = Math.round(y + h - 0.001);
        const minZ = Math.round(z - this.radius);
        const maxZ = Math.round(z + this.radius);

        for (let bx = minX; bx <= maxX; bx++) {
            for (let by = minY; by <= maxY; by++) {
                for (let bz = minZ; bz <= maxZ; bz++) {
                    if (this.world.isSolid(bx, by, bz)) {
                        // Exact overlap check against voxel cube [b-0.5, b+0.5]
                        if (
                            x + this.radius > bx - 0.5 && x - this.radius < bx + 0.5 &&
                            y + h > by - 0.5 && y < by + 0.5 &&
                            z + this.radius > bz - 0.5 && z - this.radius < bz + 0.5
                        ) {
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }

    getCollidingYBounds(x, y, z, h = this.height) {
        const minX = Math.round(x - this.radius);
        const maxX = Math.round(x + this.radius);
        const minY = Math.round(y + 0.001);
        const maxY = Math.round(y + h - 0.001);
        const minZ = Math.round(z - this.radius);
        const maxZ = Math.round(z + this.radius);

        let highestTop = -Infinity;
        let lowestBottom = Infinity;
        let hit = false;

        for (let bx = minX; bx <= maxX; bx++) {
            for (let by = minY; by <= maxY; by++) {
                for (let bz = minZ; bz <= maxZ; bz++) {
                    if (this.world.isSolid(bx, by, bz)) {
                        if (
                            x + this.radius > bx - 0.5 && x - this.radius < bx + 0.5 &&
                            y + h > by - 0.5 && y < by + 0.5 &&
                            z + this.radius > bz - 0.5 && z - this.radius < bz + 0.5
                        ) {
                            hit = true;
                            if (by + 0.5 > highestTop) highestTop = by + 0.5;
                            if (by - 0.5 < lowestBottom) lowestBottom = by - 0.5;
                        }
                    }
                }
            }
        }
        return hit ? { highestTop, lowestBottom } : null;
    }

    intersectsBlock(bx, by, bz) {
        const a = this.getAABB();
        return (
            a.maxX > bx - 0.5 && a.minX < bx + 0.5 &&
            a.maxY > by - 0.5 && a.minY < by + 0.5 &&
            a.maxZ > bz - 0.5 && a.minZ < bz + 0.5
        );
    }

    hasSupportAt(x, y, z) {
        return this.collidesAt(x, y - 0.08, z, 0.2);
    }

    updateHealthUI() {
        if (!this.healthBar) return;
        this.healthBar.innerHTML = '';
        const hearts = this.world.hearts;
        if (this.health <= 4) this.healthBar.classList.add('low-health');
        else this.healthBar.classList.remove('low-health');

        for (let i = 0; i < 10; i++) {
            const heartEl = document.createElement('div');
            heartEl.className = 'heart';
            const hpThreshold = i * 2;
            if (this.health >= hpThreshold + 2) {
                heartEl.style.backgroundImage = `url(${hearts.full})`;
            } else if (this.health === hpThreshold + 1) {
                heartEl.style.backgroundImage = `url(${hearts.half})`;
            } else {
                heartEl.style.backgroundImage = `url(${hearts.empty})`;
            }
            this.healthBar.appendChild(heartEl);
        }
    }

    takeDamage(amount) {
        if (this.isDead || this.invulnTimer > 0 || amount <= 0) return;
        this.health = Math.max(0, this.health - amount);
        this.invulnTimer = 0.28;
        this.damageShake = 0.26;
        this.updateHealthUI();

        if (this.damageOverlay) {
            this.damageOverlay.classList.remove('active');
            void this.damageOverlay.offsetWidth;
            this.damageOverlay.classList.add('active');
        }
        if (this.callbacks.onDamage) this.callbacks.onDamage(amount);

        if (this.health <= 0) {
            this.isDead = true;
            this.resetInputs();
            if (this.callbacks.onDeath) this.callbacks.onDeath();
        }
    }

    _physicsStep(dt) {
        // Check water state
        const feetWater = this.world.isWater(this.position.x, this.position.y + 0.25, this.position.z);
        const bodyWater = this.world.isWater(this.position.x, this.position.y + 0.9, this.position.z);
        this.inWater = feetWater || bodyWater;
        this.headInWater = this.world.isWater(this.position.x, this.position.y + this.currentEyeHeight, this.position.z);

        // Stand up / crouch height check
        const wantsCrouch = this.keys.crouch && !this.inWater;
        const targetHeight = wantsCrouch ? this.crouchHeight : this.standHeight;
        if (targetHeight > this.height) {
            if (!this.collidesAt(this.position.x, this.position.y, this.position.z, targetHeight)) {
                this.height = targetHeight;
            }
        } else {
            this.height = targetHeight;
        }
        const isCrouching = this.height < this.standHeight - 0.1;

        // Horizontal wish direction from camera yaw
        _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        _right.crossVectors(_forward, _up).normalize();

        _wishDir.set(0, 0, 0);
        if (this.keys.forward) _wishDir.add(_forward);
        if (this.keys.backward) _wishDir.sub(_forward);
        if (this.keys.right) _wishDir.add(_right);
        if (this.keys.left) _wishDir.sub(_right);
        const moving = _wishDir.lengthSq() > 0;
        if (moving) _wishDir.normalize();

        const isSprinting = (this.keys.sprint || this.doubleTapSprint) && this.keys.forward && !isCrouching && !this.inWater;
        let maxSpeed = this.walkSpeed;
        if (this.inWater) maxSpeed = this.swimSpeed;
        else if (isCrouching) maxSpeed = this.crouchSpeed;
        else if (isSprinting) maxSpeed = this.sprintSpeed;

        // Smooth acceleration & friction (snappy ground, lighter air control)
        const accel = this.inWater ? 14 : (this.grounded ? 54 : 18);
        const friction = this.inWater ? 6.5 : (this.grounded ? 14 : 2.2);

        if (moving) {
            this.velocity.x += (_wishDir.x * maxSpeed - this.velocity.x) * Math.min(1, accel * dt);
            this.velocity.z += (_wishDir.z * maxSpeed - this.velocity.z) * Math.min(1, accel * dt);
        } else {
            const damping = Math.exp(-friction * dt);
            this.velocity.x *= damping;
            this.velocity.z *= damping;
            if (Math.abs(this.velocity.x) < 0.01) this.velocity.x = 0;
            if (Math.abs(this.velocity.z) < 0.01) this.velocity.z = 0;
        }

        // Coyote time & jump buffer
        if (this.grounded) this.coyoteTimer = 0.12;
        else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
        this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

        // Jumping / swimming up
        if (this.inWater) {
            this.fallStartY = null;
            if (this.keys.jump) {
                this.velocity.y += (this.swimUpSpeed - this.velocity.y) * Math.min(1, 10 * dt);
            } else {
                this.velocity.y -= this.waterGravity * dt;
                this.velocity.y = Math.max(-3.8, this.velocity.y);
            }
            this.grounded = false;
        } else {
            if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
                this.velocity.y = this.jumpSpeed;
                this.grounded = false;
                this.coyoteTimer = 0;
                this.jumpBufferTimer = 0;
                this.fallStartY = this.position.y;
                if (this.callbacks.onJump) this.callbacks.onJump();
            }
            this.velocity.y = Math.max(this.terminalVelocity, this.velocity.y - this.gravity * dt);
        }

        // Track peak fall height while airborne
        if (!this.grounded && !this.inWater) {
            if (this.fallStartY === null || this.position.y > this.fallStartY) {
                this.fallStartY = this.position.y;
            }
        }

        // ---- Separate-axis swept resolution: Y -> X -> Z ----
        const prevGrounded = this.grounded;
        this.grounded = false;

        // Move Y
        const dy = this.velocity.y * dt;
        const nextY = this.position.y + dy;
        const yBounds = this.getCollidingYBounds(this.position.x, nextY, this.position.z);
        if (yBounds) {
            if (dy <= 0) {
                this.position.y = yBounds.highestTop;
                if (!prevGrounded && this.fallStartY !== null) {
                    const fallDist = this.fallStartY - this.position.y;
                    if (fallDist > 3.6) {
                        const dmg = Math.floor(fallDist - 3.0);
                        this.takeDamage(dmg);
                    } else if (fallDist > 1.0 && this.callbacks.onLand) {
                        this.callbacks.onLand();
                    }
                }
                this.fallStartY = null;
                this.grounded = true;
            } else {
                // Bonked head on ceiling
                this.position.y = yBounds.lowestBottom - this.height - 0.001;
            }
            this.velocity.y = 0;
        } else {
            this.position.y = nextY;
        }

        // Move X (with crouch edge-guard)
        const dx = this.velocity.x * dt;
        const nextX = Math.max(this.world.minX - 0.1, Math.min(this.world.maxX + 0.1, this.position.x + dx));
        const blockedX = this.collidesAt(nextX, this.position.y, this.position.z);
        const edgeStopX = isCrouching && prevGrounded && !this.hasSupportAt(nextX, this.position.y, this.position.z);
        if (blockedX || edgeStopX) {
            this.velocity.x = 0;
        } else {
            this.position.x = nextX;
        }

        // Move Z (with crouch edge-guard)
        const dz = this.velocity.z * dt;
        const nextZ = Math.max(this.world.minZ - 0.1, Math.min(this.world.maxZ + 0.1, this.position.z + dz));
        const blockedZ = this.collidesAt(this.position.x, this.position.y, nextZ);
        const edgeStopZ = isCrouching && prevGrounded && !this.hasSupportAt(this.position.x, this.position.y, nextZ);
        if (blockedZ || edgeStopZ) {
            this.velocity.z = 0;
        } else {
            this.position.z = nextZ;
        }

        // Re-check grounded cleanly (so flat ground never flickers)
        if (this.velocity.y <= 0 && !this.grounded) {
            if (this.collidesAt(this.position.x, this.position.y - 0.03, this.position.z)) {
                this.grounded = true;
            }
        }

        // Void safety
        if (this.position.y < this.world.minY - 8) {
            this.takeDamage(this.maxHealth);
        }

        // Footstep stride counter
        const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
        if ((this.grounded || this.inWater) && hSpeed > 0.4) {
            this.stepDistance += hSpeed * dt;
            const stride = isSprinting ? 2.1 : (isCrouching ? 1.8 : 1.75);
            if (this.stepDistance >= stride) {
                this.stepDistance = 0;
                if (this.callbacks.onStep) {
                    const groundBlock = this.inWater
                        ? 14
                        : this.world.getBlock(this.position.x, this.position.y - 0.6, this.position.z);
                    this.callbacks.onStep(groundBlock);
                }
            }
        } else {
            this.stepDistance = Math.min(this.stepDistance, 0.8);
        }

        // View bobbing
        if (this.grounded && hSpeed > 0.35) {
            this.bobPhase += hSpeed * dt * (isSprinting ? 2.1 : 1.9);
            this.bobAmount = THREE.MathUtils.damp(this.bobAmount, Math.min(1, hSpeed / 5.5), 10, dt);
        } else {
            this.bobAmount = THREE.MathUtils.damp(this.bobAmount, 0, 10, dt);
        }

        // Smooth eye height & FOV transitions
        const targetEye = isCrouching ? this.crouchEyeHeight : this.standEyeHeight;
        this.currentEyeHeight = THREE.MathUtils.damp(this.currentEyeHeight, targetEye, 14, dt);

        const targetFov = this.baseFov + (isSprinting && moving ? 9 : 0) + (this.inWater ? -6 : 0);
        this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 10, dt);
        if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
            this.camera.fov = this.currentFov;
            this.camera.updateProjectionMatrix();
        }
    }

    syncCamera() {
        const bobX = Math.sin(this.bobPhase) * 0.032 * this.bobAmount;
        const bobY = Math.abs(Math.cos(this.bobPhase)) * -0.055 * this.bobAmount;
        const shake = this.damageShake > 0 ? Math.sin(this.damageShake * 55) * 0.055 * (this.damageShake / 0.26) : 0;

        this.camera.position.set(
            this.position.x + Math.cos(this.yaw) * bobX,
            this.position.y + this.currentEyeHeight + bobY,
            this.position.z - Math.sin(this.yaw) * bobX
        );
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.y = this.yaw;
        this.camera.rotation.x = this.pitch;
        this.camera.rotation.z = shake;
    }

    update(delta) {
        if (this.isDead) return;
        const clamped = Math.min(delta, 0.05);

        this.invulnTimer = Math.max(0, this.invulnTimer - clamped);
        this.damageShake = Math.max(0, this.damageShake - clamped);

        // Arrow key camera look fallback
        const turnSpeed = 2.1;
        if (this.keys.turnLeft) this.yaw += turnSpeed * clamped;
        if (this.keys.turnRight) this.yaw -= turnSpeed * clamped;
        if (this.keys.turnUp) this.pitch = Math.min(Math.PI / 2 - 0.02, this.pitch + turnSpeed * clamped);
        if (this.keys.turnDown) this.pitch = Math.max(-Math.PI / 2 + 0.02, this.pitch - turnSpeed * clamped);

        // Fixed timestep accumulator for rock-solid collision resolution
        this.accumulator += clamped;
        let steps = 0;
        while (this.accumulator >= this.fixedDt && steps < 8) {
            this._physicsStep(this.fixedDt);
            this.accumulator -= this.fixedDt;
            steps++;
        }

        this.syncCamera();
    }

    getDebugInfo() {
        return {
            x: this.position.x.toFixed(1),
            y: this.position.y.toFixed(1),
            z: this.position.z.toFixed(1),
            grounded: this.grounded,
            inWater: this.inWater,
            speed: Math.hypot(this.velocity.x, this.velocity.z).toFixed(1)
        };
    }
}
