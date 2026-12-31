import * as THREE from 'three';

/**
 * Procedural humanoid animation controller with smooth cross-state blending.
 * Zero per-frame allocations; operates directly on rig joint rotations and pelvis offset.
 */
export class CharacterAnimationController {
  constructor(rig) {
    this.rig = rig;
    this.state = 'idle';
    this.time = 0;
    this.blendAlpha = 1;
    this.blendSpeed = 14;

    this.pose = {
      pelvisY: 0,
      pelvisRotX: 0,
      pelvisRotY: 0,
      pelvisRotZ: 0,
      torsoX: 0,
      torsoY: 0,
      torsoZ: 0,
      headX: 0,
      headY: 0,
      headZ: 0,
      lArmX: 0,
      lArmY: 0,
      lArmZ: 0.08,
      rArmX: 0,
      rArmY: 0,
      rArmZ: -0.08,
      lLegX: 0,
      lLegZ: 0,
      rLegX: 0,
      rLegZ: 0,
    };

    this.target = { ...this.pose };
  }

  setState(nextState, resetTime = false) {
    if (this.state !== nextState) {
      this.state = nextState;
      if (resetTime) this.time = 0;
    } else if (resetTime) {
      this.time = 0;
    }
  }

  _resetTarget() {
    const t = this.target;
    t.pelvisY = 0;
    t.pelvisRotX = 0;
    t.pelvisRotY = 0;
    t.pelvisRotZ = 0;
    t.torsoX = 0;
    t.torsoY = 0;
    t.torsoZ = 0;
    t.headX = 0;
    t.headY = 0;
    t.headZ = 0;
    t.lArmX = 0;
    t.lArmY = 0;
    t.lArmZ = 0.08;
    t.rArmX = 0;
    t.rArmY = 0;
    t.rArmZ = -0.08;
    t.lLegX = 0;
    t.lLegZ = 0;
    t.rLegX = 0;
    t.rLegZ = 0;
  }

  _computeTargetPose(t) {
    this._resetTarget();
    const p = this.target;

    switch (this.state) {
      case 'idle': {
        p.pelvisY = Math.sin(t * 2.2) * 0.015;
        p.torsoX = Math.sin(t * 2.2) * 0.02;
        p.lArmZ = 0.08 + Math.sin(t * 2.2) * 0.025;
        p.rArmZ = -0.08 - Math.sin(t * 2.2) * 0.025;
        p.headY = Math.sin(t * 0.9) * 0.06;
        break;
      }

      case 'walk': {
        const s = Math.sin(t * 7.5);
        p.pelvisY = Math.abs(Math.cos(t * 7.5)) * 0.04;
        p.torsoX = 0.06;
        p.torsoY = s * 0.07;
        p.lArmX = -s * 0.55;
        p.rArmX = s * 0.55;
        p.lLegX = s * 0.62;
        p.rLegX = -s * 0.62;
        break;
      }

      case 'run': {
        const s = Math.sin(t * 13.5);
        p.pelvisY = Math.abs(Math.cos(t * 13.5)) * 0.08;
        p.torsoX = 0.22;
        p.torsoY = s * 0.14;
        p.headX = -0.14;
        p.lArmX = -s * 1.05;
        p.rArmX = s * 1.05;
        p.lLegX = s * 1.0;
        p.rLegX = -s * 1.0;
        break;
      }

      case 'jump': {
        p.pelvisY = 0.06;
        p.torsoX = -0.08;
        p.lArmX = -0.65;
        p.lArmZ = 0.45;
        p.rArmX = -0.65;
        p.rArmZ = -0.45;
        p.lLegX = 0.35;
        p.rLegX = -0.25;
        break;
      }

      case 'fall': {
        p.torsoX = 0.1;
        p.lArmX = -2.2 + Math.sin(t * 10) * 0.15;
        p.lArmZ = 0.6;
        p.rArmX = -2.2 - Math.sin(t * 10) * 0.15;
        p.rArmZ = -0.6;
        p.lLegX = -0.2 + Math.sin(t * 8) * 0.1;
        p.rLegX = 0.2 - Math.sin(t * 8) * 0.1;
        break;
      }

      case 'land': {
        p.pelvisY = -0.18;
        p.torsoX = 0.28;
        p.lArmX = 0.35;
        p.lArmZ = 0.3;
        p.rArmX = 0.35;
        p.rArmZ = -0.3;
        p.lLegX = -0.35;
        p.rLegX = -0.35;
        break;
      }

      case 'swim': {
        const s = Math.sin(t * 6.5);
        p.pelvisRotX = 1.25;
        p.pelvisY = Math.sin(t * 3.2) * 0.05;
        p.headX = -0.75;
        p.lArmX = -1.6 + s * 0.85;
        p.rArmX = -1.6 - s * 0.85;
        p.lLegX = s * 0.55;
        p.rLegX = -s * 0.55;
        break;
      }

      case 'sit': {
        p.pelvisY = -0.42;
        p.torsoX = -0.05;
        p.lLegX = -1.45;
        p.rLegX = -1.45;
        p.lLegZ = -0.08;
        p.rLegZ = 0.08;
        p.lArmX = -0.25;
        p.rArmX = -0.25;
        break;
      }

      case 'punch': {
        const c = Math.sin(t * 9.5);
        const rightActive = c >= 0;
        p.torsoY = rightActive ? -0.45 : 0.45;
        p.torsoX = 0.12;
        p.rArmX = rightActive ? -1.45 : 0.25;
        p.lArmX = rightActive ? 0.25 : -1.45;
        p.lLegX = -0.2;
        p.rLegX = 0.2;
        break;
      }

      case 'sword_attack': {
        const s = Math.sin(t * 8.0);
        p.torsoY = -s * 0.55;
        p.torsoX = 0.16;
        p.rArmX = -1.1 + s * 1.1;
        p.rArmZ = -0.45;
        p.lArmX = 0.3;
        p.lArmZ = 0.35;
        p.lLegX = -0.25;
        p.rLegX = 0.25;
        break;
      }

      case 'heavy_attack': {
        const phase = (t * 1.6) % 1;
        if (phase < 0.4) {
          p.torsoX = -0.25;
          p.lArmX = -2.5;
          p.rArmX = -2.5;
        } else {
          p.pelvisY = -0.1;
          p.torsoX = 0.48;
          p.lArmX = -0.35;
          p.rArmX = -0.35;
        }
        break;
      }

      case 'block': {
        p.torsoY = 0.25;
        p.torsoX = 0.08;
        p.lArmX = -1.15;
        p.lArmY = -0.55;
        p.rArmX = -1.15;
        p.rArmY = 0.55;
        p.lLegX = -0.18;
        p.rLegX = 0.22;
        break;
      }

      case 'take_damage': {
        const shake = Math.sin(t * 28) * 0.14;
        p.torsoX = -0.28;
        p.torsoZ = shake;
        p.headX = -0.25;
        p.lArmZ = 0.55;
        p.rArmZ = -0.55;
        break;
      }

      case 'dodge': {
        const roll = Math.sin(t * 8.0);
        p.pelvisY = -0.14;
        p.pelvisRotY = roll * 0.85;
        p.torsoX = 0.32;
        p.lArmX = 0.5;
        p.rArmX = -0.6;
        p.lLegX = 0.35;
        p.rLegX = -0.35;
        break;
      }

      case 'death': {
        p.pelvisY = -0.78;
        p.pelvisRotX = -Math.PI / 2;
        p.lArmZ = 0.45;
        p.rArmZ = -0.45;
        p.lLegZ = -0.15;
        p.rLegZ = 0.15;
        break;
      }

      case 'dance': {
        const beat = t * 7.2;
        p.pelvisY = Math.abs(Math.sin(beat)) * 0.12;
        p.pelvisRotZ = Math.sin(beat * 0.5) * 0.12;
        p.torsoY = Math.sin(beat * 0.5) * 0.25;
        p.lArmX = -1.4 + Math.sin(beat) * 0.55;
        p.lArmZ = 0.55;
        p.rArmX = -1.4 - Math.sin(beat) * 0.55;
        p.rArmZ = -0.55;
        p.lLegX = Math.sin(beat) * 0.35;
        p.rLegX = -Math.sin(beat) * 0.35;
        break;
      }

      case 'wave': {
        p.torsoZ = -0.06;
        p.headZ = 0.08;
        p.rArmX = -2.4;
        p.rArmZ = -0.35 + Math.sin(t * 9.0) * 0.35;
        break;
      }

      case 'celebrate': {
        const jump = Math.abs(Math.sin(t * 5.2));
        p.pelvisY = jump * 0.22;
        p.lArmX = -2.6;
        p.lArmZ = 0.35 + Math.sin(t * 10) * 0.15;
        p.rArmX = -2.6;
        p.rArmZ = -0.35 - Math.sin(t * 10) * 0.15;
        p.lLegX = jump * 0.2;
        p.rLegX = jump * 0.2;
        break;
      }

      case 'laugh': {
        const bounce = Math.sin(t * 14.0);
        p.torsoX = -0.15 + bounce * 0.08;
        p.headX = -0.2 + bounce * 0.12;
        p.lArmX = -0.55;
        p.lArmZ = 0.25;
        p.rArmX = -0.55;
        p.rArmZ = -0.25;
        break;
      }
    }
  }

  update(delta) {
    const dt = Math.min(delta, 0.05);
    this.time += dt;
    this._computeTargetPose(this.time);

    const alpha = 1 - Math.exp(-this.blendSpeed * dt);
    const p = this.pose;
    const t = this.target;
    for (const key in p) {
      p[key] = THREE.MathUtils.lerp(p[key], t[key], alpha);
    }

    const j = this.rig.joints;
    j.pelvis.position.y = this.rig.basePelvisY + p.pelvisY;
    j.pelvis.rotation.set(p.pelvisRotX, p.pelvisRotY, p.pelvisRotZ);
    j.torso.rotation.set(p.torsoX, p.torsoY, p.torsoZ);
    j.head.rotation.set(p.headX, p.headY, p.headZ);
    j.leftShoulder.rotation.set(p.lArmX, p.lArmY, p.lArmZ);
    j.rightShoulder.rotation.set(p.rArmX, p.rArmY, p.rArmZ);
    j.leftHip.rotation.set(p.lLegX, 0, p.lLegZ);
    j.rightHip.rotation.set(p.rLegX, 0, p.rLegZ);
  }
}
