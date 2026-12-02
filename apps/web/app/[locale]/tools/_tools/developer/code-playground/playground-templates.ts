import type { PlaygroundSource } from "./playground-document";

export const playgroundTemplateIds = ["blank", "flexbox", "canvas"] as const;

export type PlaygroundTemplateId = (typeof playgroundTemplateIds)[number];

export const playgroundTemplates: Readonly<Record<PlaygroundTemplateId, PlaygroundSource>> = {
  blank: {
    html: '<main>\n  <h1>Hello, world</h1>\n  <button id="greet">Click me</button>\n</main>',
    css: "body {\n  font-family: system-ui, sans-serif;\n  margin: 2rem;\n}\n\nbutton {\n  font: inherit;\n  padding: 0.5rem 1rem;\n}",
    js: 'document.querySelector("#greet").addEventListener("click", () => {\n  console.log("Clicked at", new Date().toLocaleTimeString());\n});',
  },
  flexbox: {
    html: '<div class="row">\n  <div class="box">1</div>\n  <div class="box">2</div>\n  <div class="box">3</div>\n</div>',
    css: "body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  background: #f2f2f7;\n}\n\n.row {\n  display: flex;\n  gap: 1rem;\n  align-items: flex-end;\n}\n\n.box {\n  display: grid;\n  place-items: center;\n  width: 5rem;\n  border-radius: 1rem;\n  color: white;\n  font-size: 2rem;\n  font-weight: 700;\n  background: linear-gradient(135deg, #0a84ff, #5e5ce6);\n}\n\n.box:nth-child(1) { height: 5rem; }\n.box:nth-child(2) { height: 8rem; }\n.box:nth-child(3) { height: 6rem; }",
    js: 'const boxes = document.querySelectorAll(".box");\nconsole.log(`${boxes.length} boxes laid out with flexbox`);',
  },
  canvas: {
    html: '<canvas id="canvas" width="480" height="320"></canvas>',
    css: "body {\n  margin: 0;\n  display: grid;\n  place-items: center;\n  min-height: 100vh;\n  background: #1c1c1e;\n}\n\ncanvas {\n  max-width: 100%;\n  border-radius: 12px;\n  background: #000;\n}",
    js: 'const canvas = document.querySelector("#canvas");\nconst context = canvas.getContext("2d");\nlet angle = 0;\n\nfunction draw() {\n  context.fillStyle = "rgba(0, 0, 0, 0.15)";\n  context.fillRect(0, 0, canvas.width, canvas.height);\n  const x = canvas.width / 2 + Math.cos(angle) * 120;\n  const y = canvas.height / 2 + Math.sin(angle * 2) * 80;\n  context.fillStyle = `hsl(${(angle * 60) % 360}, 90%, 60%)`;\n  context.beginPath();\n  context.arc(x, y, 14, 0, Math.PI * 2);\n  context.fill();\n  angle += 0.03;\n  requestAnimationFrame(draw);\n}\n\ndraw();\nconsole.info("Animating on a canvas");',
  },
};
