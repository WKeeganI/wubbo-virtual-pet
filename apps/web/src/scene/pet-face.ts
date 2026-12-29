import * as THREE from "three/webgpu";
import type { Stroke } from "./boat.ts";
import type { expressionAt, Mood } from "./expressions.ts";

// ReturnType follows the function's inferred result, so the pose only needs defining once.
type Expression = ReturnType<typeof expressionAt>;

/** A curved stroke with its ends above the middle. Turn it over for a frown or happy eyes. */
function arc(width: number, height: number, thickness: number) {
  const path = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-width, height, 0),
    new THREE.Vector3(0, -height, 0),
    new THREE.Vector3(width, height, 0),
  );
  return new THREE.TubeGeometry(path, 16, thickness, 8, false);
}

/** The face and paws share the body's squash, tilt and growth on every evolution path. */
export function createFace(body: THREE.Group, skin: THREE.MeshStandardMaterial) {
  const ink = new THREE.MeshBasicMaterial({ color: "#1f2937" });
  const shine = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const cheeks = new THREE.MeshBasicMaterial({ color: "#ff9fb2", transparent: true, opacity: 0.8 });
  const pink = new THREE.Color("#ff9fb2");
  const rose = new THREE.Color("#ff6386");
  const sphere = new THREE.SphereGeometry(1, 20, 14);
  const lid = arc(0.066, 0.032, 0.013);
  const brow = arc(0.047, 0.012, 0.011);
  const sides = [-1, 1].map((side) => {
    const eye = new THREE.Group();
    eye.add(new THREE.Mesh(sphere, ink));
    const glint = new THREE.Mesh(sphere, shine);
    glint.scale.setScalar(0.31);
    glint.position.set(0.24, 0.34, 0.86);
    eye.add(glint);
    const closed = new THREE.Mesh(lid, ink);
    closed.rotation.y = side * 0.32;
    const eyebrow = new THREE.Mesh(brow, ink);
    eyebrow.position.set(side * 0.2, 0.753, 0.518);
    eyebrow.rotation.set(-0.42, side * 0.35, -side * 0.35);
    const cheek = new THREE.Mesh(sphere, cheeks);
    cheek.position.set(side * 0.33, 0.51, 0.51);
    cheek.rotation.y = side * 0.55;
    cheek.scale.set(0.083, 0.048, 0.016);
    const arm = new THREE.Mesh(sphere, skin);
    arm.castShadow = true;
    const hand = new THREE.Vector3(side * 0.62, 0.29, 0.33);
    body.add(eye, closed, eyebrow, cheek, arm);
    return { side, eye, closed, eyebrow, hand, arm };
  });

  const smile = new THREE.Mesh(arc(0.087, 0.051, 0.014), ink);
  smile.position.set(0, 0.478, 0.605);
  const mouth = new THREE.Mesh(sphere, ink);
  mouth.position.set(0, 0.49, 0.604);
  const tongue = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: "#ff8493" }));
  tongue.position.set(0, -0.5, 0.69);
  tongue.scale.set(0.62, 0.32, 0.25);
  mouth.add(tongue);
  body.add(smile, mouth);

  const up = new THREE.Vector3(0, 1, 0);
  const shoulder = new THREE.Vector3();
  const span = new THREE.Vector3();
  const target = new THREE.Vector3();
  const toBody = new THREE.Matrix4();

  return (
    mood: Mood,
    face: Expression,
    action: string | null,
    open: number,
    blush: number,
    t: number,
    ease: number,
    swing: number,
    stroke: Stroke | null,
  ) => {
    if (stroke) {
      // The oars pivot in the boat, while the shoulders move with the squashing body.
      body.updateMatrix();
      toBody.copy(body.matrix).invert();
    }
    cheeks.color.copy(pink).lerp(rose, blush);
    cheeks.opacity = 0.8 + 0.2 * blush;
    const opening = face.mouthOpen;
    mouth.visible = opening > 0.2;
    mouth.scale.set(0.036 + opening * 0.035, 0.09 * opening, 0.023);
    tongue.visible = mood !== "surprised";
    smile.visible = !mouth.visible;
    smile.scale.set(0.7 + Math.abs(face.smile) * 0.3, face.smile, 1);
    for (const { side, eye, closed, eyebrow, hand, arm } of sides) {
      // Slide around the curve of the face so the far eye doesn't disappear into the cheek.
      const x = side * 0.2 + face.glance * 0.043;
      const z = 0.6 * Math.sqrt(1 - (x / 0.63) ** 2 - (0.092 / 0.528) ** 2);
      const r = 0.075 * face.eyeSize;
      const height = open * (1 - face.blink) * face.eyelids;
      eye.position.set(x, 0.62, z - 0.009);
      eye.scale.set(r, r * Math.max(0.06, height), r);
      eye.visible = height > 0.19;
      closed.visible = !eye.visible;
      const pleased = mood === "content" || mood === "happy";
      closed.position.set(x, pleased ? 0.637 : 0.6, z + 0.017);
      closed.scale.y = pleased ? -1 : 1;
      eyebrow.visible = mood === "hungry";

      // One rounded arm from the shoulder to the hand. Ease the hand before aiming the arm.
      shoulder.set(side * 0.47, 0.435, 0.26);
      target.set(side * 0.62, 0.292 + Math.sin(t * 2) * 0.014, 0.33 + side * swing * 0.135);
      if (mood === "sleeping") target.set(side * 0.4, 0.28, 0.424);
      else if (mood === "surprised" || mood === "content") target.set(side * 0.419, 0.468, 0.495);
      else if (action === "fish" && side === 1) target.set(0.43, 0.46, 0.545);
      else if (mood === "eating" || mood === "hungry")
        target.set(
          side * 0.244,
          mood === "hungry" ? 0.269 + face.rumble * 0.025 : 0.35 + opening * 0.04,
          0.544,
        );
      else if (mood === "tired" && side === 1)
        target.lerp(span.set(0.245, 0.613 + Math.sin(t * 16) * 0.025, 0.612), face.yawn);
      else if (action === "swim")
        target.set(
          side * 0.699,
          0.496 + Math.sin(t * 4.2) * 0.08,
          0.233 + Math.cos(t * 4.2) * 0.144,
        );
      else if (action === "chat" && side === 1)
        target.set(0.681 + Math.sin(t * 9) * 0.07, 0.689, 0.316);
      else if (mood === "happy") target.y += face.skip * 0.28;
      if (stroke) {
        const { x, y, z } = stroke.grip;
        hand.set(side * x, y, z).applyMatrix4(toBody);
      } else hand.lerp(target, ease);
      span.subVectors(hand, shoulder);
      arm.position.lerpVectors(hand, shoulder, 0.5);
      arm.scale.set(0.104, span.length() / 2 + 0.092, 0.11);
      arm.quaternion.setFromUnitVectors(up, span.normalize());
    }
  };
}
