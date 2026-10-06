export const defaultSteps = [
  { title: "洗漱与穿戴", minutes: 20, substeps: ["刷牙洗脸", "换工作服", "穿袜子鞋子"] },
  { title: "检查随身物品", minutes: 5, substeps: ["拿手机与钥匙", "拿钱包/卡包", "戴员工卡/通行证"] },
  { title: "叫车与出门", minutes: 15, substeps: ["打开 Grab/rod 叫车", "确认司机接单", "锁门下楼等车"] },
];

export function validateSteps(value) {
  return Array.isArray(value) && value.length <= 30 && value.every(step =>
    step && typeof step.title === "string" && step.title.trim().length > 0 && step.title.length <= 120 &&
    Number.isInteger(step.minutes) && step.minutes >= 1 && step.minutes <= 180 &&
    Array.isArray(step.substeps) && step.substeps.length <= 30 &&
    step.substeps.every(substep => typeof substep === "string" && substep.trim().length > 0 && substep.length <= 200)
  );
}

export function formatTime(seconds) {
  const safeSeconds = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(safeSeconds / 60)).padStart(2, "0")}:${String(safeSeconds % 60).padStart(2, "0")}`;
}
