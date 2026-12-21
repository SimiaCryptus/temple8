/**
 * 3D Workbench Model — Temple8
 * A machined dark-slate classical temple / report forge: stepped stylobate
 * plinth, four illuminated dialect pillars (Jinja2, Handlebars, Liquid,
 * Mustache), a brushed-brass triangular pediment, and a levitating golden
 * figure-8 portable-IR emblem rotating at the heart of the colonnade.
 */
export default function createModel(THREE, opts = {}) {
  const accent = opts.accent ?? 0x38bdf8;
  const group = new THREE.Group();
  group.name = 'Temple8Model';

  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.6,
    roughness: 0.36,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.65,
    roughness: 0.3,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdca84e,
    metalness: 0.85,
    roughness: 0.22,
  });
  const goldGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.65,
    metalness: 0.55,
    roughness: 0.2,
  });

  // Two-tier stepped temple stylobate base
  const lowerBase = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.07, 0.82), slateMat);
  lowerBase.position.set(0, 0.035, 0);
  group.add(lowerBase);

  const upperBase = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.06, 0.7), trimMat);
  upperBase.position.set(0, 0.1, 0);
  group.add(upperBase);

  // Four glowing dialect pillars (Jinja2, Handlebars, Liquid, Mustache)
  const pillarColors = [accent, 0x818cf8, 0x34d399, 0x38bdf8];
  const pillarPositions = [
    [-0.36, 0.37, 0.22],
    [0.36, 0.37, 0.22],
    [-0.36, 0.37, -0.22],
    [0.36, 0.37, -0.22],
  ];

  const pillars = pillarPositions.map((pos, idx) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(pos[0], pos[1], pos[2]);

    const colMat = new THREE.MeshStandardMaterial({
      color: pillarColors[idx],
      emissive: pillarColors[idx],
      emissiveIntensity: 0.42,
      metalness: 0.45,
      roughness: 0.26,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.48, 16), colMat);
    pGroup.add(shaft);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.032, 0.13), brassMat);
    cap.position.y = 0.255;
    pGroup.add(cap);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.032, 0.13), brassMat);
    foot.position.y = -0.255;
    pGroup.add(foot);

    group.add(pGroup);
    return { mesh: shaft, mat: colMat };
  });

  // Architrave beam & triangular pediment roof
  const architrave = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.055, 0.72), slateMat);
  architrave.position.set(0, 0.655, 0);
  group.add(architrave);

  const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.024, 0.76), brassMat);
  roofTrim.position.set(0, 0.695, 0);
  group.add(roofTrim);

  // Triangular prism pediment using 3-sided cylinder rotated horizontally
  const pediment = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.68, 3), slateMat);
  pediment.rotation.x = Math.PI / 2;
  pediment.rotation.z = Math.PI / 6;
  pediment.scale.set(1.55, 1, 0.56);
  pediment.position.set(0, 0.785, 0);
  group.add(pediment);

  // Glowing golden figure-8 (t8ir portable template core) floating at center
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 0.39, 0);
  group.add(coreGroup);

  const upperLoop = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.022, 12, 32), goldGlowMat);
  upperLoop.position.y = 0.085;
  coreGroup.add(upperLoop);

  const lowerLoop = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.024, 12, 32), goldGlowMat);
  lowerLoop.position.y = -0.088;
  coreGroup.add(lowerLoop);

  // Orbiting data-source gems around the core (CSV, YAML, JSON, SQL)
  const gemColors = [accent, 0xa78bfa, 0x34d399, 0xfbbf24];
  const orbitGroup = new THREE.Group();
  orbitGroup.position.set(0, 0.39, 0);
  group.add(orbitGroup);

  const gems = gemColors.map((color, idx) => {
    const angle = (idx / gemColors.length) * Math.PI * 2;
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.75,
      metalness: 0.25,
      roughness: 0.2,
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), mat);
    gem.position.set(Math.cos(angle) * 0.22, 0, Math.sin(angle) * 0.22);
    orbitGroup.add(gem);
    return { gem, baseAngle: angle };
  });

  return {
    group,
    animate(t, _dt, state = {}) {
      const speed = state.hovered || state.selected ? 1.85 : 0.75;
      coreGroup.rotation.y = t * 0.8 * speed;
      coreGroup.position.y = 0.39 + Math.sin(t * 2.1 * speed) * 0.026;

      for (let i = 0; i < gems.length; i++) {
        const { gem, baseAngle } = gems[i];
        const a = baseAngle - t * 1.1 * speed;
        gem.position.set(
          Math.cos(a) * 0.23,
          Math.sin(t * 2.4 + i * 1.5) * 0.075,
          Math.sin(a) * 0.23
        );
        gem.rotation.y = t * 1.6 * speed;
      }

      for (let i = 0; i < pillars.length; i++) {
        pillars[i].mat.emissiveIntensity = 0.35 + 0.18 * Math.sin(t * 1.8 + i * 1.2);
      }
    },
  };
}
