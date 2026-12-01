/**
 * Home scene: textured Earth with relief, night lights, atmosphere and summit markers,
 * plus the cinematic dive towards the selected mountain.
 */
import { OrbitControls, useTexture } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { MOUNTAINS } from '../../data/mountains/catalog';
import { useStore } from '../../store/useStore';

const R = 1;
// scratch vectors for the per-frame marker visibility test
const scratchN = new THREE.Vector3();
const scratchV = new THREE.Vector3();
export function latLonToVec3(lat: number, lon: number, r = R) {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

/**
 * EXPLORE THE WORLD: NASA Blue Marble globe with relief (topology bump map), ocean
 * specular, city lights on the night side, a Fresnel atmosphere and summit markers.
 */
export default function GlobeScene() {
  const controls = useRef<OrbitControlsImpl>(null!);
  const { camera, pointer } = useThree();
  const view = useStore((s) => s.view);
  const diving = useStore((s) => s.diving);
  const [day, bump, water, night, stars] = useTexture([
    `${import.meta.env.BASE_URL}globe/earth-blue-marble.jpg`,
    `${import.meta.env.BASE_URL}globe/earth-topology.png`,
    `${import.meta.env.BASE_URL}globe/earth-water.png`,
    `${import.meta.env.BASE_URL}globe/earth-night.jpg`,
    `${import.meta.env.BASE_URL}globe/night-sky.png`,
  ]);
  useMemo(() => {
    day.colorSpace = THREE.SRGBColorSpace;
    night.colorSpace = THREE.SRGBColorSpace;
    stars.colorSpace = THREE.SRGBColorSpace;
    day.anisotropy = 8;
  }, [day, night, stars]);

  const sunDir = useMemo(() => new THREE.Vector3(-0.9, 0.35, 0.65).normalize(), []);

  const earthMat = useMemo(() => {
    const m = new THREE.MeshPhongMaterial({
      map: day,
      bumpMap: bump,
      bumpScale: 6,
      specularMap: water,
      specular: new THREE.Color('#3a5a7a'),
      shininess: 18,
    });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uNight = { value: night };
      sh.uniforms.uSun = { value: sunDir };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWN;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWN = normalize(mat3(modelMatrix) * normal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uNight; uniform vec3 uSun; varying vec3 vWN;')
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
          float nd = smoothstep(0.15, -0.25, dot(normalize(vWN), uSun));
          vec3 lights = texture2D(uNight, vMapUv).rgb;
          gl_FragColor.rgb += lights * vec3(1.0, 0.75, 0.45) * nd * 1.6;`,
        );
    };
    return m;
  }, [day, bump, water, night, sunDir]);

  const atmoMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.BackSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uSun: { value: sunDir } },
        vertexShader: `varying vec3 vVN; varying vec3 vN; void main(){ vVN = normalize(normalMatrix * normal); vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `uniform vec3 uSun; varying vec3 vVN; varying vec3 vN;
          void main(){
            float i = pow(clamp(-vVN.z * 2.3, 0.0, 1.0), 2.6);
            float lit = 0.3 + 0.7 * smoothstep(-0.5, 0.5, dot(vN, uSun));
            gl_FragColor = vec4(vec3(0.35, 0.6, 1.0) * i * lit * 1.25, 1.0);
          }`,
      }),
    [sunDir],
  );

  const innerGlow = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uSun: { value: sunDir } },
        vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vW = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`,
        fragmentShader: `uniform vec3 uSun; varying vec3 vN; varying vec3 vW;
          void main(){
            vec3 v = normalize(cameraPosition - vW);
            float f = pow(1.0 - max(dot(v, vN), 0.0), 3.5);
            float lit = 0.25 + 0.75 * smoothstep(-0.3, 0.5, dot(vN, uSun));
            gl_FragColor = vec4(vec3(0.45, 0.7, 1.0) * f * lit, f * 0.9);
          }`,
      }),
    [sunDir],
  );

  const earth = useRef<THREE.Group>(null!);
  const tilt = useRef(new THREE.Vector2());
  const tiltTarget = useMemo(() => new THREE.Vector2(), []);

  // compose the globe right of centre on wide screens (leaves room for the title)
  const size = useThree((s) => s.size);
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    if (size.width > 900) cam.setViewOffset(size.width, size.height, -size.width * 0.12, 0, size.width, size.height);
    else cam.clearViewOffset();
    return () => cam.clearViewOffset();
  }, [camera, size]);

  // fly-in on first load
  useEffect(() => {
    camera.position.set(0, 0.6, 7.5);
    gsap.to(camera.position, { z: 3.7, y: 0.5, duration: 3.2, ease: 'power3.out' });
  }, [camera]);

  // dive into a mountain
  useEffect(() => {
    if (!diving) return;
    const m = MOUNTAINS.find((x) => x.id === diving)!;
    const c = controls.current;
    c.autoRotate = false;
    c.enabled = false;
    const local = latLonToVec3(m.summit.lat, m.summit.lon);
    const world = earth.current.localToWorld(local.clone());
    const far = world.clone().setLength(2.2);
    const near = world.clone().setLength(1.035);
    const start = camera.position.clone();
    const o = { k: 0 };
    const tl = gsap.timeline();
    tl.to(o, {
      k: 1,
      duration: 1.6,
      ease: 'power2.inOut',
      onUpdate: () => {
        camera.position.copy(start).lerp(far, o.k).setLength(THREE.MathUtils.lerp(start.length(), 2.2, o.k));
        camera.lookAt(0, 0, 0);
      },
    });
    const o2 = { k: 0 };
    tl.to(o2, {
      k: 1,
      duration: 1.5,
      ease: 'power3.in',
      onUpdate: () => {
        camera.position.lerpVectors(far, near, o2.k);
        camera.lookAt(world.clone().multiplyScalar(1 - o2.k * 0.02));
      },
      onComplete: () => useStore.getState().go('mountain', diving),
    });
    return () => {
      tl.kill();
    };
  }, [diving, camera]);

  useFrame((_, dt) => {
    // parallax tilt from the mouse
    tiltTarget.set(pointer.y * 0.08, pointer.x * 0.12);
    tilt.current.lerp(tiltTarget, 1 - Math.exp(-dt * 2));
    if (earth.current) {
      earth.current.rotation.x = tilt.current.x;
      earth.current.rotation.z = -tilt.current.y * 0.3;
    }
    const c = controls.current;
    if (c && !diving) {
      const hovered = useStore.getState().hoveredMarker;
      c.autoRotateSpeed = THREE.MathUtils.lerp(c.autoRotateSpeed, hovered || view !== 'globe' ? 0.05 : 0.35, 0.05);
    }
  });

  return (
    <>
      <color attach="background" args={['#020306']} />
      <ambientLight intensity={0.08} />
      <directionalLight position={sunDir.clone().multiplyScalar(10)} intensity={2.6} color="#fff6ea" />
      <mesh scale={60}>
        <sphereGeometry args={[1, 32, 16]} />
        <meshBasicMaterial map={stars} side={THREE.BackSide} color="#8b93a6" depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={earth} rotation={[0, -1.4, 0]}>
        <mesh material={earthMat}>
          <sphereGeometry args={[R, 128, 96]} />
        </mesh>
        <mesh material={innerGlow} scale={1.002}>
          <sphereGeometry args={[R, 64, 48]} />
        </mesh>
        <Markers />
      </group>
      <mesh material={atmoMat} scale={1.11}>
        <sphereGeometry args={[R, 64, 48]} />
      </mesh>
      <OrbitControls
        ref={controls}
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.05}
        rotateSpeed={0.45}
        minDistance={1.35}
        maxDistance={6}
        autoRotate
        autoRotateSpeed={0.35}
      />
    </>
  );
}

function Markers() {
  return (
    <>
      {MOUNTAINS.map((m) => (
        <Marker key={m.id} id={m.id} lat={m.summit.lat} lon={m.summit.lon} />
      ))}
    </>
  );
}

function Marker({ id, lat, lon }: { id: string; lat: number; lon: number }) {
  const ring = useRef<THREE.Mesh>(null!);
  const dot = useRef<THREE.Mesh>(null!);
  const hovered = useStore((s) => s.hoveredMarker === id);
  const pos = useMemo(() => latLonToVec3(lat, lon, 1.004), [lat, lon]);
  const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize()), [pos]);
  const phase = useMemo(() => Math.random() * 10, []);
  const { camera } = useThree();
  const wp = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }) => {
    const t = (clock.elapsedTime * 0.6 + phase) % 1;
    ring.current.scale.setScalar(1 + t * 2.4);
    (ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.7;
    const s = hovered ? 1.8 : 1;
    dot.current.scale.setScalar(THREE.MathUtils.lerp(dot.current.scale.x, s, 0.2));
    // hide markers on the far side of the globe
    dot.current.getWorldPosition(wp);
    const facing = scratchN.copy(wp).normalize().dot(scratchV.copy(camera.position).sub(wp).normalize());
    const vis = facing > 0.05;
    dot.current.visible = vis;
    ring.current.visible = vis;
  });

  return (
    <group position={pos} quaternion={quat}>
      <mesh ref={dot}>
        <circleGeometry args={[0.0095, 24]} />
        <meshBasicMaterial color="#eaf6ff" toneMapped={false} />
      </mesh>
      <mesh ref={ring}>
        <ringGeometry args={[0.012, 0.0145, 32]} />
        <meshBasicMaterial color="#9fd3ff" transparent opacity={0.6} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* invisible larger hit area */}
      <mesh
        onPointerOver={(e) => {
          if (e.intersections[0]?.object !== e.object) return; // occluded by the globe
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
          useStore.getState().set({ hoveredMarker: id });
          window.dispatchEvent(new CustomEvent('summit:marker', { detail: { id, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY } }));
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
          if (useStore.getState().hoveredMarker === id) useStore.getState().set({ hoveredMarker: null });
        }}
        onClick={(e) => {
          if (e.intersections[0]?.object !== e.object) return;
          e.stopPropagation();
          useStore.getState().set({ diving: id, hoveredMarker: null });
        }}
      >
        <circleGeometry args={[0.03, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}
