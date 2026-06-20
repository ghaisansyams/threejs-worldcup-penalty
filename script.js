(function () {
  const GOAL_HALF_WIDTH = 2.75;
  const GOAL_MIN_Y = 0.18;
  const GOAL_MAX_Y = 2.35;
  const GOAL_Z = -16;
  const AIM_PLANE_Z = -15.6;
  const SPOT_Z = 0;
  const TOTAL_KICKS = 5;

  let scene, camera, renderer, clock;
  let pitch, ball, ballGroup, keeper, keeperParts;
  let aimMarker, aimPoint = new THREE.Vector3(0, 1.2, AIM_PLANE_Z);
  let aimPlaneMesh, raycaster, mouseNDC;
  let lightTowers = [];

  let phase = 'idle'; // idle | aiming | ready | flying | result
  let role = 'kicker'; // kicker | keeper
  let power = 0, powerDir = 1, powerLockedAt = null;
  let kicksTaken = 0, goalsScored = 0, savesMade = 0;
  let flightT = 0, flightDuration = 0.55;
  let flightStart = new THREE.Vector3(), flightEnd = new THREE.Vector3();
  let keeperStart = new THREE.Vector3(), keeperTarget = new THREE.Vector3();
  let lastOutcome = null;
  const DIVE_DURATION_FRAC = 0.4;
  let playerDiveZone = null, diveStartFlightT = null;

  const kickCountEl = document.getElementById('kickCount');
  const goalLabelEl = document.getElementById('goalLabel');
  const goalCountEl = document.getElementById('goalCount');
  const resultEl = document.getElementById('result');
  const powerWrapEl = document.getElementById('powerWrap');
  const powerFillEl = document.getElementById('powerFill');
  const centerEl = document.getElementById('center');
  const introTextEl = document.getElementById('introText');
  const roleChoiceEl = document.getElementById('roleChoice');
  const hintEl = document.getElementById('hint');
  const diveHintEl = document.getElementById('diveHint');
  const startBtn = document.getElementById('startBtn');
  const switchRoleEl = document.getElementById('switchRole');
  const switchRoleLink = document.getElementById('switchRoleLink');
  const titleEl = centerEl.querySelector('h1');
  const DEFAULT_TITLE = titleEl.innerHTML;
  const DEFAULT_INTRO = 'Pilih peranmu di final Piala Dunia ini!';

  init();

  function init() {
    scene = new THREE.Scene();
    scene.background = makeSkyTexture();
    scene.fog = new THREE.Fog(0x0c2e22, 14, 42);

    camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 200);
    camera.position.set(0, 1.55, 4.2);
    camera.lookAt(0, 1.2, GOAL_Z);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(innerWidth, innerHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    document.body.appendChild(renderer.domElement);

    buildLights();
    buildPitch();
    buildGoal();
    buildKeeper();
    buildBall();
    buildAimMarker();
    buildStands();

    raycaster = new THREE.Raycaster();
    mouseNDC = new THREE.Vector2();

    window.addEventListener('resize', onResize);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    document.getElementById('chooseKicker').addEventListener('click', () => startMatch('kicker'));
    document.getElementById('chooseKeeper').addEventListener('click', () => startMatch('keeper'));
    startBtn.addEventListener('click', () => startMatch(role));
    switchRoleLink.addEventListener('click', (e) => {
      e.preventDefault();
      titleEl.innerHTML = DEFAULT_TITLE;
      introTextEl.textContent = DEFAULT_INTRO;
      roleChoiceEl.style.display = 'flex';
      startBtn.style.display = 'none';
      switchRoleEl.style.display = 'none';
    });

    clock = new THREE.Clock();
    animate();
  }

  function makeSkyTexture() {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 256;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#031019');
    grad.addColorStop(0.55, '#0a2a30');
    grad.addColorStop(1, '#0c3f33');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildLights() {
    const hemi = new THREE.HemisphereLight(0x8fb8ff, 0x0a2418, 0.7);
    scene.add(hemi);
    const moon = new THREE.DirectionalLight(0xcfe3ff, 0.5);
    moon.position.set(-6, 14, 6);
    scene.add(moon);

    const towerPositions = [[-9, 0, -20], [9, 0, -20], [-9, 0, 6], [9, 0, 6]];
    towerPositions.forEach(([x, , z]) => {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 9, 8),
        new THREE.MeshStandardMaterial({ color: 0x333333 })
      );
      pole.position.set(x, 4.5, z);
      scene.add(pole);

      const spot = new THREE.SpotLight(0xfff4d6, 2.2, 40, Math.PI / 6, 0.4, 1.2);
      spot.position.set(x, 9, z);
      spot.target.position.set(0, 0.5, GOAL_Z * 0.4);
      const isFrontTower = z > 0;
      spot.castShadow = isFrontTower;
      if (isFrontTower) {
        spot.shadow.mapSize.set(1024, 1024);
        spot.shadow.bias = -0.0015;
        spot.shadow.camera.near = 2;
        spot.shadow.camera.far = 30;
      }
      scene.add(spot);
      scene.add(spot.target);
      lightTowers.push(pole);
    });
  }

  function buildPitch() {
    const grassCanvas = document.createElement('canvas');
    grassCanvas.width = grassCanvas.height = 256;
    const ctx = grassCanvas.getContext('2d');
    ctx.fillStyle = '#1f7a3d';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(0, i * 16, 256, 16);
    }
    const grassTex = new THREE.CanvasTexture(grassCanvas);
    grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(6, 14);

    const pitchGeo = new THREE.PlaneGeometry(20, 40);
    pitch = new THREE.Mesh(pitchGeo, new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 }));
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(0, 0, GOAL_Z * 0.45);
    pitch.receiveShadow = true;
    scene.add(pitch);

    const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff });
    const boxPts = [
      [-3.6, 0.02, GOAL_Z], [3.6, 0.02, GOAL_Z],
      [3.6, 0.02, GOAL_Z + 5.5], [-3.6, 0.02, GOAL_Z + 5.5], [-3.6, 0.02, GOAL_Z]
    ];
    const boxGeo = new THREE.BufferGeometry().setFromPoints(boxPts.map(p => new THREE.Vector3(...p)));
    scene.add(new THREE.Line(boxGeo, lineMat));

    const spotGeo = new THREE.CircleGeometry(0.07, 16);
    const spotMesh = new THREE.Mesh(spotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    spotMesh.rotation.x = -Math.PI / 2;
    spotMesh.position.set(0, 0.015, SPOT_Z);
    scene.add(spotMesh);
  }

  function buildGoal() {
    const postMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const postGeo = new THREE.CylinderGeometry(0.07, 0.07, GOAL_MAX_Y + 0.15, 10);

    const postL = new THREE.Mesh(postGeo, postMat);
    postL.position.set(-GOAL_HALF_WIDTH, (GOAL_MAX_Y + 0.15) / 2, GOAL_Z);
    postL.castShadow = true;
    scene.add(postL);

    const postR = postL.clone();
    postR.position.x = GOAL_HALF_WIDTH;
    scene.add(postR);

    const barGeo = new THREE.CylinderGeometry(0.07, 0.07, GOAL_HALF_WIDTH * 2 + 0.14, 10);
    const bar = new THREE.Mesh(barGeo, postMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, GOAL_MAX_Y + 0.15, GOAL_Z);
    bar.castShadow = true;
    scene.add(bar);

    const netMat = new THREE.MeshBasicMaterial({ color: 0xdddddd, wireframe: true, transparent: true, opacity: 0.5 });
    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_HALF_WIDTH * 2, GOAL_MAX_Y + 0.15, 14, 8), netMat);
    backNet.position.set(0, (GOAL_MAX_Y + 0.15) / 2, GOAL_Z - 1.1);
    scene.add(backNet);

    const sideNetGeo = new THREE.PlaneGeometry(1.1, GOAL_MAX_Y + 0.15, 4, 8);
    const sideL = new THREE.Mesh(sideNetGeo, netMat);
    sideL.rotation.y = Math.PI / 2;
    sideL.position.set(-GOAL_HALF_WIDTH, (GOAL_MAX_Y + 0.15) / 2, GOAL_Z - 0.55);
    scene.add(sideL);
    const sideR = sideL.clone();
    sideR.position.x = GOAL_HALF_WIDTH;
    scene.add(sideR);

    const topNet = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_HALF_WIDTH * 2, 1.1, 14, 4), netMat);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(0, GOAL_MAX_Y + 0.15, GOAL_Z - 0.55);
    scene.add(topNet);
  }

  function buildKeeper() {
    const group = new THREE.Group();
    const kitMat = new THREE.MeshStandardMaterial({ color: 0xffd54a, roughness: 0.5 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc88a5a });
    const shortsMat = new THREE.MeshStandardMaterial({ color: 0x222222 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.55, 4, 8), kitMat);
    torso.position.y = 1.05;
    torso.castShadow = true;
    group.add(torso);

    const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.4, 4, 8), shortsMat);
    legs.position.y = 0.45;
    group.add(legs);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), skinMat);
    head.position.y = 1.62;
    head.castShadow = true;
    group.add(head);

    const armGeo = new THREE.CapsuleGeometry(0.1, 0.55, 4, 8);
    const armL = new THREE.Mesh(armGeo, kitMat);
    armL.position.set(-0.42, 1.15, 0);
    armL.rotation.z = Math.PI / 5;
    group.add(armL);
    const armR = armL.clone();
    armR.position.x = 0.42;
    armR.rotation.z = -Math.PI / 5;
    group.add(armR);

    group.position.set(0, 0, GOAL_Z + 0.35);
    scene.add(group);
    keeper = group;
    keeperParts = { torso, legs, head, armL, armR };
  }

  function makeBallTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f6f6f6';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#111111';
    function pentagon(cx, cy, r, rot) {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = rot + i * (Math.PI * 2 / 5) - Math.PI / 2;
        const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    pentagon(256, 120, 68, 0);
    pentagon(120, 300, 60, 0.6);
    pentagon(392, 300, 60, -0.6);
    pentagon(256, 460, 56, 1.1);
    pentagon(40, 120, 52, 0.2);
    pentagon(472, 120, 52, -0.2);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  function buildBall() {
    ballGroup = new THREE.Group();
    const geo = new THREE.SphereGeometry(0.22, 32, 32);
    const mat = new THREE.MeshStandardMaterial({ map: makeBallTexture(), roughness: 0.45, metalness: 0.05 });
    ball = new THREE.Mesh(geo, mat);
    ball.castShadow = true;
    ballGroup.add(ball);
    ballGroup.position.set(0, 0.22, SPOT_Z);
    scene.add(ballGroup);
  }

  function buildAimMarker() {
    aimMarker = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.025, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xff4444 })
    );
    scene.add(aimMarker);

    aimPlaneMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    aimPlaneMesh.position.set(0, 1.2, AIM_PLANE_Z);
    scene.add(aimPlaneMesh);
  }

  function makeCrowdTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1c3a52';
    ctx.fillRect(0, 0, 256, 128);
    const colors = ['#e8c14a', '#d94f4f', '#3fa0d9', '#e8e8e8', '#5cb85c', '#274b66'];
    for (let y = 0; y < 128; y += 5) {
      for (let x = 0; x < 256; x += 4) {
        if (Math.random() < 0.55) {
          ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
          ctx.fillRect(x + (Math.random() * 2 - 1), y + (Math.random() * 2 - 1), 3, 3);
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function buildStands() {
    const standMat = new THREE.MeshStandardMaterial({ map: makeCrowdTexture(), roughness: 0.95 });
    const standGeo = new THREE.BoxGeometry(20, 5, 6);
    const back = new THREE.Mesh(standGeo, standMat);
    back.position.set(0, 2.5, GOAL_Z - 5);
    scene.add(back);

    const sideGeo = new THREE.BoxGeometry(6, 5, 30);
    const left = new THREE.Mesh(sideGeo, standMat);
    left.position.set(-12, 2.5, GOAL_Z * 0.4);
    scene.add(left);
    const right = left.clone();
    right.position.x = 12;
    scene.add(right);
  }

  function onResize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }

  function updateAimFromNDC(x, y) {
    mouseNDC.set(x, y);
    raycaster.setFromCamera(mouseNDC, camera);
    const hit = raycaster.intersectObject(aimPlaneMesh)[0];
    if (!hit) return;
    aimPoint.x = THREE.MathUtils.clamp(hit.point.x, -GOAL_HALF_WIDTH + 0.3, GOAL_HALF_WIDTH - 0.3);
    aimPoint.y = THREE.MathUtils.clamp(hit.point.y, GOAL_MIN_Y, GOAL_MAX_Y);
    aimMarker.position.set(aimPoint.x, aimPoint.y, AIM_PLANE_Z + 0.05);
  }

  function onMouseMove(e) {
    if (phase !== 'aiming') return;
    updateAimFromNDC((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  }
  function onTouchMove(e) {
    if (phase !== 'aiming' || !e.touches.length) return;
    const t = e.touches[0];
    updateAimFromNDC((t.clientX / innerWidth) * 2 - 1, -(t.clientY / innerHeight) * 2 + 1);
  }
  function onTouchStart(e) {
    if (phase === 'aiming' && e.touches.length) {
      const t = e.touches[0];
      updateAimFromNDC((t.clientX / innerWidth) * 2 - 1, -(t.clientY / innerHeight) * 2 + 1);
    }
    onMouseDown();
  }

  function onMouseDown() {
    if (phase === 'aiming') {
      lockPowerAndShoot();
    }
  }

  function onKeyDown(e) {
    if (phase !== 'flying' || role !== 'keeper' || playerDiveZone) return;
    let zone = null;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') zone = 'left';
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') zone = 'right';
    else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') zone = 'center';
    if (!zone) return;

    playerDiveZone = zone;
    diveStartFlightT = flightT;
    keeperStart.copy(keeper.position);
    const targetX = zone === 'left' ? -2.1 : zone === 'right' ? 2.1 : 0;
    keeperTarget.set(targetX, 0, GOAL_Z + 0.35);
  }

  function startMatch(chosenRole) {
    role = chosenRole;
    centerEl.style.display = 'none';
    roleChoiceEl.style.display = 'flex';
    startBtn.style.display = 'none';
    switchRoleEl.style.display = 'none';
    goalLabelEl.textContent = role === 'kicker' ? 'GOL' : 'PENYELAMATAN';
    hintEl.style.display = role === 'kicker' ? 'block' : 'none';
    diveHintEl.style.display = role === 'keeper' ? 'block' : 'none';
    kicksTaken = 0;
    goalsScored = 0;
    savesMade = 0;
    kickCountEl.textContent = `0/${TOTAL_KICKS}`;
    goalCountEl.textContent = '0';
    setupKick();
  }

  function setupKick() {
    ballGroup.position.set(0, 0.22, SPOT_Z);
    ball.rotation.set(0, 0, 0);
    keeper.position.set(0, 0, GOAL_Z + 0.35);
    keeper.rotation.set(0, 0, 0);
    keeperParts.torso.rotation.set(0, 0, 0);
    resultEl.style.opacity = '0';

    if (role === 'kicker') {
      aimPoint.set(0, 1.2, AIM_PLANE_Z);
      aimMarker.position.copy(aimPoint);
      aimMarker.visible = true;
      power = 0;
      powerDir = 1;
      powerWrapEl.style.opacity = '1';
      powerFillEl.style.width = '0%';
      phase = 'aiming';
    } else {
      aimMarker.visible = false;
      powerWrapEl.style.opacity = '0';
      playerDiveZone = null;
      diveStartFlightT = null;
      phase = 'ready';
      resultEl.textContent = 'SIAP...';
      resultEl.style.color = '#ffffff';
      resultEl.style.opacity = '0.8';
      const readyDelay = 700 + Math.random() * 500;
      setTimeout(() => { if (phase === 'ready') startAIKick(); }, readyDelay);
    }
  }

  function startAIKick() {
    resultEl.style.opacity = '0';
    const difficulty = Math.min(kicksTaken / TOTAL_KICKS, 1);
    const x = THREE.MathUtils.lerp(-GOAL_HALF_WIDTH + 0.3, GOAL_HALF_WIDTH - 0.3, Math.random());
    const y = THREE.MathUtils.lerp(GOAL_MIN_Y, GOAL_MAX_Y, Math.random());
    const aiPower = THREE.MathUtils.lerp(55, 100, Math.random() * 0.6 + difficulty * 0.4);

    aimPoint.set(x, y, AIM_PLANE_Z);
    powerLockedAt = aiPower;
    flightStart.copy(ballGroup.position);
    flightEnd.set(x, y, GOAL_Z + 0.05);
    flightT = 0;
    flightDuration = THREE.MathUtils.lerp(0.85, 0.42, aiPower / 100);

    keeperStart.copy(keeper.position);
    keeperTarget.copy(keeperStart);
    phase = 'flying';
  }

  function lockPowerAndShoot() {
    if (phase !== 'aiming') return;
    powerLockedAt = power;
    phase = 'flying';
    aimMarker.visible = false;
    powerWrapEl.style.opacity = '0';

    flightStart.copy(ballGroup.position);
    flightEnd.set(aimPoint.x, aimPoint.y, GOAL_Z + 0.05);
    flightT = 0;
    flightDuration = THREE.MathUtils.lerp(0.85, 0.42, powerLockedAt / 100);

    decideKeeperAndOutcome();
  }

  function decideKeeperAndOutcome() {
    const zoneX = aimPoint.x < -1 ? 'left' : aimPoint.x > 1 ? 'right' : 'center';
    const zoneY = aimPoint.y > 1.7 ? 'high' : 'low';

    const correctGuessProb = THREE.MathUtils.clamp(0.7 - powerLockedAt / 220, 0.3, 0.7);
    const guessedCorrect = Math.random() < correctGuessProb;
    const guessedZoneX = guessedCorrect ? zoneX : ['left', 'center', 'right'].filter(z => z !== zoneX)[Math.floor(Math.random() * 2)];

    let saveChance = 0.5;
    saveChance += guessedZoneX === zoneX ? 0.32 : -0.32;
    if (zoneX === 'center') saveChance += 0.15;
    if (zoneY === 'high') saveChance -= 0.18;
    saveChance -= (powerLockedAt - 50) / 220;
    saveChance = THREE.MathUtils.clamp(saveChance, 0.06, 0.88);

    const saved = Math.random() < saveChance;
    lastOutcome = saved ? 'SAVED' : 'GOAL';

    keeperStart.copy(keeper.position);
    if (saved) {
      keeperTarget.set(
        THREE.MathUtils.clamp(aimPoint.x, -GOAL_HALF_WIDTH + 0.2, GOAL_HALF_WIDTH - 0.2),
        zoneY === 'high' ? 1.3 : 0,
        GOAL_Z + 0.35
      );
    } else {
      const fallbackX = guessedZoneX === 'left' ? -2.1 : guessedZoneX === 'right' ? 2.1 : 0;
      keeperTarget.set(fallbackX, 0, GOAL_Z + 0.35);
    }
  }

  function resolvePlayerKeeperOutcome() {
    const zoneX = aimPoint.x < -1 ? 'left' : aimPoint.x > 1 ? 'right' : 'center';
    const zoneY = aimPoint.y > 1.7 ? 'high' : 'low';

    let saveChance;
    if (playerDiveZone === null) {
      saveChance = (zoneX === 'center' && zoneY === 'low') ? 0.35 : 0.05;
    } else {
      const zoneMatch = playerDiveZone === zoneX;
      const reactionQuality = 1 - diveStartFlightT;
      saveChance = 0.5
        + (zoneMatch ? 0.3 : -0.3)
        + (zoneX === 'center' && playerDiveZone === 'center' ? 0.2 : 0)
        - (zoneY === 'high' ? 0.18 : 0)
        + (reactionQuality - 0.5) * 0.4;
    }
    saveChance = THREE.MathUtils.clamp(saveChance, 0.05, 0.9);

    const saved = Math.random() < saveChance;
    lastOutcome = saved ? 'SAVED' : 'GOAL';
  }

  function finishKick() {
    kicksTaken++;
    kickCountEl.textContent = `${kicksTaken}/${TOTAL_KICKS}`;

    if (role === 'kicker') {
      if (lastOutcome === 'GOAL') goalsScored++;
      goalCountEl.textContent = goalsScored;
      resultEl.textContent = lastOutcome === 'GOAL' ? 'G O A L ! ! !' : 'DITEPIS KIPER!';
      resultEl.style.color = lastOutcome === 'GOAL' ? '#ffd54a' : '#ff5e62';
    } else {
      if (lastOutcome === 'SAVED') savesMade++;
      goalCountEl.textContent = savesMade;
      resultEl.textContent = lastOutcome === 'SAVED' ? 'PENYELAMATAN HEBAT!' : 'GOL LAWAN!';
      resultEl.style.color = lastOutcome === 'SAVED' ? '#3fd0ff' : '#ff5e62';
    }
    resultEl.style.opacity = '1';
    resultEl.style.transform = 'translate(-50%, -50%) scale(1.08)';
    setTimeout(() => { resultEl.style.transform = 'translate(-50%, -50%) scale(1)'; }, 150);

    phase = 'result';
    setTimeout(() => {
      if (kicksTaken >= TOTAL_KICKS) {
        endMatch();
      } else {
        setupKick();
      }
    }, 1500);
  }

  function endMatch() {
    const finalScore = role === 'kicker' ? goalsScored : savesMade;
    const label = role === 'kicker' ? 'GOL' : 'PENYELAMATAN';

    let verdict;
    if (finalScore === TOTAL_KICKS) verdict = role === 'kicker' ? 'SEMPURNA! Kamu juara dunia! 🏆' : 'LEGENDARIS! Tak satupun bola lolos! 🧤🏆';
    else if (finalScore >= TOTAL_KICKS - 1) verdict = 'Luar biasa! Hampir sempurna!';
    else if (finalScore >= TOTAL_KICKS / 2) verdict = 'Lumayan, masih bisa lebih baik!';
    else verdict = 'Yah, coba lagi ya!';

    titleEl.innerHTML = `HASIL AKHIR (${label}): <span>${finalScore}/${TOTAL_KICKS}</span>`;
    introTextEl.textContent = verdict;
    roleChoiceEl.style.display = 'none';
    startBtn.style.display = 'inline-block';
    startBtn.textContent = 'Main Lagi';
    switchRoleEl.style.display = 'block';
    centerEl.style.display = 'block';
  }

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    update(dt);
    renderer.render(scene, camera);
  }

  function update(dt) {
    if (phase === 'aiming') {
      power += powerDir * dt * 110;
      if (power >= 100) { power = 100; powerDir = -1; }
      if (power <= 0) { power = 0; powerDir = 1; }
      powerFillEl.style.width = power + '%';
      keeper.position.x = Math.sin(performance.now() * 0.0015) * 0.5;
    }

    if (phase === 'flying') {
      flightT += dt / flightDuration;
      const t = Math.min(flightT, 1);
      ballGroup.position.lerpVectors(flightStart, flightEnd, t);
      const arc = Math.sin(t * Math.PI) * 0.9;
      ballGroup.position.y = THREE.MathUtils.lerp(flightStart.y, flightEnd.y, t) + arc;
      ball.rotation.x += dt * 18;
      ball.rotation.z += dt * 6;

      if (role === 'kicker') {
        const diveAmt = Math.min(t * 1.4, 1);
        keeper.position.lerpVectors(keeperStart, keeperTarget, diveAmt);
        keeperParts.torso.rotation.z = (keeperTarget.x - keeperStart.x) * 0.5 * diveAmt;
        keeper.rotation.z = (keeperTarget.x !== 0 ? (keeperTarget.x > 0 ? -1 : 1) : 0) * 0.6 * diveAmt;
      } else if (diveStartFlightT !== null) {
        const diveAmt = THREE.MathUtils.clamp((flightT - diveStartFlightT) / DIVE_DURATION_FRAC, 0, 1);
        keeper.position.lerpVectors(keeperStart, keeperTarget, diveAmt);
        keeperParts.torso.rotation.z = (keeperTarget.x - keeperStart.x) * 0.5 * diveAmt;
        keeper.rotation.z = (keeperTarget.x !== 0 ? (keeperTarget.x > 0 ? -1 : 1) : 0) * 0.6 * diveAmt;
      } else {
        keeper.position.x = Math.sin(performance.now() * 0.0025) * 0.15;
      }

      if (t >= 1) {
        if (role === 'keeper') resolvePlayerKeeperOutcome();
        finishKick();
      }
    }
  }
})();
