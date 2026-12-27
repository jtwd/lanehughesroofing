// Loads Cloudflare Web Analytics (no cookies), unless the visitor has opted out.
// The privacy notice has the opt-out button, which this script adds to [data-analytics-choice].
// The token isn't a secret: it only says which site a visit belongs to.
const TOKEN = "bacadf377d8140f2b0375ae51a13ed54";
const KEY = "no-analytics";

function optedOut() {
  if (navigator.globalPrivacyControl) return true; // the browser is already asking sites not to track
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true; // the choice can't be read, so don't count the visit
  }
}

if (!optedOut()) {
  const script = document.createElement("script");
  script.type = "module";
  script.src = "https://static.cloudflareinsights.com/beacon.min.js";
  script.dataset.cfBeacon = JSON.stringify({ token: TOKEN });
  document.head.append(script);
}

const choice = document.querySelector("[data-analytics-choice]");
if (choice) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn--quiet";
  const status = document.createElement("p");
  status.setAttribute("role", "status");

  const label = () => { button.textContent = optedOut() ? "Count my visits" : "Don’t count my visits"; };

  if (navigator.globalPrivacyControl) {
    status.textContent = "Your browser asks sites not to track you, so your visits aren’t counted.";
    choice.replaceChildren(status);
  } else {
    label();
    if (optedOut()) status.textContent = "Your visits aren’t being counted in this browser.";
    choice.replaceChildren(button, status);
  }

  button.addEventListener("click", () => {
    try {
      if (optedOut()) {
        localStorage.removeItem(KEY);
        status.textContent = "Your visits will be counted from the next page you open.";
      } else {
        localStorage.setItem(KEY, "1");
        status.textContent = "Done. Your visits won’t be counted in this browser from the next page you open.";
      }
      label();
    } catch {
      status.textContent = "Your browser won’t let this site save a choice, so your visits aren’t counted.";
    }
  });
}
