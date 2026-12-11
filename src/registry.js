import NVcenterCrystal from "./simulations/NVcenterCrystal";

export const SIMULATIONS = [
  {
    id: "nv_crystal",
    title: "NV中心の結晶構造",
    description: "ダイヤモンド中のNV中心（C3v点群）の3D結晶構造・対称操作・指標表を検証",
    category: ["結晶", "群論"],
    height: 760,
    component: NVcenterCrystal,
  },
];