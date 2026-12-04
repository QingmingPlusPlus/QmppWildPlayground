export const firstStage = { level: 1n, phase: "level" };

export function getStage({ level, phase }) {
  const title = `关卡 ${level}`;

  if (phase === "level") {
    return {
      template: "placeholder",
      title,
      description: "关卡进行中",
      actionLabel: "完成关卡",
      next: { level, phase: "after-level" },
    };
  }

  const nextLevel = level + 1n;
  return {
    template: "placeholder",
    title: `${title} 已完成`,
    description: "关卡后场景",
    actionLabel: `进入关卡 ${nextLevel}`,
    next: { level: nextLevel, phase: "level" },
  };
}
