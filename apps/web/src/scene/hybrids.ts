import type { Collision } from "@wubbo/brain";
import * as THREE from "three/webgpu";
import { oval, star } from "./coat-parts.ts";
import { mergedGeometry, type Part } from "./paint.ts";

const sides = [-1, 1];
const cream = "#ffefc6";
const mint = "#5fe5cd";
const ice = "#e7fbff";
const gold = "#ffb633";
const leaf = "#51ae63";
const violet = "#9164dd";

/** One silhouette per pair. Pick pieces for the crown, sides and tail so two full
 * sets of ears or wings never have to occupy the same space. */
export function hybrid(name: Collision["name"]) {
  const parts: Part[] = [];

  function fan(top: string, middle: string, base: string, crystal = false) {
    for (const s of sides) {
      for (const [i, colour] of [top, middle, base].entries()) {
        const angle = s * (0.87 - i * 0.43);
        const x = s * (0.733 + i * 0.014);
        const y = 0.84 - i * 0.146;
        const r = 0.431 - i * 0.054;
        if (crystal) {
          parts.push({
            colour,
            geometry: new THREE.OctahedronGeometry(1)
              .scale(r, 0.141, 0.115)
              .rotateZ(angle)
              .translate(x, y, -0.117),
          });
        } else {
          parts.push(oval(colour, x, y, -0.117, r, 0.124, 0.101, angle));
        }
        parts.push(
          oval(ice, x + s * 0.118, y + 0.135 - i * 0.059, -0.038, 0.088, 0.019, 0.021, angle),
        );
      }
    }
  }

  function flower(petal: string, centre: string, count = 7) {
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count;
      parts.push(
        oval(
          petal,
          Math.sin(angle) * 0.132,
          1.123 + Math.cos(angle) * 0.132,
          0.193,
          0.083,
          0.149,
          0.072,
          -angle,
        ),
      );
    }
    parts.push(oval(centre, 0, 1.123, 0.259, 0.11, 0.11, 0.074));
  }

  function mane(a: string, b: string, fluffy = false) {
    for (let i = 0; i < 16; i++) {
      const angle = (Math.PI * i) / 8;
      parts.push(
        oval(
          i % 2 ? a : b,
          Math.sin(angle) * 0.618,
          0.639 + Math.cos(angle) * 0.426,
          -0.142,
          fluffy ? 0.182 : 0.119,
          fluffy ? 0.183 : 0.259,
          0.139,
          -angle,
        ),
      );
    }
  }

  function ears(colour: string, inside: string) {
    for (const s of sides) {
      parts.push(oval(colour, s * 0.65, 0.582, 0.044, 0.209, 0.448, 0.18, s * 0.352));
      parts.push(oval(inside, s * 0.678, 0.528, 0.188, 0.119, 0.295, 0.041, s * 0.352));
    }
  }

  function ruff(colour: string) {
    for (let i = -3; i <= 3; i++) {
      const angle = i * 0.44;
      parts.push(
        oval(
          colour,
          Math.sin(angle) * 0.61,
          0.249 + Math.abs(i) * 0.022,
          Math.cos(angle) * 0.544,
          0.166,
          0.122,
          0.131,
        ),
      );
    }
  }

  function horns(colour: string) {
    for (const s of sides) {
      parts.push({
        colour,
        geometry: new THREE.OctahedronGeometry(1)
          .scale(0.15, 0.337, 0.14)
          .rotateZ(-s * 0.44)
          .translate(s * 0.358, 1.027, 0.036),
      });
    }
  }

  function tail(a: string, b: string) {
    parts.push(oval(a, 0.259, 0.379, -0.59, 0.406, 0.123, 0.169, 0.17));
    parts.push(oval(b, 0.697, 0.55, -0.631, 0.267, 0.097, 0.112, 0.657));
    parts.push(star(0.9, 0.73, -0.615, 0.156));
  }

  switch (name) {
    case "Waterlily":
      fan(leaf, "#99d942", mint);
      flower("#ffa7cc", gold);
      for (const s of sides)
        parts.push(oval("#359d72", s * 0.248, 1.033, 0.021, 0.318, 0.078, 0.149, s * 0.19));
      break;
    case "Lagoon":
      fan("#ff7957", gold, mint);
      flower(gold, "#ff743e", 9);
      break;
    case "Glacier":
      fan(ice, "#75eafa", "#5994ee", true);
      horns("#aadfff");
      break;
    case "Seafoam":
      fan(ice, mint, "#33acc9");
      ruff(ice);
      for (const s of sides) {
        parts.push(oval(ice, s * 0.36, 0.969, 0.01, 0.171, 0.178, 0.151));
        parts.push(oval(mint, s * 0.489, 1.104, 0, 0.075, 0.075, 0.075));
      }
      break;
    case "Starfish":
      fan("#47c1eb", violet, "#436cb5");
      for (const s of sides) parts.push(star(s * 0.764, 0.791, 0.023, 0.107));
      tail(violet, mint);
      break;
    case "Sunflower":
      mane("#ffdb39", "#ff9c28");
      for (const s of sides)
        parts.push(oval(leaf, s * 0.523, 0.235, 0.166, 0.304, 0.128, 0.128, s * 0.477));
      break;
    case "Snowdrop":
      flower(ice, "#65d7de", 6);
      horns("#74cfb6");
      ruff(ice);
      break;
    case "Clover":
      ears("#90cc80", cream);
      flower("#51b470", "#ecff90", 4);
      break;
    case "Starbloom":
      fan("#acda58", leaf, "#419580");
      flower("#ff9ade", violet);
      parts.push(star(0, 1.13, 0.338, 0.114));
      break;
    case "Solstice":
      mane("#ff9357", "#ffcb79");
      horns("#91ddff");
      break;
    case "Honey":
      mane(gold, cream, true);
      ears("#df8b40", "#ffd882");
      break;
    case "Solar Flare":
      fan("#ff644a", gold, "#ff8428");
      tail("#ff762a", gold);
      break;
    case "Flurry":
      ears("#8ca1f7", ice);
      ruff(ice);
      for (const s of sides) parts.push(star(s * 0.627, 0.766, 0.231, 0.085));
      break;
    case "Aurora":
      fan(mint, "#74bafa", violet, true);
      horns("#9be1ff");
      tail(violet, mint);
      break;
    case "Nebula":
      for (const s of sides) {
        for (let i = 0; i < 3; i++)
          parts.push(
            oval(
              i === 1 ? "#ffd4ee" : "#c1a1f8",
              s * (0.796 - i * 0.049),
              0.841 - i * 0.176,
              -0.08,
              0.304 - i * 0.028,
              0.156,
              0.126,
              s * 0.631,
            ),
          );
        parts.push(star(s * 0.208, 1.073, 0.073, 0.095));
      }
      parts.push(star(0, 1.153, 0.123, 0.17));
      break;
  }
  return mergedGeometry(parts);
}
