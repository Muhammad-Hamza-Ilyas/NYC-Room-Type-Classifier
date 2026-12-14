const $ = (s) => document.querySelector(s);

// Before deploying, replace the second address with your hosted API's address.
const API_URL = ["localhost", "127.0.0.1", ""].includes(location.hostname)
  ? "http://127.0.0.1:8000"
  : "https://your-api.example.com";
const CLASSES = ["Entire home/apt", "Private room", "Shared room"]; // model.classes_ order

const BOROUGHS = {
  Manhattan: ["#ff6b6b", ["Midtown", "Harlem", "East Village", "Upper West Side", "Hell's Kitchen", "Chelsea"]],
  Brooklyn: ["#ffb14e", ["Williamsburg", "Bedford-Stuyvesant", "Bushwick", "Crown Heights", "Greenpoint"]],
  Queens: ["#c792ea", ["Astoria", "Long Island City", "Flushing", "Elmhurst"]],
  Bronx: ["#5ed39a", ["Fordham", "Kingsbridge", "Mott Haven"]],
  "Staten Island": ["#62b6ff", ["St. George", "Tompkinsville", "Stapleton"]],
};

// name, label, min, max, whole number
const FIELDS = [
  ["latitude", "Latitude", -90, 90],
  ["longitude", "Longitude", -180, 180],
  ["price", "Price per night ($)", 0, Infinity],
  ["minimum_nights", "Minimum nights", 1, 365, true],
  ["number_of_reviews", "Total reviews", 0, Infinity, true],
  ["reviews_per_month", "Reviews per month", 0, Infinity],
  ["calculated_host_listings_count", "Host’s listings", 0, Infinity, true],
  ["availability_365", "Days available per year", 0, 365, true],
];

// values follow FIELDS order, then borough and neighbourhood
const PRESETS = {
  "Midtown apartment": [40.758, -73.9855, 225, 2, 45, 1.8, 2, 200, "Manhattan", "Midtown"],
  "Williamsburg room": [40.714, -73.957, 65, 2, 30, 1.2, 1, 90, "Brooklyn", "Williamsburg"],
  "Budget stay in Queens": [40.75, -73.87, 35, 1, 12, 0.9, 5, 300, "Queens", "Elmhurst"],
};

const form = $("#form");
const result = $(".result");
let borough = "";
let version = 0; // bumps on every edit, so late responses are flagged

function button(parent, text, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.onclick = onClick;
  return parent.appendChild(b);
}

function edited() {
  version++;
  if ($("#bars").children.length) {
    result.classList.add("stale");
    setStatus("Inputs changed. Predict again to update.");
  }
}

function setBorough(name) {
  borough = name;
  for (const b of $("#boroughs").children) b.setAttribute("aria-checked", b.textContent === name);
  $("#hoods").replaceChildren(...BOROUGHS[name][1].map((n) => new Option(n)));
}

for (const [name, [color]] of Object.entries(BOROUGHS)) {
  const b = button($("#boroughs"), name, () => {
    if (name !== borough) form.neighbourhood.value = "";
    setBorough(name);
    edited();
  });
  b.setAttribute("role", "radio");
  b.style.setProperty("--c", color);
}

FIELDS.forEach(([name, label], i) => {
  $(i < 2 ? "#location" : "#numbers").insertAdjacentHTML("beforeend",
    `<label>${label}<input name="${name}" type="number" step="any" inputmode="decimal"><small></small></label>`);
});

function fill(values) {
  FIELDS.forEach(([name], i) => (form.elements[name].value = values[i]));
  setBorough(values[8]);
  form.neighbourhood.value = values[9];
  form.querySelectorAll("input").forEach((el) => mark(el, ""));
  edited();
}

function mark(input, message) {
  input.setAttribute("aria-invalid", !!message);
  input.parentElement.querySelector("small").textContent = message;
}

function check(input) {
  const field = FIELDS.find((f) => f[0] === input.name);
  let msg = "";
  if (!field) {
    if (!input.value.trim()) msg = "Enter a neighbourhood.";
  } else {
    const [name, , min, max, whole] = field;
    const v = Number(input.value);
    if (input.value === "") msg = "Enter a number.";
    else if (name === "price" && v <= 0) msg = "Price must be above 0.";
    else if (v < min || v > max) msg = max === Infinity ? `Use ${min} or more.` : `Use ${min} to ${max}.`;
    else if (whole && !Number.isInteger(v)) msg = "Use a whole number.";
  }
  mark(input, msg);
  return !msg;
}

form.addEventListener("input", (e) => {
  if (e.target.getAttribute("aria-invalid") === "true") check(e.target);
  edited();
});

function setStatus(text, error) {
  $("#status").textContent = text;
  $("#status").classList.toggle("error", !!error);
}

function show(data) {
  const verdict = $("#verdict");
  verdict.textContent = data.Predicted_room_type;
  verdict.classList.remove("pop");
  void verdict.offsetWidth; // restart animation
  verdict.classList.add("pop");
  const top = Math.max(...data.Probability);
  $("#bars").innerHTML = data.Probability.map((p, i) =>
    `<div class="row ${p === top ? "top" : ""}"><span>${CLASSES[i]}</span><b>${(p * 100).toFixed(1)}%</b>
     <div class="track"><div class="fill"></div></div></div>`).join("");
  requestAnimationFrame(() => requestAnimationFrame(() =>
    document.querySelectorAll(".fill").forEach((el, i) => (el.style.width = `${data.Probability[i] * 100}%`))));
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const invalid = [...form.querySelectorAll("input")].filter((el) => !check(el));
  if (!borough) return setStatus("Choose a borough.", true);
  if (invalid.length) return invalid[0].focus();

  const payload = Object.fromEntries(FIELDS.map(([n]) => [n, Number(form.elements[n].value)]));
  payload.neighbourhood_group = borough;
  payload.neighbourhood = form.neighbourhood.value.trim();

  const sent = version;
  const submit = $("#submit");
  submit.disabled = true;
  submit.classList.add("loading");
  setStatus("Asking the model…");
  let status = null, body = null;
  try {
    const res = await fetch(API_URL + "/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    status = res.status;
    body = await res.json().catch(() => null);
    if (!res.ok || !body) throw new Error("The prediction failed. Check your inputs and try again.");
    show(body);
    result.classList.toggle("stale", sent !== version);
    setStatus(sent === version ? "Predicted room type" : "Inputs changed. Predict again to update.");
  } catch (err) {
    result.classList.add("stale");
    setStatus(status ? err.message : "Couldn’t get a prediction. Check your connection and try again.", true);
  } finally {
    submit.disabled = false;
    submit.classList.remove("loading");
  }
});

for (const [name, values] of Object.entries(PRESETS)) button($("#presets"), name, () => fill(values));