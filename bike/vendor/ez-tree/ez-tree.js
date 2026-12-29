// EZ-Tree 1.1.0 (https://github.com/dgreenheck/ez-tree) Copyright (c) Daniel Greenheck, MIT License. See LICENSE.
// 木の枝と葉の位置を作る部分だけを取り出したもの(写真のテクスチャと見本の設定は除いた)

// p/package/src/lib/tree.js
import * as THREE3 from "three";

// p/package/src/lib/rng.js
var RNG = class {
  m_w = 123456789;
  m_z = 987654321;
  mask = 4294967295;
  constructor(seed) {
    this.m_w = 123456789 + seed & this.mask;
    this.m_z = 987654321 - seed & this.mask;
  }
  /**
   * Returns a random number between min and max
   */
  random(max = 1, min = 0) {
    this.m_z = 36969 * (this.m_z & 65535) + (this.m_z >> 16) & this.mask;
    this.m_w = 18e3 * (this.m_w & 65535) + (this.m_w >> 16) & this.mask;
    let result = (this.m_z << 16) + (this.m_w & 65535) >>> 0;
    result /= 4294967296;
    return (max - min) * result + min;
  }
};

// p/package/src/lib/branch.js
import * as THREE from "three";
var Branch = class {
  /**
   * Generates a new branch
   * @param {THREE.Vector3} origin The starting point of the branch
   * @param {THREE.Euler} orientation The starting orientation of the branch
   * @param {number} length The length of the branch
   * @param {number} radius The radius of the branch at its starting point
   */
  constructor(origin = new THREE.Vector3(), orientation = new THREE.Euler(), length = 0, radius = 0, level = 0, sectionCount = 0, segmentCount = 0) {
    this.origin = origin.clone();
    this.orientation = orientation.clone();
    this.length = length;
    this.radius = radius;
    this.level = level;
    this.sectionCount = sectionCount;
    this.segmentCount = segmentCount;
  }
};

// p/package/src/lib/enums.js
var BarkType = {
  Birch: "birch",
  Oak: "oak",
  Pine: "pine",
  Willow: "willow"
};
var Billboard = {
  Single: "single",
  Double: "double"
};
var LeafType = {
  Ash: "ash",
  Aspen: "aspen",
  Pine: "pine",
  Oak: "oak"
};
var TreeType = {
  Deciduous: "deciduous",
  Evergreen: "evergreen"
};

// p/package/src/lib/options.js
var TreeOptions = class {
  constructor() {
    this.seed = 0;
    this.type = TreeType.Deciduous;
    this.bark = {
      // The bark texture
      type: BarkType.Oak,
      // Tint of the tree trunk
      tint: 16777215,
      // Use face normals for shading instead of vertex normals
      flatShading: false,
      // Apply texture to bark
      textured: true,
      // Scale for the texture
      textureScale: { x: 1, y: 1 }
    };
    this.branch = {
      // Number of branch recursion levels. 0 = trunk only
      levels: 3,
      // Angle of the child branches relative to the parent branch (degrees)
      angle: {
        1: 70,
        2: 60,
        3: 60
      },
      // Number of children per branch level
      children: {
        0: 7,
        1: 7,
        2: 5
      },
      // External force encouraging tree growth in a particular direction
      force: {
        direction: { x: 0, y: 1, z: 0 },
        strength: 0.01
      },
      // Amount of curling/twisting at each branch level
      gnarliness: {
        0: 0.15,
        1: 0.2,
        2: 0.3,
        3: 0.02
      },
      // Length of each branch level
      length: {
        0: 20,
        1: 20,
        2: 10,
        3: 1
      },
      // Radius of each branch level
      radius: {
        0: 1.5,
        1: 0.7,
        2: 0.7,
        3: 0.7
      },
      // Number of sections per branch level
      sections: {
        0: 12,
        1: 10,
        2: 8,
        3: 6
      },
      // Number of radial segments per branch level
      segments: {
        0: 8,
        1: 6,
        2: 4,
        3: 3
      },
      // Defines where child branches start forming on the parent branch
      start: {
        1: 0.4,
        2: 0.3,
        3: 0.3
      },
      // Taper at each branch level
      taper: {
        0: 0.7,
        1: 0.7,
        2: 0.7,
        3: 0.7
      },
      // Amount of twist at each branch level
      twist: {
        0: 0,
        1: 0,
        2: 0,
        3: 0
      }
    };
    this.leaves = {
      // Leaf texture to use
      type: LeafType.Oak,
      // Whether to use single or double/perpendicular billboards
      billboard: Billboard.Double,
      // Angle of leaves relative to parent branch (degrees)
      angle: 10,
      // Number of leaves
      count: 1,
      // Where leaves start to grow on the length of the branch (0 to 1)
      start: 0,
      // Size of the leaves
      size: 2.5,
      // Variance in leaf size between each instance
      sizeVariance: 0.7,
      // Tint color for the leaves
      tint: 16777215,
      // Controls transparency of leaf texture
      alphaTest: 0.5
    };
    this.trellis = {
      // Whether trellis is enabled
      enabled: false,
      // Position of trellis (z is distance from tree)
      position: { x: 0, y: 0, z: -2 },
      // Width of trellis grid (X direction)
      width: 10,
      // Height of trellis grid (Y direction)
      height: 20,
      // Distance between grid lines
      spacing: 2,
      // Force parameters
      force: {
        // How strongly branches bend toward trellis
        strength: 0.02,
        // Maximum distance at which trellis affects branches
        maxDistance: 3,
        // Distance falloff exponent (1 = linear, 2 = quadratic)
        falloff: 1
      },
      // Radius of trellis cylinders
      cylinderRadius: 0.05,
      // Whether to show trellis geometry
      visible: true,
      // Color of trellis
      color: 9127187
    };
  }
  /**
   * Copies the values from source into this object
   * @param {TreeOptions} source 
   */
  copy(source, target = this) {
    for (let key in source) {
      if (source.hasOwnProperty(key) && target.hasOwnProperty(key)) {
        if (typeof source[key] === "object" && source[key] !== null) {
          this.copy(source[key], target[key]);
        } else {
          target[key] = source[key];
        }
      }
    }
  }
};

// stub:./presets/index
var loadPreset = () => {
  throw new Error("presets are not included");
};

// stub:./textures
var getBarkTexture = () => null;
var getLeafTexture = () => null;

// p/package/src/lib/trellis.js
import * as THREE2 from "three";
var Trellis = class extends THREE2.Group {
  /**
   * @param {Object} options Trellis configuration
   */
  constructor(options) {
    super();
    this.name = "Trellis";
    this.options = options;
    this.material = null;
    this.hCylinderGeo = null;
    this.vCylinderGeo = null;
  }
  /**
   * Generate the trellis geometry
   */
  generate() {
    const t = this.options;
    this.dispose();
    this.material = new THREE2.MeshStandardMaterial({
      color: t.color,
      roughness: 0.8
    });
    this.hCylinderGeo = new THREE2.CylinderGeometry(
      t.cylinderRadius,
      t.cylinderRadius,
      t.width,
      8
    );
    this.hCylinderGeo.rotateZ(Math.PI / 2);
    this.vCylinderGeo = new THREE2.CylinderGeometry(
      t.cylinderRadius,
      t.cylinderRadius,
      t.height,
      8
    );
    const hLineCount = Math.floor(t.height / t.spacing) + 1;
    for (let i = 0; i < hLineCount; i++) {
      const y = i * t.spacing;
      const mesh = new THREE2.Mesh(this.hCylinderGeo, this.material);
      mesh.position.set(t.position.x, t.position.y + y, t.position.z);
      this.add(mesh);
    }
    const vLineCount = Math.floor(t.width / t.spacing) + 1;
    for (let i = 0; i < vLineCount; i++) {
      const x = -t.width / 2 + i * t.spacing;
      const mesh = new THREE2.Mesh(this.vCylinderGeo, this.material);
      mesh.position.set(t.position.x + x, t.position.y + t.height / 2, t.position.z);
      this.add(mesh);
    }
  }
  /**
   * Find the nearest point on the trellis grid to a given position
   * @param {THREE.Vector3} position
   * @returns {THREE.Vector3}
   */
  getNearestPoint(position) {
    const t = this.options;
    const trellisX = t.position.x;
    const trellisY = t.position.y;
    const trellisZ = t.position.z;
    const minX = trellisX - t.width / 2;
    const maxX = trellisX + t.width / 2;
    const minY = trellisY;
    const maxY = trellisY + t.height;
    const clampedX = Math.max(minX, Math.min(maxX, position.x));
    const clampedY = Math.max(minY, Math.min(maxY, position.y));
    const nearestHLineY = Math.round((clampedY - minY) / t.spacing) * t.spacing + minY;
    const finalHLineY = Math.max(minY, Math.min(maxY, nearestHLineY));
    const nearestVLineX = Math.round((clampedX - minX) / t.spacing) * t.spacing + minX;
    const finalVLineX = Math.max(minX, Math.min(maxX, nearestVLineX));
    const pointOnHLine = new THREE2.Vector3(clampedX, finalHLineY, trellisZ);
    const pointOnVLine = new THREE2.Vector3(finalVLineX, clampedY, trellisZ);
    const distH = position.distanceTo(pointOnHLine);
    const distV = position.distanceTo(pointOnVLine);
    return distH < distV ? pointOnHLine : pointOnVLine;
  }
  /**
   * Clean up geometry and materials
   */
  dispose() {
    this.children.forEach((child) => {
      if (child.geometry) {
        child.geometry = null;
      }
    });
    this.clear();
    if (this.hCylinderGeo) {
      this.hCylinderGeo.dispose();
      this.hCylinderGeo = null;
    }
    if (this.vCylinderGeo) {
      this.vCylinderGeo.dispose();
      this.vCylinderGeo = null;
    }
    if (this.material) {
      this.material.dispose();
      this.material = null;
    }
  }
};

// p/package/src/lib/tree.js
var Tree = class extends THREE3.Group {
  /**
   * @type {RNG}
   */
  rng;
  /**
   * @type {TreeOptions}
   */
  options;
  /**
   * @type {Branch[]}
   */
  branchQueue = [];
  /**
   * @param {TreeOptions} params
   */
  constructor(options = new TreeOptions()) {
    super();
    this.name = "Tree";
    this.branchesMesh = new THREE3.Mesh();
    this.leavesMesh = new THREE3.Mesh();
    this.trellisMesh = null;
    this.add(this.branchesMesh);
    this.add(this.leavesMesh);
    this.options = options;
  }
  update(elapsedTime) {
    const leafShader = this.leavesMesh.material.userData.shader;
    if (leafShader) {
      leafShader.uniforms.uTime.value = elapsedTime;
    }
  }
  /**
   * Loads a preset tree from JSON 
   * @param {string} preset 
   */
  loadPreset(name) {
    const json = loadPreset(name);
    this.loadFromJson(json);
  }
  /**
   * Loads a tree from JSON
   * @param {TreeOptions} json 
   */
  loadFromJson(json) {
    this.options.copy(json);
    this.generate();
  }
  /**
   * Generate a new tree
   */
  generate() {
    this.branches = {
      verts: [],
      normals: [],
      indices: [],
      uvs: [],
      windFactor: []
    };
    this.leaves = {
      verts: [],
      normals: [],
      indices: [],
      uvs: []
    };
    this.rng = new RNG(this.options.seed);
    this.branchQueue.push(
      new Branch(
        new THREE3.Vector3(),
        new THREE3.Euler(),
        this.options.branch.length[0],
        this.options.branch.radius[0],
        0,
        this.options.branch.sections[0],
        this.options.branch.segments[0]
      )
    );
    while (this.branchQueue.length > 0) {
      const branch = this.branchQueue.shift();
      this.generateBranch(branch);
    }
    this.createBranchesGeometry();
    this.createLeavesGeometry();
    this.createTrellis();
  }
  /**
   * Generates a new branch
   * @param {Branch} branch
   * @returns
   */
  generateBranch(branch) {
    const indexOffset = this.branches.verts.length / 3;
    let sectionOrientation = branch.orientation.clone();
    let sectionOrigin = branch.origin.clone();
    let sectionLength = branch.length / branch.sectionCount / (this.options.type === "Deciduous" ? this.options.branch.levels - 1 : 1);
    let sections = [];
    for (let i = 0; i <= branch.sectionCount; i++) {
      let sectionRadius = branch.radius;
      if (i === branch.sectionCount && branch.level === this.options.branch.levels) {
        sectionRadius = 1e-3;
      } else if (this.options.type === TreeType.Deciduous) {
        sectionRadius *= 1 - this.options.branch.taper[branch.level] * (i / branch.sectionCount);
      } else if (this.options.type === TreeType.Evergreen) {
        sectionRadius *= 1 - i / branch.sectionCount;
      }
      let first;
      for (let j = 0; j < branch.segmentCount; j++) {
        let angle = 2 * Math.PI * j / branch.segmentCount;
        const vertex = new THREE3.Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(sectionRadius).applyEuler(sectionOrientation).add(sectionOrigin);
        const normal = new THREE3.Vector3(Math.cos(angle), 0, Math.sin(angle)).applyEuler(sectionOrientation).normalize();
        const uv = new THREE3.Vector2(
          j / branch.segmentCount,
          i % 2 === 0 ? 0 : 1
        );
        this.branches.verts.push(...Object.values(vertex));
        this.branches.normals.push(...Object.values(normal));
        this.branches.uvs.push(...Object.values(uv));
        if (j === 0) {
          first = { vertex, normal, uv };
        }
      }
      this.branches.verts.push(...Object.values(first.vertex));
      this.branches.normals.push(...Object.values(first.normal));
      this.branches.uvs.push(1, first.uv.y);
      sections.push({
        origin: sectionOrigin.clone(),
        orientation: sectionOrientation.clone(),
        radius: sectionRadius
      });
      sectionOrigin.add(
        new THREE3.Vector3(0, sectionLength, 0).applyEuler(sectionOrientation)
      );
      const gnarliness = Math.max(1, 1 / Math.sqrt(sectionRadius)) * this.options.branch.gnarliness[branch.level];
      sectionOrientation.x += this.rng.random(gnarliness, -gnarliness);
      sectionOrientation.z += this.rng.random(gnarliness, -gnarliness);
      const qSection = new THREE3.Quaternion().setFromEuler(sectionOrientation);
      const qTwist = new THREE3.Quaternion().setFromAxisAngle(
        new THREE3.Vector3(0, 1, 0),
        this.options.branch.twist[branch.level]
      );
      const qForce = new THREE3.Quaternion().setFromUnitVectors(
        new THREE3.Vector3(0, 1, 0),
        new THREE3.Vector3().copy(this.options.branch.force.direction)
      );
      qSection.multiply(qTwist);
      qSection.rotateTowards(
        qForce,
        this.options.branch.force.strength / sectionRadius
      );
      if (this.options.trellis.enabled) {
        const trellisResult = this.calculateTrellisForce(sectionOrigin, sectionRadius);
        if (trellisResult) {
          const qTrellis = new THREE3.Quaternion().setFromUnitVectors(
            new THREE3.Vector3(0, 1, 0),
            trellisResult.direction
          );
          qSection.rotateTowards(qTrellis, trellisResult.strength);
        }
      }
      sectionOrientation.setFromQuaternion(qSection);
    }
    this.generateBranchIndices(indexOffset, branch);
    if (this.options.type === "deciduous") {
      const lastSection = sections[sections.length - 1];
      if (branch.level < this.options.branch.levels) {
        this.branchQueue.push(
          new Branch(
            lastSection.origin,
            lastSection.orientation,
            this.options.branch.length[branch.level + 1],
            lastSection.radius,
            branch.level + 1,
            // Section count and segment count must be same as parent branch
            // since the child branch is growing from the end of the parent branch
            branch.sectionCount,
            branch.segmentCount
          )
        );
      } else {
        this.generateLeaf(lastSection.origin, lastSection.orientation);
      }
    }
    if (branch.level === this.options.branch.levels) {
      this.generateLeaves(sections);
    } else if (branch.level < this.options.branch.levels) {
      this.generateChildBranches(
        this.options.branch.children[branch.level],
        branch.level + 1,
        sections
      );
    }
  }
  /**
   * Generate branches from a parent branch
   * @param {number} count The number of child branches to generate
   * @param {number} level The level of the child branches
   * @param {{
   *  origin: THREE.Vector3,
   *  orientation: THREE.Euler,
   *  radius: number
   * }[]} sections The parent branch's sections
   * @returns
   */
  generateChildBranches(count, level, sections) {
    const radialOffset = this.rng.random();
    for (let i = 0; i < count; i++) {
      let childBranchStart = this.rng.random(1, this.options.branch.start[level]);
      const sectionIndex = Math.floor(childBranchStart * (sections.length - 1));
      let sectionA, sectionB;
      sectionA = sections[sectionIndex];
      if (sectionIndex === sections.length - 1) {
        sectionB = sectionA;
      } else {
        sectionB = sections[sectionIndex + 1];
      }
      const alpha = (childBranchStart - sectionIndex / (sections.length - 1)) / (1 / (sections.length - 1));
      const childBranchOrigin = new THREE3.Vector3().lerpVectors(
        sectionA.origin,
        sectionB.origin,
        alpha
      );
      const childBranchRadius = this.options.branch.radius[level] * ((1 - alpha) * sectionA.radius + alpha * sectionB.radius);
      const qA = new THREE3.Quaternion().setFromEuler(sectionA.orientation);
      const qB = new THREE3.Quaternion().setFromEuler(sectionB.orientation);
      const parentOrientation = new THREE3.Euler().setFromQuaternion(
        qB.slerp(qA, alpha)
      );
      const radialAngle = 2 * Math.PI * (radialOffset + i / count);
      const q1 = new THREE3.Quaternion().setFromAxisAngle(
        new THREE3.Vector3(1, 0, 0),
        this.options.branch.angle[level] / (180 / Math.PI)
      );
      const q2 = new THREE3.Quaternion().setFromAxisAngle(
        new THREE3.Vector3(0, 1, 0),
        radialAngle
      );
      const q3 = new THREE3.Quaternion().setFromEuler(parentOrientation);
      const childBranchOrientation = new THREE3.Euler().setFromQuaternion(
        q3.multiply(q2.multiply(q1))
      );
      let childBranchLength = this.options.branch.length[level] * (this.options.type === TreeType.Evergreen ? 1 - childBranchStart : 1);
      this.branchQueue.push(
        new Branch(
          childBranchOrigin,
          childBranchOrientation,
          childBranchLength,
          childBranchRadius,
          level,
          this.options.branch.sections[level],
          this.options.branch.segments[level]
        )
      );
    }
  }
  /**
   * Logic for spawning child branches from a parent branch's section
   * @param {{
  *  origin: THREE.Vector3,
  *  orientation: THREE.Euler,
  *  radius: number
  * }[]} sections The parent branch's sections
  * @returns
  */
  generateLeaves(sections) {
    const radialOffset = this.rng.random();
    for (let i = 0; i < this.options.leaves.count; i++) {
      let leafStart = this.rng.random(1, this.options.leaves.start);
      const sectionIndex = Math.floor(leafStart * (sections.length - 1));
      let sectionA, sectionB;
      sectionA = sections[sectionIndex];
      if (sectionIndex === sections.length - 1) {
        sectionB = sectionA;
      } else {
        sectionB = sections[sectionIndex + 1];
      }
      const alpha = (leafStart - sectionIndex / (sections.length - 1)) / (1 / (sections.length - 1));
      const leafOrigin = new THREE3.Vector3().lerpVectors(
        sectionA.origin,
        sectionB.origin,
        alpha
      );
      const qA = new THREE3.Quaternion().setFromEuler(sectionA.orientation);
      const qB = new THREE3.Quaternion().setFromEuler(sectionB.orientation);
      const parentOrientation = new THREE3.Euler().setFromQuaternion(
        qB.slerp(qA, alpha)
      );
      const radialAngle = 2 * Math.PI * (radialOffset + i / this.options.leaves.count);
      const q1 = new THREE3.Quaternion().setFromAxisAngle(
        new THREE3.Vector3(1, 0, 0),
        this.options.leaves.angle / (180 / Math.PI)
      );
      const q2 = new THREE3.Quaternion().setFromAxisAngle(
        new THREE3.Vector3(0, 1, 0),
        radialAngle
      );
      const q3 = new THREE3.Quaternion().setFromEuler(parentOrientation);
      const leafOrientation = new THREE3.Euler().setFromQuaternion(
        q3.multiply(q2.multiply(q1))
      );
      this.generateLeaf(leafOrigin, leafOrientation);
    }
  }
  /**
  * Generates a leaves
  * @param {THREE.Vector3} origin The starting point of the branch
  * @param {THREE.Euler} orientation The starting orientation of the branch
  */
  generateLeaf(origin, orientation) {
    let i = this.leaves.verts.length / 3;
    let leafSize = this.options.leaves.size * (1 + this.rng.random(
      this.options.leaves.sizeVariance,
      -this.options.leaves.sizeVariance
    ));
    const W = leafSize;
    const L = leafSize;
    const createLeaf = (rotation) => {
      const v = [
        new THREE3.Vector3(-W / 2, L, 0),
        new THREE3.Vector3(-W / 2, 0, 0),
        new THREE3.Vector3(W / 2, 0, 0),
        new THREE3.Vector3(W / 2, L, 0)
      ].map(
        (v2) => v2.applyEuler(new THREE3.Euler(0, rotation, 0)).applyEuler(orientation).add(origin)
      );
      this.leaves.verts.push(
        v[0].x,
        v[0].y,
        v[0].z,
        v[1].x,
        v[1].y,
        v[1].z,
        v[2].x,
        v[2].y,
        v[2].z,
        v[3].x,
        v[3].y,
        v[3].z
      );
      const n = new THREE3.Vector3(0, 0, 1).applyEuler(orientation);
      this.leaves.normals.push(
        n.x,
        n.y,
        n.z,
        n.x,
        n.y,
        n.z,
        n.x,
        n.y,
        n.z,
        n.x,
        n.y,
        n.z
      );
      this.leaves.uvs.push(0, 1, 0, 0, 1, 0, 1, 1);
      this.leaves.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
      i += 4;
    };
    createLeaf(0);
    if (this.options.leaves.billboard === Billboard.Double) {
      createLeaf(Math.PI / 2);
    }
  }
  /**
   * Generates the indices for branch geometry
   * @param {Branch} branch
   */
  generateBranchIndices(indexOffset, branch) {
    let v1, v2, v3, v4;
    const N = branch.segmentCount + 1;
    for (let i = 0; i < branch.sectionCount; i++) {
      for (let j = 0; j < branch.segmentCount; j++) {
        v1 = indexOffset + i * N + j;
        v2 = indexOffset + i * N + (j + 1);
        v3 = v1 + N;
        v4 = v2 + N;
        this.branches.indices.push(v1, v3, v2, v2, v3, v4);
      }
    }
  }
  /**
   * Generates the geometry for the branches
   */
  createBranchesGeometry() {
    const g = new THREE3.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE3.BufferAttribute(new Float32Array(this.branches.verts), 3)
    );
    g.setAttribute(
      "normal",
      new THREE3.BufferAttribute(new Float32Array(this.branches.normals), 3)
    );
    g.setAttribute(
      "uv",
      new THREE3.BufferAttribute(new Float32Array(this.branches.uvs), 2)
    );
    g.setIndex(
      new THREE3.BufferAttribute(new Uint16Array(this.branches.indices), 1)
    );
    g.computeBoundingSphere();
    const mat = new THREE3.MeshPhongMaterial({
      name: "branches",
      flatShading: this.options.bark.flatShading,
      color: new THREE3.Color(this.options.bark.tint)
    });
    if (this.options.bark.textured) {
      mat.aoMap = getBarkTexture(this.options.bark.type, "ao", this.options.bark.textureScale);
      mat.map = getBarkTexture(this.options.bark.type, "color", this.options.bark.textureScale);
      mat.normalMap = getBarkTexture(this.options.bark.type, "normal", this.options.bark.textureScale);
      mat.roughnessMap = getBarkTexture(this.options.bark.type, "roughness", this.options.bark.textureScale);
    }
    this.branchesMesh.geometry.dispose();
    this.branchesMesh.geometry = g;
    this.branchesMesh.material.dispose();
    this.branchesMesh.material = mat;
    this.branchesMesh.castShadow = true;
    this.branchesMesh.receiveShadow = true;
  }
  /**
   * Generates the geometry for the leaves
   */
  createLeavesGeometry() {
    const g = new THREE3.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE3.BufferAttribute(new Float32Array(this.leaves.verts), 3)
    );
    g.setAttribute(
      "uv",
      new THREE3.BufferAttribute(new Float32Array(this.leaves.uvs), 2)
    );
    g.setIndex(
      new THREE3.BufferAttribute(new Uint16Array(this.leaves.indices), 1)
    );
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mat = new THREE3.MeshPhongMaterial({
      name: "leaves",
      map: getLeafTexture(this.options.leaves.type),
      color: new THREE3.Color(this.options.leaves.tint),
      side: THREE3.DoubleSide,
      alphaTest: this.options.leaves.alphaTest,
      dithering: true
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWindStrength = { value: new THREE3.Vector3(0.5, 0, 0.5) };
      shader.uniforms.uWindFrequency = { value: 0.5 };
      shader.uniforms.uWindScale = { value: 70 };
      shader.vertexShader = `
        uniform float uTime;
        uniform vec3 uWindStrength;
        uniform float uWindFrequency;
        uniform float uWindScale;
        ` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        `void main() {`,
        `
        // GLSL Simplex Noise 3D
        // Source: https://github.com/ashima/webgl-noise

        vec3 mod289(vec3 x) {
            return x - floor(x * (1.0 / 289.0)) * 289.0;
        }

        vec4 mod289(vec4 x) {
            return x - floor(x * (1.0 / 289.0)) * 289.0;
        }

        vec4 permute(vec4 x) {
            return mod289(((x*34.0)+1.0)*x);
        }

        vec4 taylorInvSqrt(vec4 r) {
            return 1.79284291400159 - 0.85373472095314 * r;
        }

        vec3 fade(vec3 t) {
            return t*t*t*(t*(t*6.0-15.0)+10.0);
        }

        // Classic Simplex Noise 3D
        float simplex3(vec3 v) {
            const vec2  C = vec2(1.0/6.0, 1.0/3.0);
            const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);

            // First corner
            vec3 i  = floor(v + dot(v, C.yyy) );
            vec3 x0 = v - i + dot(i, C.xxx);

            // Other corners
            vec3 g = step(x0.yzx, x0.xyz);
            vec3 l = 1.0 - g;
            vec3 i1 = min( g.xyz, l.zxy );
            vec3 i2 = max( g.xyz, l.zxy );

            //  x0 = x0 - 0. + 0.0 * C 
            vec3 x1 = x0 - i1 + C.xxx;
            vec3 x2 = x0 - i2 + C.yyy; // 2.0 * C.x = 1/3 = C.y
            vec3 x3 = x0 - D.yyy;      // -1.0 + 3.0 * C.x = -0.5

            // Permutations
            i = mod289(i);
            vec4 p = permute( permute( permute( 
                        i.z + vec4(0.0, i1.z, i2.z, 1.0 ))
                      + i.y + vec4(0.0, i1.y, i2.y, 1.0 )) 
                      + i.x + vec4(0.0, i1.x, i2.x, 1.0 ));

            // Gradients: 7x7 points over a square, mapped onto an octahedron.
            // The ring size 17*17 = 289 is close to the mapping's singularity.
            float n_ = 0.142857142857; // 1.0/7.0
            vec3  ns = n_ * D.wyz - D.xzx;

            vec4 j = p - 49.0 * floor(p * ns.z * ns.z);  //  mod(p,7*7)

            vec4 x_ = floor(j * ns.z);
            vec4 y_ = floor(j - 7.0 * x_ );    // mod(j,N)

            vec4 x = x_ *ns.x + ns.yyyy;
            vec4 y = y_ *ns.x + ns.yyyy;
            vec4 h = 1.0 - abs(x) - abs(y);

            vec4 b0 = vec4( x.xy, y.xy );
            vec4 b1 = vec4( x.zw, y.zw );

            vec4 s0 = floor(b0)*2.0 + 1.0;
            vec4 s1 = floor(b1)*2.0 + 1.0;
            vec4 sh = -step(h, vec4(0.0));

            vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy ;
            vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww ;

            vec3 g0 = vec3(a0.xy,h.x);
            vec3 g1 = vec3(a0.zw,h.y);
            vec3 g2 = vec3(a1.xy,h.z);
            vec3 g3 = vec3(a1.zw,h.w);

            // Normalise gradients
            vec4 norm = taylorInvSqrt(vec4(dot(g0,g0), dot(g1,g1), dot(g2,g2), dot(g3,g3)));
            g0 *= norm.x;
            g1 *= norm.y;
            g2 *= norm.z;
            g3 *= norm.w;

            // Mix contributions from the four corners
            vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
            m = m * m;
            return 42.0 * dot( m*m, vec4( dot(g0,x0), dot(g1,x1), 
                                          dot(g2,x2), dot(g3,x3) ) );
        }
          
        void main() {`
      );
      shader.vertexShader = shader.vertexShader.replace(
        `#include <project_vertex>`,
        `
        vec4 mvPosition = vec4(transformed, 1.0);

        float windOffset = 2.0 * 3.14 * simplex3(mvPosition.xyz / uWindScale);
        vec3 windSway = uv.y * uWindStrength * (
          0.5 * sin(uTime * uWindFrequency + windOffset) +
          0.3 * sin(2.0 * uTime * uWindFrequency + 1.3 * windOffset) +
          0.2 * sin(5.0 * uTime * uWindFrequency + 1.5 * windOffset)
        );
        mvPosition.xyz += windSway;

        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
        `
      );
      mat.userData.shader = shader;
    };
    this.leavesMesh.geometry.dispose();
    this.leavesMesh.geometry = g;
    this.leavesMesh.material.dispose();
    this.leavesMesh.material = mat;
    this.leavesMesh.castShadow = true;
    this.leavesMesh.receiveShadow = true;
  }
  /**
   * Create or update the trellis geometry
   */
  createTrellis() {
    if (this.trellisMesh) {
      this.remove(this.trellisMesh);
      this.trellisMesh.dispose();
      this.trellisMesh = null;
    }
    if (this.options.trellis.enabled && this.options.trellis.visible) {
      this.trellisMesh = new Trellis(this.options.trellis);
      this.trellisMesh.generate();
      this.add(this.trellisMesh);
    }
  }
  /**
   * Find the nearest point on the trellis grid to a given position
   * @param {THREE.Vector3} position
   * @returns {THREE.Vector3}
   */
  getNearestTrellisPoint(position) {
    const t = this.options.trellis;
    const trellisX = t.position.x;
    const trellisY = t.position.y;
    const trellisZ = t.position.z;
    const minX = trellisX - t.width / 2;
    const maxX = trellisX + t.width / 2;
    const minY = trellisY;
    const maxY = trellisY + t.height;
    const clampedX = Math.max(minX, Math.min(maxX, position.x));
    const clampedY = Math.max(minY, Math.min(maxY, position.y));
    const nearestHLineY = Math.round((clampedY - minY) / t.spacing) * t.spacing + minY;
    const finalHLineY = Math.max(minY, Math.min(maxY, nearestHLineY));
    const nearestVLineX = Math.round((clampedX - minX) / t.spacing) * t.spacing + minX;
    const finalVLineX = Math.max(minX, Math.min(maxX, nearestVLineX));
    const pointOnHLine = new THREE3.Vector3(clampedX, finalHLineY, trellisZ);
    const pointOnVLine = new THREE3.Vector3(finalVLineX, clampedY, trellisZ);
    const distH = position.distanceTo(pointOnHLine);
    const distV = position.distanceTo(pointOnVLine);
    return distH < distV ? pointOnHLine : pointOnVLine;
  }
  /**
   * Calculate the force vector toward the nearest trellis point
   * @param {THREE.Vector3} position Current section position
   * @param {number} radius Current section radius
   * @returns {{ direction: THREE.Vector3, strength: number } | null}
   */
  calculateTrellisForce(position, radius) {
    const trellis = this.options.trellis;
    const nearestPoint = this.getNearestTrellisPoint(position);
    const distance = position.distanceTo(nearestPoint);
    if (distance > trellis.force.maxDistance) return null;
    if (distance < 1e-3) return null;
    const direction = new THREE3.Vector3().subVectors(nearestPoint, position).normalize();
    const distanceFactor = 1 - Math.pow(
      distance / trellis.force.maxDistance,
      trellis.force.falloff
    );
    const strength = trellis.force.strength * distanceFactor / radius;
    return { direction, strength };
  }
  get vertexCount() {
    return (this.branches.verts.length + this.leaves.verts.length) / 3;
  }
  get triangleCount() {
    return (this.branches.indices.length + this.leaves.indices.length) / 3;
  }
};
export {
  Billboard,
  Tree,
  TreeType
};
