function redirectLegacyGameLink() {
  if (window.location.hash === "#game") {
    window.location.replace("./scene.html");
  }
}

window.addEventListener("hashchange", redirectLegacyGameLink);
redirectLegacyGameLink();
