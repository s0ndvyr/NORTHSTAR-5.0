// Compares two style snapshots; prints every screen whose elements differ, with the first differing properties.
const [a, b] = process.argv.slice(2).map(f => JSON.parse(require("fs").readFileSync(f, "utf8")));
let differing = 0;
for (const key of Object.keys(a)) {
  const x = a[key], y = b[key] ?? [];
  if (x.length !== y.length) { console.log(key, "element count", x.length, "→", y.length); differing++; continue; }
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) {
    const px = new Set(x[i].split(";")), diff = y[i].split(";").filter(p => !px.has(p));
    console.log(key, "#" + i, x[i].split(" ")[0], diff.slice(0, 4).join(" | ").slice(0, 300)); differing++; break;
  }
}
console.log(differing ? differing + " screen(s) differ" : "IDENTICAL: " + Object.keys(a).length + " screens");
