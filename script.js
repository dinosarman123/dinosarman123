// Flight simulator script

// Scene
const scene = new THREE.Scene();

// Camera
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 10, 20);

// Renderer
const renderer = new THREE.WebGLRenderer({
    canvas: document.querySelector('#bg'),
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
directionalLight.position.set(0, 1, 0);
scene.add(directionalLight);

// Skybox
const loader = new THREE.CubeTextureLoader();
const texture = loader.load([
    'textures/skybox/px.png',
    'textures/skybox/nx.png',
    'textures/skybox/py.png',
    'textures/skybox/ny.png',
    'textures/skybox/pz.png',
    'textures/skybox/nz.png',
]);
scene.background = texture;

// Physics World
const world = new CANNON.World();
world.gravity.set(0, -9.82, 0); // m/s²

// Ground physics
const groundBody = new CANNON.Body({
    mass: 0, // mass == 0 makes the body static
    shape: new CANNON.Plane(),
});
groundBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
world.addBody(groundBody);

// Ground visual
const groundGeometry = new THREE.PlaneGeometry(1000, 1000);
const groundMaterial = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide });
const ground = new THREE.Mesh(groundGeometry, groundMaterial);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// HUD elements
const altitudeElem = document.getElementById('altitude');
const speedElem = document.getElementById('speed');
const thrustElem = document.getElementById('thrust');
const headingElem = document.getElementById('heading');

// Flight model parameters
const flightParams = {
    mass: 500,
    thrustForce: 250,
    pitchSpeed: 0.2,
    rollSpeed: 0.3,
    yawSpeed: 0.1,
    liftCoefficient: 0.1,
    dragCoefficient: 0.005,
    cameraSmoothness: 0.1,
};

// Flight control variables
let aircraft;
let aircraftBody;
const keyState = {};
let thrust = 0; // 0 to 1

// Reusable vectors to avoid creating new objects in the loop
const force = new CANNON.Vec3();
const torque = new CANNON.Vec3();
const forward = new CANNON.Vec3(0, 0, -1);
const up = new CANNON.Vec3(0, 1, 0);

// Load 3D model
const gltfLoader = new THREE.GLTFLoader();
gltfLoader.load('models/tempest.glb', (gltf) => {
    aircraft = gltf.scene;

    const box = new THREE.Box3().setFromObject(aircraft);
    const size = box.getSize(new THREE.Vector3());

    const aircraftShape = new CANNON.Box(new CANNON.Vec3(size.x / 2, size.y / 2, size.z / 2));
    aircraftBody = new CANNON.Body({ mass: flightParams.mass, shape: aircraftShape });
    aircraftBody.position.set(0, 10, 0);
    world.addBody(aircraftBody);

    scene.add(aircraft);
}, undefined, (error) => {
    console.error(error);
});

// Keyboard event listeners
window.addEventListener('keydown', (e) => { keyState[e.code] = true; });
window.addEventListener('keyup', (e) => { keyState[e.code] = false; });

const clock = new THREE.Clock();

// Render loop
function animate() {
    requestAnimationFrame(animate);

    const deltaTime = clock.getDelta();
    world.step(1 / 60, deltaTime, 3);

    if (aircraft && aircraftBody) {
        force.set(0, 0, 0);
        torque.set(0, 0, 0);

        // Thrust
        if (keyState['ShiftLeft'] || keyState['ShiftRight']) {
            thrust = Math.min(1, thrust + 0.01);
        } else if (keyState['Space']) {
            thrust = Math.max(0, thrust - 0.01);
        } else {
            thrust = Math.max(0, thrust - 0.005);
        }

        if (thrust > 0) {
            aircraftBody.vectorToWorldFrame(forward, force);
            force.scale(thrust * flightParams.thrustForce, force);
        }

        const speed = aircraftBody.velocity.length();
        const airspeed = speed > 1 ? speed : 1; // Avoid division by zero and low-speed issues

        // Controls (effectiveness depends on airspeed)
        const controlEffectiveness = airspeed * airspeed * 0.1;
        if (keyState['KeyW']) torque.x -= flightParams.pitchSpeed * controlEffectiveness;
        if (keyState['KeyS']) torque.x += flightParams.pitchSpeed * controlEffectiveness;
        if (keyState['KeyA']) torque.z += flightParams.rollSpeed * controlEffectiveness;
        if (keyState['KeyD']) torque.z -= flightParams.rollSpeed * controlEffectiveness;
        if (keyState['KeyQ']) torque.y += flightParams.yawSpeed * controlEffectiveness;
        if (keyState['KeyE']) torque.y -= flightParams.yawSpeed * controlEffectiveness;

        const worldTorque = aircraftBody.vectorToWorldFrame(torque);
        aircraftBody.applyTorque(worldTorque);

        // Aerodynamic forces
        const velocity = aircraftBody.velocity;
        const worldUp = new CANNON.Vec3();
        aircraftBody.vectorToWorldFrame(up, worldUp);

        // Angle of Attack (simplified)
        const angleOfAttack = velocity.length() > 0 ? Math.acos(velocity.dot(worldUp) / velocity.length()) - Math.PI / 2 : 0;

        // Lift
        const liftMagnitude = airspeed * airspeed * flightParams.liftCoefficient * Math.cos(angleOfAttack);
        const liftForce = worldUp.scale(liftMagnitude);
        force.vadd(liftForce, force);

        // Drag
        const dragForce = velocity.clone().negate();
        const dragMagnitude = airspeed * airspeed * flightParams.dragCoefficient;
        dragForce.normalize();
        dragForce.scale(dragMagnitude, dragForce);
        force.vadd(dragForce, force);

        aircraftBody.applyForce(force, aircraftBody.position);

        // Synchronize visual model with physics body
        aircraft.position.copy(aircraftBody.position);
        aircraft.quaternion.copy(aircraftBody.quaternion);

        // Smooth camera follow
        const targetCameraPosition = aircraft.position.clone().add(new THREE.Vector3(0, 8, 20).applyQuaternion(aircraft.quaternion));
        camera.position.lerp(targetCameraPosition, flightParams.cameraSmoothness);
        camera.lookAt(aircraft.position);

        // Update HUD
        altitudeElem.innerText = aircraftBody.position.y.toFixed(2);
        speedElem.innerText = speed.toFixed(2);
        thrustElem.innerText = (thrust * 100).toFixed(0);

        const headingForward = new THREE.Vector3(0, 0, -1);
        headingForward.applyQuaternion(aircraft.quaternion);
        const heading = (Math.atan2(headingForward.x, -headingForward.z) * 180 / Math.PI + 360) % 360;
        headingElem.innerText = heading.toFixed(0);
    }

    renderer.render(scene, camera);
}

animate();

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});
