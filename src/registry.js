import NVcenterCrystal from "./simulations/NVcenterCrystal";
import NVcenterJahnTeller from "./simulations/NVcenterJahnTeller"

export const SIMULATIONS = [
  {
    id: "nv_crystal",
    title: "NV中心の結晶構造",
    description: "ダイヤモンド中のNV中心（C3v点群）の3D結晶構造・対称操作・指標表を検証",
    category: ["結晶", "群論"],
    height: 760,
    component: NVcenterCrystal,
  },
  {
    id: "nv_jahn_teller",
    title: "NV⁻中心のヤーン・テラー効果",
    description: "励起状態(³E)におけるE⊗e振電相互作用・メキシカンハットポテンシャル・C3v→C1h対称性の破れと動的平均化を検証",
    category: ["群論", "固体物理"],
    height: 780,
    component: NVcenterJahnTeller,
  },
];