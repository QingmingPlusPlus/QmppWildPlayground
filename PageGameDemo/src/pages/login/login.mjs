import { getNickname, saveNickname } from "../../common/session.mjs";

const form = document.getElementById("login-form");
const nicknameInput = document.getElementById("nickname");
const status = document.getElementById("login-status");

nicknameInput.value = getNickname();
nicknameInput.addEventListener("input", () => {
  nicknameInput.setCustomValidity("");
  status.textContent = "";
});

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const nickname = nicknameInput.value.trim();
  if (!nickname) {
    nicknameInput.setCustomValidity("请输入昵称。");
    nicknameInput.reportValidity();
    return;
  }

  try {
    saveNickname(nickname);
  } catch {
    status.textContent = "无法保存登录状态，请允许此页面使用会话存储。";
    return;
  }

  nicknameInput.value = nickname;
  window.location.assign("./scene.html");
});
