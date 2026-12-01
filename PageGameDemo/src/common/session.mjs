const NICKNAME_KEY = "page-game-demo.nickname";

export function getNickname() {
  try {
    return window.sessionStorage.getItem(NICKNAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveNickname(nickname) {
  window.sessionStorage.setItem(NICKNAME_KEY, nickname);
}
